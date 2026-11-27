// The adlast pretty printer, in three checks.
//
// # 1. The round trip, which is the real test
//
// Compile a source, print the AST, compile the printed text, and
// compare the two ASTs. The exact spacing is never pinned by it, so
// a nicer layout is not a failure. It needs `adlc`, which the dev
// shell has and which has no upstream build on two platforms, so it
// runs where the compiler is and is skipped where it is not. **It is
// skipped, never faked**: the two checks below do not stand in for
// it.
//
// The one thing the round trip does not return unchanged is
// `Module.imports`, and the printer's header says why: a type
// reference is written in full and needs no import, and an
// annotation cannot be.
//
// # 2. The four declaration forms
//
// Struct, union, type alias and newtype, printed out of the
// committed fixture and compared with every run of whitespace
// collapsed. That pins the words and not the layout.
//
// # 3. Every declaration of the fixture
//
// Every declaration of every module the fixture holds — the sample
// module, the ADL standard library and the annotations module —
// prints without throwing, and what comes out balances its braces.
// It is the sweep that catches a shape the named checks miss.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import type * as adlast from '@uireg/adl-runtime/sys/adlast';
import astJson from './demo-ast.json';
import {
  modulesFromJson,
  printDecl,
  printDeclOneLine,
  printModule,
  printTypeExpr,
  type ModuleMap,
} from '../src/model/index';

const modules: ModuleMap = modulesFromJson(astJson);

/** Every run of whitespace as one space: the words, not the layout. */
function norm(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function decl(name: string): adlast.Decl {
  const d = modules['demo'].decls[name];
  if (d === undefined) throw new Error(`${name} is not in the fixture`);
  return d;
}

// --- 1. the round trip ------------------------------------------------

/**
 * `adlc`, where the platform has one.
 *
 * It is looked up on `PATH` rather than run: every way of asking
 * `adlc` to say hello -- no arguments, `--help` -- prints the usage
 * and exits 1, so an exit code says nothing about whether the
 * compiler is there.
 */
function hasAdlc(): boolean {
  const path = process.env.PATH ?? '';
  return path.split(':').some((dir) => dir !== '' && existsSync(join(dir, 'adlc')));
}

const ADLC = hasAdlc();
const temps: string[] = [];

afterAll(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

function workDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'adlui-roundtrip-'));
  temps.push(dir);
  return dir;
}

function write(dir: string, path: string, text: string): void {
  const full = join(dir, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, text);
}

/**
 * `adlc ast --combined-output` over the files named, read into
 * values.
 *
 * The read matters: `adlc` writes ADL's own JSON serialization,
 * where a union is a single-key object, and `modulesFromJson` is
 * what turns that into the values the page holds. Both sides of a
 * comparison go through it, so the two are the same shape and the
 * key order is this package's and not the compiler's.
 */
function compile(dir: string, paths: string[]): ModuleMap {
  const out = join(dir, 'ast.json');
  execFileSync('adlc', ['ast', '-I', dir, '--combined-output', out, ...paths.map((p) => join(dir, p))]);
  return modulesFromJson(JSON.parse(readFileSync(out, 'utf8')));
}

/** A module's declarations alone: `imports` does not survive a print. */
function declsOf(mod: adlast.Module): string {
  return JSON.stringify({ name: mod.name, decls: mod.decls, annotations: mod.annotations });
}

/** Every form the printer writes, in one module. */
const SOURCE = `module round {

import common.ui.FormLabel;
import sys.types.Maybe;

/// A money amount.
/// Two lines of docstring, and a blank one.
///
/// After the blank line.
struct Money {
  @FormLabel "Currency"
  String ccy = "AUD";
  Double amt = 0;
};

/// What a cell holds.
union Held {
  Void nothing;
  Money money;
  Vector<Money> many;
  StringMap<Maybe<Money>> byName;
  Nullable<String> note;
};

/// A pair of anything.
struct Both<A, B> {
  A left;
  B right;
};

type Ledger = Vector<Both<String, Money>>;

newtype Code = String;

newtype Rate = Double = 1.5;

};
`;

const ANNOTATIONS = `module common.ui {
/// The label a field shows in place of its name.
type FormLabel = String;
};
`;

describe.runIf(ADLC)('the round trip: compile, print, compile', () => {
  it('gives back the AST it was given', () => {
    const first = workDir();
    write(first, 'round.adl', SOURCE);
    write(first, 'common/ui.adl', ANNOTATIONS);
    const before = compile(first, ['round.adl', 'common/ui.adl']);

    const second = workDir();
    for (const name of ['round', 'common.ui']) {
      write(second, `${name.replace(/\./g, '/')}.adl`, printModule(before[name]));
    }
    const after = compile(second, ['round.adl', 'common/ui.adl']);

    expect(Object.keys(after).sort()).toEqual(Object.keys(before).sort());
    for (const name of Object.keys(before)) {
      expect(declsOf(after[name]), `module ${name}`).toBe(declsOf(before[name]));
    }
  });

  it('gives back the AST of the demo fixture too', () => {
    // The fixture was compiled by an in-browser ADL front end, not
    // by this `adlc`, so this leg also checks that the two agree.
    const dir = workDir();
    for (const name of ['demo', 'common.ui']) {
      write(dir, `${name.replace(/\./g, '/')}.adl`, printModule(modules[name]));
    }
    const after = compile(dir, ['demo.adl', 'common/ui.adl']);
    for (const name of ['demo', 'common.ui']) {
      expect(declsOf(after[name]), `module ${name}`).toBe(declsOf(modules[name]));
    }
  });
});

it.skipIf(ADLC)('the round trip is skipped: this platform has no adlc', () => {
  // The skip is a test of its own, so a run that silently lost the
  // compiler says so in its output rather than going quiet.
  expect(ADLC).toBe(false);
});

// --- 2. the four declaration forms ------------------------------------

describe('a struct', () => {
  it('writes its docstring, its fields and their defaults', () => {
    expect(norm(printDecl(decl('Address'), { moduleName: 'demo' }))).toBe(
      norm(`
        /// A street address.
        struct Address {
            @common.ui.FormLabel "Street and number"
            String street;
            String suburb;
            /// Four digits in Australia.
            String postcode = "3000";
        };
      `),
    );
  });

  it('writes its type parameters, and uses them in its fields', () => {
    expect(norm(printDecl(decl('Pair'), { moduleName: 'demo' }))).toContain(
      norm(`
        struct Pair<A, B> {
            A first;
            B second;
        };
      `),
    );
  });
});

describe('a union', () => {
  it('writes a Void branch as Void', () => {
    expect(norm(printDecl(decl('Order'), { moduleName: 'demo' }))).toBe(
      norm(`
        /// What a customer asked for.
        union Order {
            Person person;
            String note;
            Void cancelled;
        };
      `),
    );
  });
});

describe('a type alias', () => {
  it('writes one line', () => {
    expect(norm(printDecl(decl('Tags'), { moduleName: 'demo' }))).toBe(
      norm(`
        /// A type alias is transparent to the form.
        type Tags = Vector<String>;
      `),
    );
  });
});

describe('a newtype', () => {
  it('writes what it wraps', () => {
    expect(norm(printDecl(decl('Email'), { moduleName: 'demo' }))).toBe(
      norm(`
        /// An address, checked. A newtype edits as what it wraps.
        newtype Email = String;
      `),
    );
  });

  it('writes a default where it has one', () => {
    const rate: adlast.Decl = {
      name: 'Rate',
      version: { kind: 'nothing' },
      annotations: [],
      type_: {
        kind: 'newtype_',
        value: {
          typeParams: [],
          typeExpr: { typeRef: { kind: 'primitive', value: 'Double' }, parameters: [] },
          default: { kind: 'just', value: 1.5 },
        },
      },
    };
    expect(printDecl(rate)).toBe('newtype Rate = Double = 1.5;');
  });
});

/** One field of `demo.Person`, by name. */
function personField(name: string): adlast.Field {
  const body = decl('Person').type_;
  if (body.kind !== 'struct_') throw new Error('demo.Person is not a struct');
  const f = body.value.fields.find((x) => x.name === name);
  if (f === undefined) throw new Error(`demo.Person has no field ${name}`);
  return f;
}

describe('a type expression', () => {
  it('writes a reference of the module being read bare', () => {
    expect(printTypeExpr(personField('address').typeExpr, { moduleName: 'demo' })).toBe('Address');
  });

  it('writes a reference of another module in full, which needs no import', () => {
    expect(printTypeExpr(personField('email').typeExpr, { moduleName: 'demo' })).toBe(
      'sys.types.Maybe<Email>',
    );
  });

  it('writes the arguments of a generic', () => {
    expect(printTypeExpr(personField('rank').typeExpr, { moduleName: 'demo' })).toBe(
      'Pair<String, Int32>',
    );
  });
});

describe('a module', () => {
  it('writes one import per annotation it uses, and none for a type', () => {
    const text = printModule(modules['demo']);
    expect(text).toContain('module demo {');
    expect(text).toContain('import common.ui.FormLabel;');
    // `sys.types.Maybe` is a type, written in full, so no import.
    expect(text).not.toContain('import sys.types.Maybe;');
  });

  it('writes every declaration of the module', () => {
    const text = printModule(modules['demo']);
    for (const name of Object.keys(modules['demo'].decls)) {
      expect(text, name).toMatch(new RegExp(`\\b${name}\\b`));
    }
  });
});

describe('one line', () => {
  it('drops the docstrings and collapses the layout', () => {
    expect(printDeclOneLine(decl('Address'), { moduleName: 'demo' })).toBe(
      'struct Address { @common.ui.FormLabel "Street and number" String street; '
        + 'String suburb; String postcode = "3000"; };',
    );
  });
});

// --- 3. every declaration of the fixture ------------------------------

describe('every module of the fixture', () => {
  it('prints every declaration of every module', () => {
    const bad: string[] = [];
    for (const moduleName of Object.keys(modules)) {
      const mod = modules[moduleName];
      for (const name of Object.keys(mod.decls)) {
        let text = '';
        try {
          text = printDecl(mod.decls[name], { moduleName });
        } catch (err: unknown) {
          bad.push(`${moduleName}.${name}: ${String(err)}`);
          continue;
        }
        if (text.includes('undefined') || text.includes('[object Object]')) {
          bad.push(`${moduleName}.${name}: ${text.slice(0, 80)}`);
        }
        if (count(text, '{') !== count(text, '}')) {
          bad.push(`${moduleName}.${name}: the braces do not balance`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('prints the docstrings the fixture keeps', () => {
    const text = printDecl(modules['common.ui'].decls['FormLabel'], { moduleName: 'common.ui' });
    expect(text).toContain('/// The label a form shows for a field, in place of its name.');
    expect(text).toContain('type FormLabel = String;');
  });

  it('prints the standard library, generics and all', () => {
    const text = printModule(modules['sys.types']);
    expect(text).toContain('union Maybe<T>');
    expect(text).toContain('union Either<T1, T2>');
  });

  it('is the same text twice', () => {
    const once = printModule(modules['sys.types']);
    expect(printModule(modules['sys.types'])).toBe(once);
  });
});

function count(text: string, ch: string): number {
  let n = 0;
  for (const c of text) if (c === ch) n += 1;
  return n;
}

// A guard against the fixture moving under the tests above.
it('the fixture is there', () => {
  expect(existsSync(join(import.meta.dirname, 'demo-ast.json'))).toBe(true);
});
