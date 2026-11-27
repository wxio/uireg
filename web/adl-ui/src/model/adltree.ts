// The resolved shape of an ADL type.
//
// A `sys.adlast.TypeExpr` is not enough to derive an editor from: a
// reference names a declaration somewhere else, and a generic carries
// its parameters apart from the fields that use them. An `AdlTree`
// is the type with both resolved -- every reference followed, every
// type parameter substituted -- so the walk that builds the editor
// sees concrete types and never a `typeParam`.
//
// `Pair<String,Int>` arrives at the editor as a struct of a `String`
// field and an `Int32` field. The editor never sees a parameter.
//
// The children are **lazy**. A recursive type -- `union Tree { Void
// leaf; Vector<Tree> node; }` -- would not terminate otherwise.

import type * as adlast from '@uireg/adl-runtime/sys/adlast';
import type { DeclResolver } from '@uireg/adl-runtime/adl';

/** A type expression with its details one call away. */
export interface AdlTree {
  typeExpr: adlast.TypeExpr;
  details: () => AdlTreeDetails;
}

export type AdlTreeDetails =
  | Primitive
  | VectorDetails
  | StringMapDetails
  | NullableDetails
  | StructDetails
  | UnionDetails
  | NewTypeDetails
  | TypeDefDetails;

export interface Primitive {
  kind: 'primitive';
  ptype: string;
}

export interface VectorDetails {
  kind: 'vector';
  param: AdlTree;
}

export interface StringMapDetails {
  kind: 'stringmap';
  param: AdlTree;
}

export interface NullableDetails {
  kind: 'nullable';
  param: AdlTree;
}

export interface StructDetails {
  kind: 'struct';
  moduleName: string;
  astDecl: adlast.Decl;
  fields: AdlTreeField[];
}

export interface UnionDetails {
  kind: 'union';
  moduleName: string;
  astDecl: adlast.Decl;
  fields: AdlTreeField[];
}

export interface NewTypeDetails {
  kind: 'newtype';
  moduleName: string;
  astDecl: adlast.Decl;
  adlTree: AdlTree;
}

export interface TypeDefDetails {
  kind: 'typedef';
  moduleName: string;
  astDecl: adlast.Decl;
  adlTree: AdlTree;
}

/** One field of a struct, or one branch of a union. */
export interface AdlTreeField {
  astField: adlast.Field;
  adlTree: AdlTree;
}

type Bindings = Record<string, adlast.TypeExpr>;

/**
 * The resolved tree of a type expression.
 *
 * `resolver` is the generated runtime's `DeclResolver`: it throws on
 * a name it does not hold, so the caller builds it from the whole
 * combined AST, not from one module.
 */
export function createAdlTree(typeExpr: adlast.TypeExpr, resolver: DeclResolver): AdlTree {
  return mkTree(typeExpr, {}, resolver);
}

function mkTree(te: adlast.TypeExpr, bindings: Bindings, resolver: DeclResolver): AdlTree {
  return {
    typeExpr: substitute(te, bindings),
    details: once(() => mkDetails(te, bindings, resolver)),
  };
}

function mkDetails(
  te: adlast.TypeExpr,
  bindings: Bindings,
  resolver: DeclResolver,
): AdlTreeDetails {
  switch (te.typeRef.kind) {
    case 'primitive':
      switch (te.typeRef.value) {
        case 'Vector':
          return { kind: 'vector', param: mkTree(te.parameters[0], bindings, resolver) };
        case 'StringMap':
          return { kind: 'stringmap', param: mkTree(te.parameters[0], bindings, resolver) };
        case 'Nullable':
          return { kind: 'nullable', param: mkTree(te.parameters[0], bindings, resolver) };
        default:
          return { kind: 'primitive', ptype: te.typeRef.value };
      }

    case 'typeParam':
      return mkDetails(bindings[te.typeRef.value], bindings, resolver);

    case 'reference': {
      const sd = resolver(te.typeRef.value);
      const decl = sd.decl;
      switch (decl.type_.kind) {
        case 'struct_':
          return {
            kind: 'struct',
            moduleName: sd.moduleName,
            astDecl: decl,
            fields: mkFields(
              decl.type_.value.fields,
              bind(bindings, decl.type_.value.typeParams, te.parameters, resolver),
              resolver,
            ),
          };
        case 'union_':
          return {
            kind: 'union',
            moduleName: sd.moduleName,
            astDecl: decl,
            fields: mkFields(
              decl.type_.value.fields,
              bind(bindings, decl.type_.value.typeParams, te.parameters, resolver),
              resolver,
            ),
          };
        case 'type_':
          return {
            kind: 'typedef',
            moduleName: sd.moduleName,
            astDecl: decl,
            adlTree: mkTree(
              decl.type_.value.typeExpr,
              bind(bindings, decl.type_.value.typeParams, te.parameters, resolver),
              resolver,
            ),
          };
        case 'newtype_':
          return {
            kind: 'newtype',
            moduleName: sd.moduleName,
            astDecl: decl,
            adlTree: mkTree(
              decl.type_.value.typeExpr,
              bind(bindings, decl.type_.value.typeParams, te.parameters, resolver),
              resolver,
            ),
          };
      }
    }
  }
}

function mkFields(
  fields: adlast.Field[],
  bindings: Bindings,
  resolver: DeclResolver,
): AdlTreeField[] {
  return fields.map((f) => ({
    astField: f,
    adlTree: mkTree(f.typeExpr, bindings, resolver),
  }));
}

/**
 * The bindings inside a declaration: the ones in force here, plus
 * this declaration's own parameters bound to the arguments given.
 * The arguments are substituted first, so `Vector<T>` passed into a
 * second generic carries the outer binding with it.
 */
function bind(
  outer: Bindings,
  names: string[],
  args: adlast.TypeExpr[],
  _resolver: DeclResolver,
): Bindings {
  const inner: Bindings = { ...outer };
  names.forEach((name, i) => {
    inner[name] = substitute(args[i], outer);
  });
  return inner;
}

function substitute(te: adlast.TypeExpr, bindings: Bindings): adlast.TypeExpr {
  if (te.typeRef.kind === 'typeParam') {
    return bindings[te.typeRef.value] ?? te;
  }
  return {
    typeRef: te.typeRef,
    parameters: te.parameters.map((p) => substitute(p, bindings)),
  };
}

/**
 * The tree behind the typedefs and newtypes asked for. A field
 * editor asks for both: `newtype Email = String` edits as a string.
 */
export function resolveTree(tree: AdlTree, typedefs: boolean, newtypes: boolean): AdlTree {
  const d = tree.details();
  if (d.kind === 'typedef' && typedefs) return resolveTree(d.adlTree, typedefs, newtypes);
  if (d.kind === 'newtype' && newtypes) return resolveTree(d.adlTree, typedefs, newtypes);
  return tree;
}

function once<T>(run: () => T): () => T {
  let done = false;
  let value: T;
  return () => {
    if (!done) {
      value = run();
      done = true;
    }
    return value;
  };
}
