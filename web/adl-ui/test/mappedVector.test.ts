// A vector as a table of summary rows.
//
// The table is the stock parts joined, so the test drives the joined
// editor and asks three things of it: the columns come from the
// summary type, the cells come from each element's value, and the
// four events move the vector. The types come from the committed
// fixture, `demo-ast.json`, so this run needs no compiler.
//
// `model/mappedVector.ts`, "Why two types, and not one", is the case
// the mapped half tests: the summary type holds the element whole in
// one of its fields, so the columns are the words a person reads and
// the row editor still edits every part.

import { describe, expect, it } from 'vitest';
import type * as adlast from '@uireg/adl-runtime/sys/adlast';
import astJson from './demo-ast.json';
import {
  mappedVectorVEditor,
  modulesFromJson,
  resolverFromModules,
  type Factory,
  type IVEditor,
  type ModuleMap,
  type TableEditorProps,
} from '../src/model/index';
import { countingFactory, type Note } from './countingFactory';

const modules: ModuleMap = modulesFromJson(astJson);
const resolver = resolverFromModules(modules);

/** A type expression naming one declaration. */
function named(moduleName: string, name: string): adlast.TypeExpr {
  return { typeRef: { kind: 'reference', value: { moduleName, name } }, parameters: [] };
}

/** One primitive, as a type expression. */
function prim(name: string): adlast.TypeExpr {
  return { typeRef: { kind: 'primitive', value: name }, parameters: [] };
}

/**
 * The test's view layer: `countingFactory`, with the table slot
 * filled. The props of the last table render are kept, because the
 * assertions are about them and not about the note.
 */
function tableFactory(): { factory: Factory<Note>; last: () => TableEditorProps<Note> } {
  let kept: TableEditorProps<Note> | null = null;
  return {
    factory: {
      ...countingFactory(),
      renderTableEditor: (props: TableEditorProps<Note>): Note => {
        kept = props;
        return { kind: 'custom', labels: props.columns.map((c) => c.label), docs: [] };
      },
    },
    last: () => {
      if (kept === null) throw new Error('the table was never rendered');
      return kept;
    },
  };
}

/**
 * Render an editor over the state given, and answer the table's props.
 * The state is a box, so an event can be applied and the props read
 * again, which is how the page uses it.
 */
function drive<A>(
  ve: IVEditor<A[], unknown, unknown, Note>,
  factory: { last: () => TableEditorProps<Note> },
  value: A[],
): { props: () => TableEditorProps<Note>; fire: (event: unknown) => void; value: () => A[] } {
  let state: unknown = ve.stateFromValue(value);
  const render = (): void => {
    ve.render(
      () => state,
      () => undefined,
    );
  };
  render();
  return {
    props: () => {
      render();
      return factory.last();
    },
    fire: (event) => {
      state = ve.update(state, event);
      render();
    },
    value: () => {
      const vv = ve.valueFromState(state);
      if (!vv.isValid) throw new Error(vv.errors.join('; '));
      return vv.value;
    },
  };
}

interface Address {
  street: string;
  suburb: string;
  postcode: string;
}

const home: Address = {
  street: '1 Short St',
  suburb: 'Newtown',
  postcode: '2042',
};

const work: Address = {
  street: '2 Long Rd',
  suburb: 'Erskineville',
  postcode: '2043',
};

/** The identity table: the element is its own summary row. */
function addresses(): {
  ve: IVEditor<Address[], unknown, unknown, Note>;
  factory: { last: () => TableEditorProps<Note> };
} {
  const f = tableFactory();
  return {
    ve: mappedVectorVEditor<Address, Address, Note>({
      resolver,
      factory: () => f.factory,
      rowType: named('demo', 'Address'),
      aFromB: (b) => b,
      bFromA: (a) => a,
    }),
    factory: f,
  };
}

describe('the columns', () => {
  it('are the summary type\'s fields, in its order', () => {
    const { ve, factory } = addresses();
    const t = drive(ve, factory, [home]);
    expect(t.props().columns.map((c) => c.name)).toEqual(['street', 'suburb', 'postcode']);
  });

  it('name the declaration the table is of', () => {
    const { ve, factory } = addresses();
    const t = drive(ve, factory, [home]);
    expect(t.props().decl?.decl.name).toBe('Address');
  });

  it('are one column of one line when the summary type is not a struct', () => {
    const f = tableFactory();
    const ve = mappedVectorVEditor<string, string, Note>({
      resolver,
      factory: () => f.factory,
      rowType: prim('String'),
      aFromB: (b) => b,
      bFromA: (a) => a,
    });
    const t = drive(ve, f, ['one', 'two']);
    expect(t.props().columns.map((c) => c.name)).toEqual(['value']);
    expect(t.props().rows()).toHaveLength(2);
  });
});

describe('the rows', () => {
  it('summarise one element each, in the columns\' order', () => {
    const { ve, factory } = addresses();
    const t = drive(ve, factory, [home, work]);
    const rows = t.props().rows();
    expect(rows).toHaveLength(2);
    expect(rows[0].cells[0]).toContain('1 Short St');
    expect(rows[0].cells[1]).toContain('Newtown');
    expect(rows[1].cells[2]).toContain('2043');
    expect(rows.every((r) => r.errors.length === 0)).toBe(true);
  });

  it('show the summary type\'s defaults in an added row', () => {
    const { ve, factory } = addresses();
    const t = drive(ve, factory, []);
    t.fire({ kind: 'add' });
    const rows = t.props().rows();
    expect(rows).toHaveLength(1);
    // demo.Address declares a default postcode and no default street,
    // so an added row is already a value.
    expect(rows[0].errors).toEqual([]);
    expect(rows[0].cells[2]).toBe('3000');
  });

  it('carry the reasons, and no cells, when a row holds no value', () => {
    // demo.Date is three Int32, none of them defaulted, so an added
    // row is not a value yet. The table says so rather than showing a
    // half value.
    const f = tableFactory();
    const ve = mappedVectorVEditor<unknown, unknown, Note>({
      resolver,
      factory: () => f.factory,
      rowType: named('demo', 'Date'),
      aFromB: (b) => b,
      bFromA: (a) => a,
    });
    let state: unknown = ve.stateFromValue([]);
    state = ve.update(state, { kind: 'add' });
    ve.render(
      () => state,
      () => undefined,
    );
    const rows = f.last().rows();
    expect(rows[0].cells).toEqual(['', '', '']);
    expect(rows[0].errors).toHaveLength(3);
    expect(ve.valueFromState(state).isValid).toBe(false);
  });
});

describe('the four events', () => {
  it('add appends a row', () => {
    const { ve, factory } = addresses();
    const t = drive(ve, factory, [home]);
    t.fire({ kind: 'add' });
    expect(t.props().rows()).toHaveLength(2);
  });

  it('remove drops the row named, and leaves the rest in order', () => {
    const { ve, factory } = addresses();
    const t = drive(ve, factory, [home, work]);
    t.fire({ kind: 'remove', index: 0 });
    expect(t.value()).toEqual([work]);
  });

  it('move reorders the vector', () => {
    const { ve, factory } = addresses();
    const t = drive(ve, factory, [home, work]);
    t.fire({ kind: 'move', from: 0, to: 1 });
    expect(t.value()).toEqual([work, home]);
  });

  it('move off either end changes nothing', () => {
    const { ve, factory } = addresses();
    const t = drive(ve, factory, [home, work]);
    t.fire({ kind: 'move', from: 0, to: -1 });
    t.fire({ kind: 'move', from: 1, to: 2 });
    expect(t.value()).toEqual([home, work]);
  });
});

describe('the two maps', () => {
  // demo.Delivery holds a demo.Date whole, in its `on` member, which
  // is the shape the head comment calls "B holds A whole".
  interface Date_ {
    year: number;
    month: number;
    day: number;
  }

  interface Delivery {
    at: { lat: number; long: number };
    on: Date_;
    note: string;
  }

  const first: Date_ = { year: 2026, month: 11, day: 28 };
  const second: Date_ = { year: 2027, month: 1, day: 1 };

  function deliveries(): {
    ve: IVEditor<Date_[], unknown, unknown, Note>;
    factory: { last: () => TableEditorProps<Note> };
  } {
    const f = tableFactory();
    return {
      ve: mappedVectorVEditor<Date_, Delivery, Note>({
        resolver,
        factory: () => f.factory,
        rowType: named('demo', 'Delivery'),
        aFromB: (b) => b.on,
        bFromA: (a) => ({ at: { lat: 0, long: 0 }, on: a, note: '' }),
      }),
      factory: f,
    };
  }

  it('draw the columns of the summary type, not of the element', () => {
    const { ve, factory } = deliveries();
    const t = drive(ve, factory, [first]);
    expect(t.props().columns.map((c) => c.name)).toEqual(['at', 'on', 'note']);
  });

  it('round-trip the element through the row', () => {
    const { ve, factory } = deliveries();
    const t = drive(ve, factory, [first, second]);
    expect(t.value()).toEqual([first, second]);
  });

  it('keep the maps on an event', () => {
    const { ve, factory } = deliveries();
    const t = drive(ve, factory, [first, second]);
    t.fire({ kind: 'move', from: 1, to: 0 });
    expect(t.value()).toEqual([second, first]);
  });
});

describe('the fallback', () => {
  it('draws the generic list when the view layer has no table', () => {
    // countingFactory leaves renderTableEditor unset, which is the
    // factory of a view layer that has not met this editor.
    const factory = countingFactory();
    const ve = mappedVectorVEditor<Address, Address, Note>({
      resolver,
      factory: () => factory,
      rowType: named('demo', 'Address'),
      aFromB: (b) => b,
      bFromA: (a) => a,
    });
    const note = ve.render(
      () => ve.stateFromValue([home]),
      () => undefined,
    );
    expect(note.kind).toBe('vector');
  });
});
