// A vector as a table of summary rows.
//
// The generic vector editor draws one live editor per element, one
// under the other. That reads well for three strings and badly for
// twenty records: the person wants one line per element, and the
// whole editor of the one line they are on.
//
// This is that shape. The vector holds `A`. The table shows `B`, a
// **summary type**: one struct whose fields are the columns. The
// caller gives the two maps, `bFromA` to make a row and `aFromB` to
// take the value back, and the row's own editor is the derived form
// of `B`.
//
// # Why two types, and not one
//
// `B` is free to hold more than `A` shows, and free to hold `A`
// whole in one of its fields. The caller that does that gets a table
// whose columns are the words a person reads, and a row editor that
// still edits every part of `A`. The maps are then
// `aFromB = (b) => b.<field>`, and `bFromA` fills the columns.
//
// # It is the stock parts, joined
//
// The row's editor is `createVEditorFor` over `B`. The list of rows
// is the same state and the same four events as the generic vector.
// The maps are `mappedVEditor`, applied to the whole vector: an
// editor of `B[]` with an editor of `A[]` in front of it. Nothing
// here derives a new kind of editor; it arranges the ones that
// exist.
//
// # The factory arrives as a thunk
//
// A caller registers this editor in the factory's custom hook, so
// the factory does not exist when the options are written. The
// options take `() => Factory<R>`, which the caller fills with the
// factory it is about to build.

import type * as adlast from '@uireg/adl-runtime/sys/adlast';
import type { DeclResolver } from '@uireg/adl-runtime/adl';

import { createAdlTree, type AdlTree } from './adltree';
import { docText, fieldLabel } from './annotations';
import { createVEditorFor, typeLabel } from './create';
import type {
  Factory,
  TableColumn,
  TableEditorProps,
  TableRow,
  VEditorCustomize,
} from './factory';
import { summaryOf } from './summary';
import {
  invalid,
  mappedVEditor,
  valid,
  type IVEditor,
  type OVEditor,
  type Thunk,
} from './veditor';

/** How wide a cell is, in characters, when the caller says nothing. */
const MAX = 40;

/** What a mapped vector needs: the row type and the two maps. */
export interface MappedVectorOpts<A, B, R> {
  /** The resolver the row type is read with. */
  resolver: DeclResolver;

  /**
   * The factory that draws the table and the row. It is a thunk,
   * because this editor is registered **in** that factory's custom
   * hook; the head comment says it at length.
   */
  factory: Thunk<Factory<R>>;

  /** The summary type, `B`. A struct gives one column per field. */
  rowType: adlast.TypeExpr;

  /** The element the row stands for. */
  aFromB(b: B): A;

  /** The row that summarises an element. */
  bFromA(a: A): B;

  /** How wide a cell is, in characters. The default is 40. */
  max?: number;
}

/**
 * An editor of `Vector<A>`, drawn as a table of `B` rows.
 *
 * The state and the events are the generic vector's: `add`,
 * `remove`, `move` and `element`, so a test drives it the same way.
 */
export function mappedVectorVEditor<A, B, R>(
  opts: MappedVectorOpts<A, B, R>,
): IVEditor<A[], unknown, unknown, R> {
  return mappedVEditor<B[], A[], TableState, TableEvent, R>(
    tableVEditor<B, R>(opts),
    (as) => as.map(opts.bFromA),
    (bs) => bs.map(opts.aFromB),
  ) as IVEditor<A[], unknown, unknown, R>;
}

/**
 * The same editor, as a hook for the factory's custom slot.
 *
 * It answers every `Vector<A>` the walk meets, at any depth, and
 * passes on everything else. `elementType` is `A`.
 */
export function mappedVectorCustomize<A, B, R>(
  opts: MappedVectorOpts<A, B, R> & { elementType: adlast.TypeExpr },
): VEditorCustomize<R> {
  return (ctx) =>
    isVectorOf(ctx.typeExpr, opts.elementType)
      ? (mappedVectorVEditor(opts) as OVEditor<unknown, R>)
      : null;
}

// --- the table -------------------------------------------------------

interface TableState {
  rows: unknown[];
}

type TableEvent =
  | { kind: 'add' }
  | { kind: 'remove'; index: number }
  | { kind: 'move'; from: number; to: number }
  | { kind: 'element'; index: number; event: unknown };

/** One column, and the type its cell summarises. */
interface Column {
  column: TableColumn;
  typeExpr: adlast.TypeExpr;
  /** The member of the row value, or null when the row is the value. */
  name: string | null;
}

/**
 * The list of rows. It is the generic vector editor, with the table
 * in place of the list of editors, and the cells computed from each
 * row's value.
 */
function tableVEditor<B, R>(
  opts: MappedVectorOpts<unknown, B, R>,
): IVEditor<B[], TableState, TableEvent, R> {
  // Lazy, as the generic vector is: a type that holds itself derives
  // without the row editor forcing the table a second time.
  let made: OVEditor<B, R> | null = null;
  const ve = (): OVEditor<B, R> => {
    if (made === null) {
      made = createVEditorFor(opts.rowType, opts.resolver, opts.factory()) as OVEditor<B, R>;
    }
    return made;
  };

  let shape: Shape | null = null;
  const columns = (): Shape => {
    if (shape === null) shape = shapeOf(opts.rowType, opts.resolver);
    return shape;
  };

  const max = opts.max ?? MAX;

  const rowOf = (state: unknown): TableRow => {
    const cols = columns().columns;
    const vv = ve().valueFromState(state);
    if (!vv.isValid) return { cells: cols.map(() => ''), errors: vv.errors };
    return { cells: cols.map((c) => cellOf(c, vv.value, opts.resolver, max)), errors: [] };
  };

  return {
    initialState: { rows: [] },
    stateFromValue: (bs) => ({ rows: bs.map((b) => ve().stateFromValue(b)) }),
    valueFromState: (state) => {
      const values: B[] = [];
      let errors: string[] = [];
      state.rows.forEach((s, i) => {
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
      const rows = [...state.rows];
      switch (event.kind) {
        case 'add':
          rows.push(ve().initialState);
          break;
        case 'remove':
          rows.splice(event.index, 1);
          break;
        case 'move': {
          if (event.to < 0 || event.to >= rows.length) return state;
          const [moved] = rows.splice(event.from, 1);
          rows.splice(event.to, 0, moved);
          break;
        }
        case 'element':
          rows[event.index] = ve().update(rows[event.index], event.event);
          break;
      }
      return { rows };
    },
    render: (state, onUpdate) => {
      const factory = opts.factory();
      const props: TableEditorProps<R> = {
        decl: columns().decl,
        columns: columns().columns.map((c) => c.column),
        rows: () => state().rows.map(rowOf),
        render: (index) =>
          ve().render(
            () => state().rows[index],
            (event) => onUpdate({ kind: 'element', index, event }),
          ),
        add: () => onUpdate({ kind: 'add' }),
        remove: (index) => onUpdate({ kind: 'remove', index }),
        move: (from, to) => onUpdate({ kind: 'move', from, to }),
      };
      // A factory with no table draws the generic list, so a view
      // layer that has not met this editor still shows the value.
      if (factory.renderTableEditor !== undefined) return factory.renderTableEditor(props);
      return factory.renderVectorEditor({
        indices: () => state().rows.map((_, i) => i),
        render: props.render,
        add: props.add,
        remove: props.remove,
        move: props.move,
      });
    },
  };
}

// --- the columns -----------------------------------------------------

/** The columns of the summary type, and the declaration they came from. */
interface Shape {
  decl: adlast.ScopedDecl | null;
  columns: Column[];
}

function shapeOf(rowType: adlast.TypeExpr, resolver: DeclResolver): Shape {
  let tree: AdlTree = createAdlTree(rowType, resolver);
  // A typedef or a newtype over a struct is that struct's table.
  for (;;) {
    const details = tree.details();
    if (details.kind === 'typedef' || details.kind === 'newtype') {
      tree = details.adlTree;
      continue;
    }
    if (details.kind !== 'struct') break;
    return {
      decl: { moduleName: details.moduleName, decl: details.astDecl },
      columns: details.fields.map((f) => ({
        column: {
          name: f.astField.name,
          label: fieldLabel(f.astField),
          doc: docText(f.astField.annotations),
        },
        typeExpr: f.adlTree.typeExpr,
        name: f.astField.name,
      })),
    };
  }
  // A summary type that is not a struct is one column of one line.
  return {
    decl: null,
    columns: [
      {
        column: { name: 'value', label: typeLabel(rowType) },
        typeExpr: rowType,
        name: null,
      },
    ],
  };
}

function cellOf(column: Column, value: unknown, resolver: DeclResolver, max: number): string {
  const inner =
    column.name === null
      ? value
      : typeof value === 'object' && value !== null
        ? (value as Record<string, unknown>)[column.name]
        : undefined;
  return summaryOf(column.typeExpr, resolver, inner, { max });
}

// --- small helpers ---------------------------------------------------

function isVectorOf(te: adlast.TypeExpr, element: adlast.TypeExpr): boolean {
  if (te.typeRef.kind !== 'primitive' || te.typeRef.value !== 'Vector') return false;
  const param = te.parameters[0];
  return param !== undefined && sameTypeExpr(param, element);
}

function sameTypeExpr(a: adlast.TypeExpr, b: adlast.TypeExpr): boolean {
  if (!sameTypeRef(a.typeRef, b.typeRef)) return false;
  if (a.parameters.length !== b.parameters.length) return false;
  return a.parameters.every((p, i) => sameTypeExpr(p, b.parameters[i]));
}

function sameTypeRef(a: adlast.TypeRef, b: adlast.TypeRef): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'reference' && b.kind === 'reference') {
    return a.value.moduleName === b.value.moduleName && a.value.name === b.value.name;
  }
  return a.value === b.value;
}
