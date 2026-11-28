// The seam between the walk and the view, and the hook a custom
// renderer registers into.
//
// The walk never writes a widget. It calls one of the factory's
// `render*` methods at each shape it meets, and the factory decides
// what that shape looks like. `R`, the render result, is the
// factory's own: the Solid factory sets it to `JSX.Element`.
//
// # The custom hook
//
// `getCustomVEditor` is consulted at the top of **every** recursion,
// before the shape is looked at, so a custom editor wins over the
// generic walk at any depth. A custom editor is a whole `IVEditor`,
// not a render function: the parent drives it through the five
// members, and `valueFromState` is where a map pin parses back to
// `{lat, lon}`.
//
// # The context carries the owner
//
// `CustomContext` holds the declaration and the field the type was
// reached through, so a hook can key on "the field `lat` of struct
// `Gis`" and not on the type alone. Upstream recurses into a struct
// field with a null context, which is the one design flaw to avoid;
// here the struct case passes its own declaration and field down.

import type * as adlast from '@uireg/adl-runtime/sys/adlast';
import type { DeclResolver } from '@uireg/adl-runtime/adl';
import type { FieldFns } from './fields';
import type { OVEditor, Thunk, UpdateFn } from './veditor';

/** Where the walk is, when it asks for a custom editor. */
export interface CustomContext {
  /** The resolver the walk was started with. */
  declResolver: DeclResolver;

  /** The declaration this type was reached through, if any. */
  scopedDecl: adlast.ScopedDecl | null;

  /** The field or branch this type was reached through, if any. */
  field: adlast.Field | null;

  /** The type the walk is about to derive an editor for. */
  typeExpr: adlast.TypeExpr;
}

/** A hook that answers with an editor, or passes. */
export type VEditorCustomize<R> = (ctx: CustomContext) => OVEditor<unknown, R> | null;

/** A hook that answers with a leaf field, or passes. */
export type FieldCustomize = (ctx: CustomContext) => FieldFns<unknown> | null;

/** What the walk asks the view for. */
export interface Factory<R> {
  getCustomVEditor(ctx: CustomContext): OVEditor<unknown, R> | null;
  getCustomField(ctx: CustomContext): FieldFns<unknown> | null;

  renderFieldEditor(props: FieldEditorProps): R;
  renderStructEditor(props: StructEditorProps<R>): R;
  renderUnionEditor(props: UnionEditorProps<R>): R;
  renderMaybeEditor(props: MaybeEditorProps<R>): R;
  renderVectorEditor(props: VectorEditorProps<R>): R;
  renderStringMapEditor(props: StringMapEditorProps<R>): R;
  renderVoidEditor(): R;
  renderUnimplementedEditor(props: UnimplementedProps): R;

  /**
   * A vector as a table of summary rows, for `mappedVectorVEditor`.
   *
   * It is optional: a view layer that has no table still draws the
   * value, because the editor falls back to `renderVectorEditor`.
   */
  renderTableEditor?(props: TableEditorProps<R>): R;
}

/** One text box. */
export interface FieldEditorProps {
  fieldfns: FieldFns<unknown>;
  /** The declared type, so the view can label or shape the box. */
  typeExpr: adlast.TypeExpr;
  state: Thunk<string>;
  onUpdate: UpdateFn<string>;
}

export interface StructEditorProps<R> {
  /** The declaration the fields came from, for a heading. */
  decl: adlast.ScopedDecl | null;
  fields: StructFieldProps<R>[];
}

export interface StructFieldProps<R> {
  name: string;
  label: string;
  /** The `///` docstring of the field, when it has one. */
  doc?: string;
  /** The field's editor, already bound to its slice of the state. */
  render(): R;
}

export interface UnionEditorProps<R> {
  /** The declaration, for a heading. */
  decl: adlast.ScopedDecl | null;
  /** One entry per branch, in declaration order. */
  branches: UnionBranch[];
  /** The branch in force, by name, or null when none is chosen. */
  current: Thunk<string | null>;
  /** Choose a branch. */
  select(name: string | null): void;
  /**
   * The editor of one branch. The view calls it inside a keyed
   * block, so the editor is rebuilt when the branch changes.
   */
  renderBranch(name: string): R;
}

export interface UnionBranch {
  name: string;
  label: string;
  doc?: string;
  /** Whether the branch holds no value, so needs no editor. */
  isVoid: boolean;
}

export interface MaybeEditorProps<R> {
  /** Whether a value is present. */
  isActive: Thunk<boolean>;
  toggle(): void;
  render(): R;
}

export interface VectorEditorProps<R> {
  /** The indices in force, in order. */
  indices: Thunk<number[]>;
  render(index: number): R;
  add(): void;
  remove(index: number): void;
  move(from: number, to: number): void;
}

export interface StringMapEditorProps<R> {
  indices: Thunk<number[]>;
  key(index: number): string;
  setKey(index: number, key: string): void;
  render(index: number): R;
  add(): void;
  remove(index: number): void;
}

/**
 * A table of summary rows, one row per element of a vector.
 *
 * `src/model/mappedVector.ts` builds it: the columns are the fields
 * of the summary type, and `render` opens the row's own form.
 */
export interface TableEditorProps<R> {
  /** The summary type's declaration, for a heading. */
  decl: adlast.ScopedDecl | null;
  /** The columns, in the summary type's field order. */
  columns: TableColumn[];
  /** The rows in force, in order. */
  rows: Thunk<TableRow[]>;
  /** The form of one row, already bound to its slice of the state. */
  render(index: number): R;
  add(): void;
  remove(index: number): void;
  move(from: number, to: number): void;
}

export interface TableColumn {
  name: string;
  label: string;
  /** The `///` docstring of the field, when it has one. */
  doc?: string;
}

export interface TableRow {
  /** One line per column, in the columns' order. */
  cells: string[];
  /** The reasons the row holds no value. The cells are empty then. */
  errors: string[];
}

export interface UnimplementedProps {
  typeExpr: adlast.TypeExpr;
  /** Why the walk stopped here. */
  reason: string;
}
