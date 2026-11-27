// The walk, over the AST an ADL front end compiled from the sample
// module, `demo.adl`.
//
// The fixture is committed, so these tests need neither a wasm
// module nor a compiler.

import { describe, expect, it } from 'vitest';
import astJson from './demo-ast.json';
import {
  createVEditorFor,
  declChoices,
  modulesFromJson,
  resolverFromModules,
  typeExprOf,
  type Factory,
  type ModuleMap,
  type OVEditor,
} from '../src/model/index';
import { countingFactory, type Note } from './countingFactory';

const modules: ModuleMap = modulesFromJson(astJson);
const resolver = resolverFromModules(modules);

function editorFor(name: string, factory: Factory<Note>): OVEditor<unknown, Note> {
  const choice = declChoices(modules, ['demo']).find((c) => c.name === name);
  if (choice === undefined) throw new Error(`${name} is not in the fixture`);
  return createVEditorFor(typeExprOf(choice), resolver, factory);
}

describe('the AST', () => {
  it('reads the modules the text declared and the ones it imported', () => {
    expect(Object.keys(modules).sort()).toEqual([
      'common.ui',
      'demo',
      'sys.annotations',
      'sys.types',
    ]);
  });

  it('lists the declarations of one module, sorted', () => {
    expect(declChoices(modules, ['demo']).map((c) => `${c.form} ${c.name}`)).toEqual([
      'struct Address',
      'struct Date',
      'struct Delivery',
      'newtype Email',
      'struct Geoloc',
      'union Order',
      'struct Pair',
      'struct Person',
      'type Tags',
      'union Temperature',
    ]);
  });

  it('keeps the type parameters of a generic', () => {
    const pair = declChoices(modules, ['demo']).find((c) => c.name === 'Pair');
    expect(pair?.typeParams).toEqual(['A', 'B']);
  });
});

describe('a struct', () => {
  it('derives one editor per field, labelled', () => {
    const factory = countingFactory();
    const ve = editorFor('Address', factory);
    const note = ve.render(() => ve.initialState, () => {});
    expect(note.kind).toBe('struct');
    expect(note.labels).toEqual(['Street and number', 'Suburb', 'Postcode']);
  });

  it('takes a label from the FormLabel annotation, and humanises the rest', () => {
    const factory = countingFactory();
    const ve = editorFor('Address', factory);
    const note = ve.render(() => ve.initialState, () => {});
    // `street` carries @FormLabel; `suburb` does not.
    expect(note.labels[0]).toBe('Street and number');
    expect(note.labels[1]).toBe('Suburb');
  });

  it('carries the /// docstring through as help text', () => {
    const factory = countingFactory();
    const ve = editorFor('Address', factory);
    const note = ve.render(() => ve.initialState, () => {});
    expect(note.docs[2]).toBe('Four digits in Australia.');
  });

  it('seeds the initial state from the ADL defaults', () => {
    const factory = countingFactory();
    const ve = editorFor('Address', factory);
    const v = ve.valueFromState(ve.initialState);
    // street and suburb have no default and are empty, which a
    // String accepts, so the whole struct is valid at once.
    expect(v.isValid).toBe(true);
    expect(v.isValid && (v.value as Record<string, unknown>).postcode).toBe('3000');
  });

  it("reports a field's error with the field's label", () => {
    const factory = countingFactory();
    const ve = editorFor('Person', factory);
    const state = ve.update(ve.initialState, {
      kind: 'field',
      field: 'age',
      event: 'not a number',
    });
    const v = ve.valueFromState(state);
    expect(v.isValid).toBe(false);
    expect(v.isValid === false && v.errors.some((e) => e.startsWith('Age:'))).toBe(true);
  });

  it('round-trips a value', () => {
    const factory = countingFactory();
    const ve = editorFor('Address', factory);
    const value = { street: '1 Smith St', suburb: 'Fitzroy', postcode: '3065' };
    const v = ve.valueFromState(ve.stateFromValue(value));
    expect(v.isValid && v.value).toEqual(value);
  });
});

/**
 * A whole Person. The empty form is **not** valid -- `rank.second`
 * is an `Int32` with no default, and the empty text is not a whole
 * number -- so a test about one field starts from a complete value.
 */
function aPerson(): Record<string, unknown> {
  return {
    name: 'Ada',
    age: 36,
    member: false,
    email: { kind: 'nothing' },
    nickname: null,
    address: { street: '1 Smith St', suburb: 'Fitzroy', postcode: '3065' },
    tags: [],
    notes: {},
    prefers: 'hot',
    rank: { first: 'gold', second: 2 },
  };
}

describe('a generic', () => {
  it('substitutes the parameters, so no typeParam reaches the editor', () => {
    const factory = countingFactory();
    const ve = editorFor('Person', factory);
    const v = ve.valueFromState(ve.stateFromValue(aPerson()));
    expect(v.isValid).toBe(true);
    expect(v.isValid && (v.value as Record<string, unknown>).rank).toEqual({
      first: 'gold',
      second: 2,
    });
  });

  it('leaves the empty form invalid where a primitive has no default', () => {
    const factory = countingFactory();
    const ve = editorFor('Person', factory);
    const v = ve.valueFromState(ve.initialState);
    expect(v.isValid).toBe(false);
  });
});

describe('a union', () => {
  it('starts with no branch chosen, and says so', () => {
    const factory = countingFactory();
    const ve = editorFor('Order', factory);
    const v = ve.valueFromState(ve.initialState);
    expect(v.isValid).toBe(false);
    expect(v.isValid === false && v.errors[0]).toContain('choose a branch');
  });

  it('keeps what was typed in a branch across a switch away and back', () => {
    const factory = countingFactory();
    const ve = editorFor('Order', factory);
    let s = ve.update(ve.initialState, { kind: 'switch', field: 'note' });
    s = ve.update(s, { kind: 'update', field: 'note', event: 'two flat whites' });
    s = ve.update(s, { kind: 'switch', field: 'cancelled' });
    s = ve.update(s, { kind: 'switch', field: 'note' });
    const v = ve.valueFromState(s);
    expect(v.isValid && v.value).toEqual({ kind: 'note', value: 'two flat whites' });
  });

  it('gives a Void branch the value null', () => {
    const factory = countingFactory();
    const ve = editorFor('Order', factory);
    const s = ve.update(ve.initialState, { kind: 'switch', field: 'cancelled' });
    const v = ve.valueFromState(s);
    expect(v.isValid && v.value).toEqual({ kind: 'cancelled', value: null });
  });

  it('edits an all-Void union as the branch name alone', () => {
    const factory = countingFactory();
    const ve = editorFor('Temperature', factory);
    const v = ve.valueFromState(ve.stateFromValue('cold'));
    expect(v.isValid && v.value).toBe('cold');
  });
});

describe('Maybe, Nullable and the containers', () => {
  it('draws a Maybe of a String as a tick and an editor', () => {
    const factory = countingFactory();
    const ve = editorFor('Person', factory);
    const fieldEditors = renderFields(ve, factory);
    expect(fieldEditors.email).toBe('maybe');
  });

  it('is nothing until the tick is set', () => {
    const factory = countingFactory();
    const ve = editorFor('Person', factory);
    const v = ve.valueFromState(ve.stateFromValue(aPerson()));
    expect(v.isValid && (v.value as Record<string, unknown>).email).toEqual({ kind: 'nothing' });
  });

  it('adds and removes a vector element', () => {
    const factory = countingFactory();
    const ve = editorFor('Person', factory);
    let s = ve.update(ve.stateFromValue(aPerson()), {
      kind: 'field',
      field: 'tags',
      event: { kind: 'add' },
    });
    s = ve.update(s, {
      kind: 'field',
      field: 'tags',
      event: { kind: 'element', index: 0, event: 'regular' },
    });
    const v = ve.valueFromState(s);
    expect(v.isValid && (v.value as Record<string, unknown>).tags).toEqual(['regular']);
    s = ve.update(s, { kind: 'field', field: 'tags', event: { kind: 'remove', index: 0 } });
    const v2 = ve.valueFromState(s);
    expect(v2.isValid && (v2.value as Record<string, unknown>).tags).toEqual([]);
  });

  it('refuses a string map with no key', () => {
    const factory = countingFactory();
    const ve = editorFor('Person', factory);
    const s = ve.update(ve.stateFromValue(aPerson()), {
      kind: 'field',
      field: 'notes',
      event: { kind: 'add' },
    });
    const v = ve.valueFromState(s);
    expect(v.isValid).toBe(false);
    expect(v.isValid === false && v.errors.some((e) => e.includes('the key is empty'))).toBe(true);
  });
});

describe('the custom hook', () => {
  it('wins over the generic walk, at any depth', () => {
    const factory = countingFactory({
      customVEditor: (ctx) =>
        ctx.typeExpr.typeRef.kind === 'reference' &&
        ctx.typeExpr.typeRef.value.name === 'Address'
          ? {
              initialState: 'custom',
              stateFromValue: () => 'custom',
              valueFromState: () => ({ isValid: true as const, value: { custom: true } }),
              update: (s: unknown) => s,
              render: () => ({ kind: 'custom', labels: [], docs: [] }) as Note,
            }
          : null,
    });
    const ve = editorFor('Person', factory);
    const v = ve.valueFromState(ve.stateFromValue(aPerson()));
    expect(v.isValid && (v.value as Record<string, unknown>).address).toEqual({ custom: true });
  });

  it('is given the declaration and the field the type was reached through', () => {
    const seen: string[] = [];
    const factory = countingFactory({
      customVEditor: (ctx) => {
        if (ctx.scopedDecl !== null && ctx.field !== null) {
          seen.push(`${ctx.scopedDecl.decl.name}::${ctx.field.name}`);
        }
        return null;
      },
    });
    editorFor('Address', factory);
    // Upstream recurses into a struct field with a null context, so
    // this list would be empty there.
    expect(seen).toEqual(['Address::street', 'Address::suburb', 'Address::postcode']);
  });
});

/** The widget kind each field of a struct editor rendered. */
function renderFields(ve: OVEditor<unknown, Note>, _factory: Factory<Note>): Record<string, string> {
  const note = ve.render(() => ve.initialState, () => {});
  const out: Record<string, string> = {};
  note.children?.forEach((c) => {
    out[c.name] = c.note.kind;
  });
  return out;
}
