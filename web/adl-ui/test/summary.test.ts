// One line per value: the shapes the walk meets, and the one type
// that is not walked.
//
// A table that shows one value per row draws these lines, and a wrong
// word is cheapest to find here. The types come from the committed
// fixture, `demo-ast.json`, so this run needs no compiler.
//
// `model/summary.ts`, "The one type that is not walked", is the
// second half: a host that stores an ADL type as text declares it as
// `rules.ValueType` or `rules.AdlType`, and the line is the pretty
// printer's output, cut. The type expressions below are written by
// hand, because the fixture does not declare that module.

import { describe, expect, it } from 'vitest';
import type * as adlast from '@uireg/adl-runtime/sys/adlast';
import astJson from './demo-ast.json';
import {
  modulesFromJson,
  resolverFromModules,
  summaryOf,
  type ModuleMap,
} from '../src/model/index';

const modules: ModuleMap = modulesFromJson(astJson);
const resolver = resolverFromModules(modules);

/** A type expression naming one declaration, with the parameters given. */
function named(moduleName: string, name: string, ...parameters: adlast.TypeExpr[]): adlast.TypeExpr {
  return { typeRef: { kind: 'reference', value: { moduleName, name } }, parameters };
}

/** One primitive, as a type expression. */
function prim(name: string, ...parameters: adlast.TypeExpr[]): adlast.TypeExpr {
  return { typeRef: { kind: 'primitive', value: name }, parameters };
}

const stringTe = prim('String');

// --- the shapes the walk meets ---------------------------------------

describe('the shapes the walk meets', () => {
  it('a Void writes nothing', () => {
    expect(summaryOf(prim('Void'), resolver, null)).toBe('');
  });

  it('a string writes itself, unquoted', () => {
    expect(summaryOf(stringTe, resolver, 'a b c')).toBe('a b c');
  });

  it('a vector writes its elements, and counts them when they do not fit', () => {
    const vec = prim('Vector', stringTe);
    expect(summaryOf(vec, resolver, ['a', 'b'])).toBe('a, b');
    expect(summaryOf(vec, resolver, ['aaaa', 'bbbb', 'cccc'], { max: 8 })).toBe('3 items');
  });

  it('a string map writes its keys and values', () => {
    const map = prim('StringMap', stringTe);
    expect(summaryOf(map, resolver, { a: '1', b: '2' })).toBe('a 1, b 2');
  });

  it('a line longer than the cell is cut with an ellipsis', () => {
    expect(summaryOf(stringTe, resolver, 'abcdefghij', { max: 5 })).toBe('abcd…');
  });
});

// --- the shapes a declaration adds ------------------------------------

describe('a declaration of the fixture', () => {
  it('a struct writes `<label> <value>` per field, joined by a comma', () => {
    const line = summaryOf(named('demo', 'Address'), resolver, {
      street: '1 Smith St',
      suburb: 'Carlton',
      postcode: '3053',
    });
    expect(line).toContain('1 Smith St');
    expect(line).toContain('Suburb Carlton');
    expect(line).toContain('Postcode 3053');
  });

  it('a union writes the branch label, then the branch value', () => {
    expect(summaryOf(named('demo', 'Order'), resolver, { kind: 'note', value: 'ring first' }))
      .toBe('Note ring first');
  });

  it('a Maybe with no value writes nothing', () => {
    expect(summaryOf(named('sys.types', 'Maybe', stringTe), resolver, { kind: 'nothing' })).toBe('');
  });

  it('a newtype is transparent: it writes what it wraps', () => {
    expect(summaryOf(named('demo', 'Email'), resolver, 'a@b.c')).toBe('a@b.c');
  });

  it('a type alias is transparent too', () => {
    expect(summaryOf(named('demo', 'Tags'), resolver, ['red', 'blue'])).toBe('red, blue');
  });
});

// --- the one type that is not walked ----------------------------------

/** A stored ADL type, as `rules.AdlType` holds one. */
function storedMoney(): { source: string; decl: string; ast: string } {
  const ast = {
    money: {
      name: 'money',
      imports: [],
      annotations: [],
      decls: {
        Money: {
          name: 'Money',
          version: 'nothing',
          annotations: [],
          type_: {
            struct_: {
              typeParams: [],
              fields: [
                field('ccy', 'String'),
                field('amt', 'Double'),
              ],
            },
          },
        },
      },
    },
  };
  return {
    source: 'module money {\nstruct Money { String ccy; Double amt; };\n};',
    decl: 'money.Money',
    ast: JSON.stringify(ast),
  };
}

/** One field, in ADL's own JSON serialization, as a compiler writes it. */
function field(name: string, primitive: string): unknown {
  return {
    name,
    serializedName: name,
    typeExpr: { typeRef: { primitive }, parameters: [] },
    default: 'nothing',
    annotations: [],
  };
}

/** The line for a stored type, at either of the two names. */
function typeLine(name: 'ValueType' | 'AdlType', value: unknown, max?: number): string {
  return summaryOf(named('rules', name), resolver, value, max === undefined ? {} : { max });
}

describe('a stored ADL type', () => {
  it('ValueType, with no type: none', () => {
    expect(typeLine('ValueType', { kind: 'none' })).toBe('none');
  });

  it('ValueType, with a type: the pretty printer, cut to one line', () => {
    expect(typeLine('ValueType', { kind: 'adl', value: storedMoney() })).toBe(
      'struct Money { String ccy; Double amt; };',
    );
  });

  it('ValueType, in a cell too narrow: the headline', () => {
    expect(typeLine('ValueType', { kind: 'adl', value: storedMoney() }, 24)).toBe(
      'struct Money · 2 fields',
    );
  });

  it('AdlType, the payload on its own', () => {
    expect(typeLine('AdlType', storedMoney())).toBe(
      'struct Money { String ccy; Double amt; };',
    );
  });

  it('a stored AST that will not read falls back to the source, cut', () => {
    const broken = { ...storedMoney(), ast: 'not json' };
    expect(typeLine('AdlType', broken, 200)).toBe(
      'module money { struct Money { String ccy; Double amt; }; };',
    );
  });

  it('nothing stored at all says so', () => {
    expect(typeLine('AdlType', { source: '', decl: '', ast: '' })).toBe('no type');
  });
});
