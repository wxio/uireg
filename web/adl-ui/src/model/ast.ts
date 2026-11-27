// From a combined AST to the two things the walk needs: a resolver,
// and a type expression to start at.
//
// The combined AST is what `adlc ast --combined-output` writes, and
// what an in-browser ADL front end returns: an object of module name
// to `sys.adlast.Module`. The generated runtime's `declResolver`
// wants a flat map of "module.Name" to `ScopedDecl`, so this is the
// flattening and nothing more.

import type * as adlast from '@uireg/adl-runtime/sys/adlast';
import { declResolver, type DeclResolver } from '@uireg/adl-runtime/adl';
import { createJsonBinding, type JsonBinding } from '@uireg/adl-runtime/json';

/** The combined AST, keyed by module name. */
export type ModuleMap = Record<string, adlast.Module>;

/** A resolver over every declaration of every module given. */
export function resolverFromModules(modules: ModuleMap): DeclResolver {
  const flat: Record<string, adlast.ScopedDecl> = {};
  for (const moduleName of Object.keys(modules)) {
    const mod = modules[moduleName];
    for (const name of Object.keys(mod.decls)) {
      flat[`${moduleName}.${name}`] = { moduleName, decl: mod.decls[name] };
    }
  }
  return declResolver(flat);
}

/** One declaration of a combined AST, as a picker shows it. */
export interface DeclChoice {
  moduleName: string;
  name: string;
  /** "demo.Person", the key a resolver takes. */
  key: string;
  /** What the declaration is: struct, union, type or newtype. */
  form: 'struct' | 'union' | 'type' | 'newtype';
  /** The type parameters it takes. A generic cannot be rendered bare. */
  typeParams: string[];
}

/**
 * The declarations of the modules named, sorted by key.
 *
 * `only` names the modules to list. The demo passes the modules the
 * person's own text declared, so the picker holds their types and
 * not the whole of `sys`.
 */
export function declChoices(modules: ModuleMap, only?: string[]): DeclChoice[] {
  const names = only ?? Object.keys(modules);
  const out: DeclChoice[] = [];
  for (const moduleName of names) {
    const mod = modules[moduleName];
    if (mod === undefined) continue;
    for (const name of Object.keys(mod.decls)) {
      const decl = mod.decls[name];
      out.push({
        moduleName,
        name,
        key: `${moduleName}.${name}`,
        form: formOf(decl),
        typeParams: typeParamsOf(decl),
      });
    }
  }
  out.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return out;
}

function formOf(decl: adlast.Decl): DeclChoice['form'] {
  switch (decl.type_.kind) {
    case 'struct_':
      return 'struct';
    case 'union_':
      return 'union';
    case 'type_':
      return 'type';
    case 'newtype_':
      return 'newtype';
  }
}

function typeParamsOf(decl: adlast.Decl): string[] {
  return decl.type_.value.typeParams;
}

/**
 * The ADL JSON serialization of a type, built from the AST at run
 * time.
 *
 * The runtime's `createJsonBinding` walks the resolver, so it needs
 * no generated code: a type compiled a second ago serialises as the
 * published format says it does. It is how the demo shows what the
 * form holds.
 */
export function jsonBindingFor(
  resolver: DeclResolver,
  typeExpr: adlast.TypeExpr,
): JsonBinding<unknown> {
  return createJsonBinding<unknown>(resolver, { value: typeExpr });
}

/** The type expression that names a declaration, with no parameters. */
export function typeExprOf(choice: DeclChoice): adlast.TypeExpr {
  return {
    typeRef: {
      kind: 'reference',
      value: { moduleName: choice.moduleName, name: choice.name },
    },
    parameters: [],
  };
}
