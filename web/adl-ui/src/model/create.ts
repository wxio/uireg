// The walk: an ADL type in, an editor out.
//
// `createVEditor` resolves the type into an [AdlTree] and then
// switches on its shape, recursing at each child. Every recursion
// consults the factory's custom hook first, so a registered editor
// wins at any depth and needs no plumbing to be reached.
//
// Two places are deliberately lazy, and both are about types that
// contain themselves:
//
//   - a union builds a branch's editor when the branch is first
//     named, not when the union is derived;
//   - a vector builds its element editor on the first call.
//
// `union Tree { Void leaf; Vector<Tree> node; }` derives without
// either of those forcing the other.

import type * as adlast from '@uireg/adl-runtime/sys/adlast';
import type { ATypeExpr, DeclResolver } from '@uireg/adl-runtime/adl';
import { createJsonBinding } from '@uireg/adl-runtime/json';
import { isVoid, typeExprToStringUnscoped } from '@uireg/adl-runtime/utils';

import {
  createAdlTree,
  resolveTree,
  type AdlTree,
  type AdlTreeField,
  type StructDetails,
  type UnionDetails,
} from './adltree';
import { docText, fieldLabel } from './annotations';
import type {
  CustomContext,
  Factory,
  StructFieldProps,
  UnionBranch,
} from './factory';
import {
  invalid,
  mappedVEditor,
  valid,
  type IVEditor,
  type OVEditor,
  type Thunk,
  type UpdateFn,
  type Validated,
} from './veditor';
import {
  maybeField,
  nullableField,
  primitiveField,
  type AdlMaybe,
  type FieldFns,
} from './fields';

/** The editor of a type, for a caller that holds an `ATypeExpr`. */
export function createVEditor<T, R>(
  typeExpr: ATypeExpr<T>,
  resolver: DeclResolver,
  factory: Factory<R>,
): IVEditor<T, unknown, unknown, R> {
  return createVEditorFor(typeExpr.value, resolver, factory) as IVEditor<
    T,
    unknown,
    unknown,
    R
  >;
}

/** The editor of a type expression read out of an AST at run time. */
export function createVEditorFor<R>(
  typeExpr: adlast.TypeExpr,
  resolver: DeclResolver,
  factory: Factory<R>,
): OVEditor<unknown, R> {
  return walk(resolver, NO_OWNER, createAdlTree(typeExpr, resolver), factory);
}

/** The declaration and field a type was reached through. */
interface Owner {
  scopedDecl: adlast.ScopedDecl | null;
  field: adlast.Field | null;
}

const NO_OWNER: Owner = { scopedDecl: null, field: null };

function walk<R>(
  resolver: DeclResolver,
  owner: Owner,
  tree: AdlTree,
  factory: Factory<R>,
): OVEditor<unknown, R> {
  const ctx: CustomContext = {
    declResolver: resolver,
    scopedDecl: owner.scopedDecl,
    field: owner.field,
    typeExpr: tree.typeExpr,
  };

  // The hook runs before the shape is looked at, so a custom editor
  // wins over anything below.
  const custom = factory.getCustomVEditor(ctx);
  if (custom !== null) return custom;
  const customField = factory.getCustomField(ctx);
  if (customField !== null) return fieldVEditor(factory, tree.typeExpr, customField);

  const details = tree.details();
  switch (details.kind) {
    case 'primitive': {
      if (details.ptype === 'Void') return voidVEditor(factory);
      const fns = fieldFor(tree, ctx, factory);
      return fns === null
        ? unimplemented(factory, tree.typeExpr, `no field editor for ${details.ptype}`)
        : fieldVEditor(factory, tree.typeExpr, fns);
    }

    case 'struct':
      return structVEditor(factory, resolver, details);

    case 'newtype':
    case 'typedef':
      // Transparent. The owner is kept, so a hook keyed on the field
      // still sees it through an alias.
      return walk(resolver, owner, details.adlTree, factory);

    case 'union': {
      if (isMaybe(tree.typeExpr)) {
        // `Maybe<T>` fits one text box when the empty text is not a
        // value of `T`: `Maybe<Int32>` does, `Maybe<String>` does
        // not.
        const fns = fieldForParam(tree, ctx, factory, resolver, 0);
        if (fns !== null && fns.validate('') !== null) {
          return fieldVEditor(factory, tree.typeExpr, maybeField(fns)) as OVEditor<unknown, R>;
        }
        return maybeVEditor(factory, resolver, details) as OVEditor<unknown, R>;
      }
      const union = unionVEditor(factory, resolver, details);
      return isEnumFields(details.fields)
        ? (mappedVEditor(union, enumToUnion, unionToEnum) as OVEditor<unknown, R>)
        : (union as OVEditor<unknown, R>);
    }

    case 'nullable': {
      const fns = fieldForParam(tree, ctx, factory, resolver, 0);
      if (fns !== null && fns.validate('') !== null) {
        return fieldVEditor(factory, tree.typeExpr, nullableField(fns)) as OVEditor<unknown, R>;
      }
      // Else the same shape as a Maybe: a toggle over the inner editor.
      const inner = () => walk(resolver, owner, details.param, factory);
      return mappedVEditor(
        toggleVEditor(factory, inner),
        nullToMaybe,
        maybeToNull,
      ) as OVEditor<unknown, R>;
    }

    case 'vector':
      return vectorVEditor(factory, () => walk(resolver, owner, details.param, factory)) as OVEditor<
        unknown,
        R
      >;

    case 'stringmap':
      return stringMapVEditor(factory, () =>
        walk(resolver, owner, details.param, factory),
      ) as OVEditor<unknown, R>;
  }
}

// --- the leaves ------------------------------------------------------

function voidVEditor<R>(factory: Factory<R>): OVEditor<unknown, R> {
  return {
    initialState: null,
    stateFromValue: () => null,
    valueFromState: () => valid(null),
    update: (s) => s,
    render: () => factory.renderVoidEditor(),
  };
}

function unimplemented<R>(
  factory: Factory<R>,
  typeExpr: adlast.TypeExpr,
  reason: string,
): OVEditor<unknown, R> {
  return {
    initialState: null,
    stateFromValue: () => null,
    valueFromState: () => valid(null),
    update: (s) => s,
    render: () => factory.renderUnimplementedEditor({ typeExpr, reason }),
  };
}

function fieldVEditor<T, R>(
  factory: Factory<R>,
  typeExpr: adlast.TypeExpr,
  fieldfns: FieldFns<T>,
): IVEditor<T, string, string, R> {
  return {
    initialState: '',
    stateFromValue: (v) => fieldfns.toText(v),
    valueFromState: (s) => {
      const err = fieldfns.validate(s);
      return err === null ? valid(fieldfns.fromText(s)) : invalid([err]);
    },
    update: (_s, e) => e,
    render: (state, onUpdate) =>
      factory.renderFieldEditor({
        fieldfns: fieldfns as FieldFns<unknown>,
        typeExpr,
        state,
        onUpdate,
      }),
  };
}

/** The leaf field of a type, looking through typedefs and newtypes. */
function fieldFor<R>(
  tree: AdlTree,
  ctx: CustomContext,
  factory: Factory<R>,
): FieldFns<unknown> | null {
  const direct = fieldFor1(tree, ctx, factory);
  return direct !== null ? direct : fieldFor1(resolveTree(tree, true, true), ctx, factory);
}

function fieldFor1<R>(
  tree: AdlTree,
  ctx: CustomContext,
  factory: Factory<R>,
): FieldFns<unknown> | null {
  const custom = factory.getCustomField(ctx);
  if (custom !== null) return custom;
  const details = tree.details();
  return details.kind === 'primitive' ? primitiveField(details.ptype) : null;
}

/** The leaf field of a type's nth parameter: the `T` of `Maybe<T>`. */
function fieldForParam<R>(
  tree: AdlTree,
  ctx: CustomContext,
  factory: Factory<R>,
  resolver: DeclResolver,
  n: number,
): FieldFns<unknown> | null {
  const param = tree.typeExpr.parameters[n];
  if (param === undefined) return null;
  return fieldFor(createAdlTree(param, resolver), { ...ctx, typeExpr: param }, factory);
}

// --- the struct ------------------------------------------------------

interface StructState {
  fieldStates: Record<string, unknown>;
}

interface StructEvent {
  kind: 'field';
  field: string;
  event: unknown;
}

function structVEditor<R>(
  factory: Factory<R>,
  resolver: DeclResolver,
  struct: StructDetails,
): IVEditor<Record<string, unknown>, StructState, StructEvent, R> {
  const decl: adlast.ScopedDecl = { moduleName: struct.moduleName, decl: struct.astDecl };
  const fields = struct.fields.map((f) => {
    // The owner goes down with the field. Upstream drops it here,
    // which is what stops a hook keying on "field lat of Gis".
    const veditor = walk(resolver, { scopedDecl: decl, field: f.astField }, f.adlTree, factory);
    return {
      name: f.astField.name,
      label: fieldLabel(f.astField),
      doc: docText(f.astField.annotations),
      veditor,
      initial: defaultState(resolver, f, veditor),
    };
  });
  const byName = new Map(fields.map((f) => [f.name, f.veditor]));

  const initialState: StructState = { fieldStates: {} };
  for (const f of fields) {
    initialState.fieldStates[f.name] = f.initial !== undefined ? f.initial : f.veditor.initialState;
  }

  return {
    initialState,
    stateFromValue: (value) => {
      const fieldStates: Record<string, unknown> = {};
      for (const f of fields) {
        fieldStates[f.name] = f.veditor.stateFromValue(value[f.name]);
      }
      return { fieldStates };
    },
    valueFromState: (state) => {
      const value: Record<string, unknown> = {};
      let errors: string[] = [];
      for (const f of fields) {
        const vv = f.veditor.valueFromState(state.fieldStates[f.name]);
        if (vv.isValid) {
          value[f.name] = vv.value;
        } else {
          errors = [...errors, ...vv.errors.map((e) => `${f.label}: ${e}`)];
        }
      }
      return errors.length > 0 ? invalid(errors) : valid(value);
    },
    update: (state, event) => {
      const ve = byName.get(event.field);
      if (ve === undefined) return state;
      return {
        fieldStates: {
          ...state.fieldStates,
          [event.field]: ve.update(state.fieldStates[event.field], event.event),
        },
      };
    },
    render: (state, onUpdate) => {
      const props: StructFieldProps<R>[] = fields.map((f) => {
        const element = f.veditor.render(
          () => state().fieldStates[f.name],
          (event) => onUpdate({ kind: 'field', field: f.name, event }),
        );
        return { name: f.name, label: f.label, doc: f.doc, render: () => element };
      });
      return factory.renderStructEditor({ decl, fields: props });
    },
  };
}

/**
 * The state a field's ADL default gives, or undefined when it has
 * none. A default that will not decode is treated as absent: the
 * form is still usable, which matters when the text was typed a
 * second ago.
 */
function defaultState<R>(
  resolver: DeclResolver,
  field: AdlTreeField,
  veditor: OVEditor<unknown, R>,
): unknown {
  const dflt = field.astField.default;
  if (dflt.kind !== 'just') return undefined;
  try {
    const jb = createJsonBinding<unknown>(resolver, { value: field.adlTree.typeExpr });
    return veditor.stateFromValue(jb.fromJsonE(dflt.value));
  } catch {
    return undefined;
  }
}

// --- the union -------------------------------------------------------

interface UnionState {
  current: string | null;
  fieldStates: Record<string, unknown>;
}

type UnionEvent =
  | { kind: 'switch'; field: string | null }
  | { kind: 'update'; field: string; event: unknown };

interface SomeUnion {
  kind: string;
  value: unknown;
}

function unionVEditor<R>(
  factory: Factory<R>,
  resolver: DeclResolver,
  union: UnionDetails,
): IVEditor<SomeUnion, UnionState, UnionEvent, R> {
  const decl: adlast.ScopedDecl = { moduleName: union.moduleName, decl: union.astDecl };
  const branches: UnionBranch[] = union.fields.map((f) => ({
    name: f.astField.name,
    label: fieldLabel(f.astField),
    doc: docText(f.astField.annotations),
    isVoid: isVoid(f.astField.typeExpr),
  }));

  // Lazy, and memoised: a recursive union derives, and a branch
  // keeps its state across a switch away and back.
  const built = new Map<string, OVEditor<unknown, R>>();
  const editorFor = (name: string): OVEditor<unknown, R> | undefined => {
    const made = built.get(name);
    if (made !== undefined) return made;
    const f = union.fields.find((x) => x.astField.name === name);
    if (f === undefined) return undefined;
    const ve = walk(resolver, { scopedDecl: decl, field: f.astField }, f.adlTree, factory);
    built.set(name, ve);
    return ve;
  };

  return {
    initialState: { current: null, fieldStates: {} },
    stateFromValue: (uv) => {
      const ve = editorFor(uv.kind);
      if (ve === undefined) throw new Error(`${uv.kind} is not a branch of ${union.astDecl.name}`);
      return {
        current: uv.kind,
        fieldStates: { [uv.kind]: ve.stateFromValue(uv.value === undefined ? null : uv.value) },
      };
    },
    valueFromState: (state) => {
      const kind = state.current;
      if (kind === null) return invalid([`${union.astDecl.name}: choose a branch`]);
      const ve = editorFor(kind);
      if (ve === undefined) return invalid([`${kind} is not a branch of ${union.astDecl.name}`]);
      const vv = ve.valueFromState(state.fieldStates[kind]);
      return vv.isValid ? valid({ kind, value: vv.value }) : invalid(vv.errors);
    },
    update: (state, event) => {
      if (event.kind === 'switch') {
        const name = event.field;
        if (name === null) return { current: null, fieldStates: state.fieldStates };
        const ve = editorFor(name);
        if (ve === undefined) return state;
        const fieldStates = { ...state.fieldStates };
        if (!(name in fieldStates)) fieldStates[name] = ve.initialState;
        return { current: name, fieldStates };
      }
      const ve = editorFor(event.field);
      if (ve === undefined) return state;
      return {
        current: state.current,
        fieldStates: {
          ...state.fieldStates,
          [event.field]: ve.update(state.fieldStates[event.field], event.event),
        },
      };
    },
    render: (state, onUpdate) =>
      factory.renderUnionEditor({
        decl,
        branches,
        current: () => state().current,
        select: (field) => onUpdate({ kind: 'switch', field }),
        renderBranch: (name) => {
          const ve = editorFor(name);
          if (ve === undefined) return factory.renderVoidEditor();
          return ve.render(
            () => state().fieldStates[name],
            (event) => onUpdate({ kind: 'update', field: name, event }),
          );
        },
      }),
  };
}

// --- Maybe and Nullable ----------------------------------------------

interface ToggleState {
  isActive: boolean;
  underlying: unknown;
}

type ToggleEvent = { kind: 'toggle' } | { kind: 'underlying'; event: unknown };

/**
 * An editor of `Maybe<T>` as a switch over an editor of `T`. The
 * nullable case maps onto it, so there is one implementation of
 * "there may be a value here".
 */
function toggleVEditor<R>(
  factory: Factory<R>,
  inner: () => OVEditor<unknown, R>,
): IVEditor<AdlMaybe<unknown>, ToggleState, ToggleEvent, R> {
  let made: OVEditor<unknown, R> | null = null;
  const ve = (): OVEditor<unknown, R> => {
    if (made === null) made = inner();
    return made;
  };
  return {
    get initialState(): ToggleState {
      return { isActive: false, underlying: ve().initialState };
    },
    stateFromValue: (v) =>
      v.kind === 'nothing'
        ? { isActive: false, underlying: ve().initialState }
        : { isActive: true, underlying: ve().stateFromValue(v.value) },
    valueFromState: (state): Validated<AdlMaybe<unknown>> => {
      if (!state.isActive) return valid({ kind: 'nothing' });
      const vv = ve().valueFromState(state.underlying);
      return vv.isValid ? valid({ kind: 'just', value: vv.value }) : invalid(vv.errors);
    },
    update: (state, event) =>
      event.kind === 'toggle'
        ? { isActive: !state.isActive, underlying: state.underlying }
        : { isActive: state.isActive, underlying: ve().update(state.underlying, event.event) },
    render: (state, onUpdate) =>
      factory.renderMaybeEditor({
        isActive: () => state().isActive,
        toggle: () => onUpdate({ kind: 'toggle' }),
        render: () =>
          ve().render(
            () => state().underlying,
            (event) => onUpdate({ kind: 'underlying', event }),
          ),
      }),
  };
}

function maybeVEditor<R>(
  factory: Factory<R>,
  resolver: DeclResolver,
  union: UnionDetails,
): IVEditor<AdlMaybe<unknown>, ToggleState, ToggleEvent, R> {
  // `Maybe<T>` is `union { Void nothing; T just; }`, so the second
  // branch carries the value.
  const just = union.fields[1];
  const decl: adlast.ScopedDecl = { moduleName: union.moduleName, decl: union.astDecl };
  return toggleVEditor(factory, () =>
    walk(resolver, { scopedDecl: decl, field: just.astField }, just.adlTree, factory),
  );
}

function nullToMaybe(v: unknown): AdlMaybe<unknown> {
  return v === null || v === undefined ? { kind: 'nothing' } : { kind: 'just', value: v };
}

function maybeToNull(v: AdlMaybe<unknown>): unknown {
  return v.kind === 'just' ? v.value : null;
}

// --- Vector ----------------------------------------------------------

interface VectorState {
  elements: unknown[];
}

type VectorEvent =
  | { kind: 'add' }
  | { kind: 'remove'; index: number }
  | { kind: 'move'; from: number; to: number }
  | { kind: 'element'; index: number; event: unknown };

/**
 * A vector as a list of element editors, each live.
 *
 * Upstream draws a table and opens a row in a modal, and refuses a
 * vector whose element is neither a struct nor a union. A list of
 * editors takes every element type and is the smaller thing to
 * write; the table is the part of upstream this library leaves out.
 */
function vectorVEditor<R>(
  factory: Factory<R>,
  inner: () => OVEditor<unknown, R>,
): IVEditor<unknown[], VectorState, VectorEvent, R> {
  let made: OVEditor<unknown, R> | null = null;
  const ve = (): OVEditor<unknown, R> => {
    if (made === null) made = inner();
    return made;
  };
  return {
    initialState: { elements: [] },
    stateFromValue: (vs) => ({ elements: vs.map((v) => ve().stateFromValue(v)) }),
    valueFromState: (state) => {
      const values: unknown[] = [];
      let errors: string[] = [];
      state.elements.forEach((s, i) => {
        const vv = ve().valueFromState(s);
        if (vv.isValid) {
          values.push(vv.value);
        } else {
          errors = [...errors, ...vv.errors.map((e) => `[${i}] ${e}`)];
        }
      });
      return errors.length > 0 ? invalid(errors) : valid(values);
    },
    update: (state, event) => {
      const elements = [...state.elements];
      switch (event.kind) {
        case 'add':
          elements.push(ve().initialState);
          break;
        case 'remove':
          elements.splice(event.index, 1);
          break;
        case 'move': {
          if (event.to < 0 || event.to >= elements.length) return state;
          const [moved] = elements.splice(event.from, 1);
          elements.splice(event.to, 0, moved);
          break;
        }
        case 'element':
          elements[event.index] = ve().update(elements[event.index], event.event);
          break;
      }
      return { elements };
    },
    render: (state, onUpdate) =>
      factory.renderVectorEditor({
        indices: () => state().elements.map((_, i) => i),
        render: (index) =>
          ve().render(
            () => state().elements[index],
            (event) => onUpdate({ kind: 'element', index, event }),
          ),
        add: () => onUpdate({ kind: 'add' }),
        remove: (index) => onUpdate({ kind: 'remove', index }),
        move: (from, to) => onUpdate({ kind: 'move', from, to }),
      }),
  };
}

// --- StringMap -------------------------------------------------------

interface MapState {
  entries: { key: string; state: unknown }[];
}

type MapEvent =
  | { kind: 'add' }
  | { kind: 'remove'; index: number }
  | { kind: 'key'; index: number; key: string }
  | { kind: 'element'; index: number; event: unknown };

function stringMapVEditor<R>(
  factory: Factory<R>,
  inner: () => OVEditor<unknown, R>,
): IVEditor<Record<string, unknown>, MapState, MapEvent, R> {
  let made: OVEditor<unknown, R> | null = null;
  const ve = (): OVEditor<unknown, R> => {
    if (made === null) made = inner();
    return made;
  };
  return {
    initialState: { entries: [] },
    stateFromValue: (v) => ({
      entries: Object.keys(v).map((k) => ({ key: k, state: ve().stateFromValue(v[k]) })),
    }),
    valueFromState: (state) => {
      const value: Record<string, unknown> = {};
      let errors: string[] = [];
      state.entries.forEach((e, i) => {
        if (e.key === '') errors = [...errors, `[${i}] the key is empty`];
        else if (e.key in value) errors = [...errors, `${e.key} is a key twice`];
        const vv = ve().valueFromState(e.state);
        if (vv.isValid) value[e.key] = vv.value;
        else errors = [...errors, ...vv.errors.map((m) => `${e.key}: ${m}`)];
      });
      return errors.length > 0 ? invalid(errors) : valid(value);
    },
    update: (state, event) => {
      const entries = state.entries.map((e) => ({ ...e }));
      switch (event.kind) {
        case 'add':
          entries.push({ key: '', state: ve().initialState });
          break;
        case 'remove':
          entries.splice(event.index, 1);
          break;
        case 'key':
          entries[event.index].key = event.key;
          break;
        case 'element':
          entries[event.index].state = ve().update(entries[event.index].state, event.event);
          break;
      }
      return { entries };
    },
    render: (state, onUpdate) =>
      factory.renderStringMapEditor({
        indices: () => state().entries.map((_, i) => i),
        key: (index) => state().entries[index]?.key ?? '',
        setKey: (index, key) => onUpdate({ kind: 'key', index, key }),
        render: (index) =>
          ve().render(
            () => state().entries[index]?.state,
            (event) => onUpdate({ kind: 'element', index, event }),
          ),
        add: () => onUpdate({ kind: 'add' }),
        remove: (index) => onUpdate({ kind: 'remove', index }),
      }),
  };
}

// --- small helpers ---------------------------------------------------

function isMaybe(te: adlast.TypeExpr): boolean {
  return (
    te.typeRef.kind === 'reference' &&
    te.typeRef.value.moduleName === 'sys.types' &&
    te.typeRef.value.name === 'Maybe'
  );
}

function isEnumFields(fields: AdlTreeField[]): boolean {
  return fields.every((f) => isVoid(f.astField.typeExpr));
}

function enumToUnion(name: string): SomeUnion {
  return { kind: name, value: null };
}

function unionToEnum(uv: SomeUnion): string {
  return uv.kind;
}

/** The type as a person reads it, for a heading or an error. */
export function typeLabel(te: adlast.TypeExpr): string {
  return typeExprToStringUnscoped(te);
}

export type { Thunk, UpdateFn };
