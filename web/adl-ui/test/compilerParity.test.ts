// Golden fixture parity, live `adlc` parity, and resolver diagnostic tests
// for `@uireg/adl-ui/compiler`.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import type * as adlast from '@uireg/adl-runtime/sys/adlast';
import {
  bundledStdlib,
  compileAdl,
  makeCompileFn,
  type CompileFn as CompilerCompileFn,
} from '../src/compiler/index';
import {
  modulesFromJson,
  modulesToJson,
  printModule,
  type ModuleMap,
} from '../src/model/index';
import type { CompileFn as EditorCompileFn } from '../src/solid/AdlSourceEditor';

const REPO_ROOT = join(import.meta.dirname, '..', '..', '..');

function readRepoFile(relPath: string): string {
  return readFileSync(join(REPO_ROOT, relPath), 'utf8');
}

function readRepoJson(relPath: string): unknown {
  return JSON.parse(readRepoFile(relPath));
}

function mustCompile(source: string, opts?: Parameters<typeof compileAdl>[1]): {
  modules: ModuleMap;
  requested: string[];
} {
  const res = compileAdl(source, opts);
  if (!res.ok) {
    throw new Error(`expected compileAdl to succeed, got: ${res.error}`);
  }
  return { modules: res.modules, requested: res.requested };
}

function expectCompileFail(
  source: string,
  line: number,
  col: number,
  pattern: RegExp,
  opts?: Parameters<typeof compileAdl>[1],
): void {
  const res = compileAdl(source, opts);
  expect(res.ok, `expected failure for:\n${source}`).toBe(false);
  if (!res.ok) {
    expect(res.error.startsWith(`${line}:${col}: `), `error was: ${res.error}`).toBe(true);
    expect(res.error).toMatch(pattern);
  }
}

function declsSnapshot(mod: adlast.Module): {
  name: string;
  decls: Record<string, adlast.Decl>;
  annotations: adlast.Annotations;
} {
  return {
    name: mod.name,
    decls: mod.decls,
    annotations: mod.annotations,
  };
}

// --- 1. Offline golden fixture parity ---------------------------------

describe('golden AST parity against committed adlc fixtures', () => {
  const samples = [
    {
      name: 'ui_cust_comp',
      adl: 'web/playground/samples/adl/ui_cust_comp.adl',
      ast: 'web/playground/samples/ui_cust_comp-ast.json',
    },
    {
      name: 'ui_date',
      adl: 'web/playground/samples/adl/ui_date.adl',
      ast: 'web/playground/samples/ui_date-ast.json',
    },
    {
      name: 'demo',
      adl: 'web/playground/samples/adl/demo.adl',
      ast: 'web/playground/samples/demo-ast.json',
    },
  ] as const;

  for (const sample of samples) {
    it(`matches ${sample.ast} structurally and as JSON`, () => {
      const source = readRepoFile(sample.adl);
      const goldenJson = readRepoJson(sample.ast);
      const goldenModules = modulesFromJson(goldenJson);

      const { modules, requested } = mustCompile(source);

      expect(requested).toEqual([sample.name]);
      expect(Object.keys(modules)).toEqual(Object.keys(goldenModules).sort());
      expect(modules).toEqual(goldenModules);
      expect(modulesToJson(modules)).toEqual(goldenJson);
    });
  }
});

// --- 2. Live `adlc` parity --------------------------------------------

function hasAdlc(): boolean {
  const path = process.env.PATH ?? '';
  return path.split(':').some((dir) => dir !== '' && existsSync(join(dir, 'adlc')));
}

const ADLC = hasAdlc();
const temps: string[] = [];

afterAll(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

function compileWithAdlc(files: Record<string, string>, entryPaths: string[]): ModuleMap {
  const dir = mkdtempSync(join(tmpdir(), 'adlui-parity-'));
  temps.push(dir);
  for (const [relPath, content] of Object.entries(files)) {
    const full = join(dir, relPath);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
  const out = join(dir, 'ast.json');
  execFileSync('adlc', [
    'ast',
    '-I',
    dir,
    '--combined-output',
    out,
    ...entryPaths.map((p) => join(dir, p)),
  ]);
  return modulesFromJson(JSON.parse(readFileSync(out, 'utf8')));
}

/** Matches `prettyPrint.test.ts`'s `SOURCE`. */
const PRETTY_PRINT_SOURCE = `module round {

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

const COMMON_UI_SOURCE = readRepoFile('web/playground/samples/adl/common/ui.adl');

describe.runIf(ADLC)('live adlc parity', () => {
  it('matches adlc on all three playground samples', () => {
    const samples = [
      { file: 'ui_cust_comp.adl', path: 'web/playground/samples/adl/ui_cust_comp.adl' },
      { file: 'ui_date.adl', path: 'web/playground/samples/adl/ui_date.adl' },
      { file: 'demo.adl', path: 'web/playground/samples/adl/demo.adl' },
    ];
    for (const s of samples) {
      const src = readRepoFile(s.path);
      const expected = compileWithAdlc(
        { 'common/ui.adl': COMMON_UI_SOURCE, [s.file]: src },
        [s.file],
      );
      const { modules } = mustCompile(src);
      expect(modules, s.file).toEqual(expected);
    }
  });

  it('matches adlc on adl/uireg.adl', () => {
    const src = readRepoFile('adl/uireg.adl');
    const expected = compileWithAdlc({ 'uireg.adl': src }, ['uireg.adl']);
    const { modules, requested } = mustCompile(src);
    expect(requested).toEqual(['uireg']);
    expect(modules).toEqual(expected);
  });

  it('matches adlc on prettyPrint.test.ts SOURCE', () => {
    const expected = compileWithAdlc(
      { 'common/ui.adl': COMMON_UI_SOURCE, 'round.adl': PRETTY_PRINT_SOURCE },
      ['round.adl'],
    );
    const { modules, requested } = mustCompile(PRETTY_PRINT_SOURCE);
    expect(requested).toEqual(['round']);
    expect(modules).toEqual(expected);
  });

  it('matches adlc on all 19 primitives, enums, generics, and defaults', () => {
    const src = `
      module edges.all {
        import sys.types.*;

        /// An enum is a union of Void branches.
        union Colour {
          Void red;
          Void green;
          Void blue;
        };

        struct AllPrimitives {
          Void v;
          Bool b = true;
          Int8 i8 = -8;
          Int16 i16 = 16;
          Int32 i32 = 32;
          Int64 i64 = 64;
          Word8 w8 = 8;
          Word16 w16 = 16;
          Word32 w32 = 32;
          Word64 w64 = 64;
          Float fl = 1.25;
          Double db = 2.5;
          Json js = {"a": [1, false, null]};
          Bytes by;
          String st = "hello";
          Vector<Int32> vec = [1, 2, 3];
          StringMap<Bool> sm = {"ok": true};
          Nullable<String> nu = null;
          TypeToken<Colour> tok;
        };

        struct Box<A, B> {
          A first;
          Pair<B, Maybe<A>> rest;
        };

        union Choice<T> {
          Void empty;
          Box<T, Colour> full;
        };

        type Alias<X> = Either<X, Result<X, String>>;
        newtype Id = String;
        newtype Factor<T> = Double = 1.5;
      };
    `;
    const expected = compileWithAdlc({ 'edges/all.adl': src }, ['edges/all.adl']);
    const { modules } = mustCompile(src);
    expect(modules).toEqual(expected);
  });

  it('matches adlc on @SerializedName, bare/JSON annotations, and external annotations', () => {
    const metaSrc = `
      module meta {
        type Tag = Void;
        type Label = String;
        struct MetaInfo {
          Int32 rank;
        };
      };
    `;
    const targetSrc = `
      module target {
        import meta.*;

        annotation Label "module label";

        /// Struct doc.
        @Tag
        @Label "original"
        @MetaInfo {"rank": 7}
        struct Record {
          @SerializedName "wire_id"
          String id;
          String name;
          Int32 count = 0;
        };

        union Kind {
          @SerializedName "k_none"
          Void none;
          String some;
        };

        annotation Record Label "overridden";
        annotation Record::name SerializedName "wire_name";
        annotation Record::count Label "Item count";
        annotation Kind::some SerializedName "k_some";
      };
    `;
    const expected = compileWithAdlc(
      { 'meta.adl': metaSrc, 'target.adl': targetSrc },
      ['meta.adl', 'target.adl'],
    );
    const { modules, requested } = mustCompile(`${metaSrc}\n${targetSrc}`);
    expect(requested).toEqual(['meta', 'target']);
    expect(modules).toEqual(expected);
  });

  it('matches adlc on multi-module source with qualified refs and transitive closure', () => {
    const baseSrc = `
      module multi.base {
        struct Id {
          String raw;
        };
      };
    `;
    const midSrc = `
      module multi.mid {
        struct Ref {
          multi.base.Id id;
          sys.types.Maybe<String> note;
        };
      };
    `;
    const topSrc = `
      module multi.top {
        import multi.mid.Ref;
        struct Top {
          Ref ref;
        };
      };
    `;
    const expected = compileWithAdlc(
      {
        'multi/base.adl': baseSrc,
        'multi/mid.adl': midSrc,
        'multi/top.adl': topSrc,
      },
      ['multi/top.adl'],
    );
    const { modules, requested } = mustCompile(topSrc, { modules: [baseSrc, midSrc] });
    expect(requested).toEqual(['multi.top']);
    expect(modules).toEqual(expected);
  });

  it('round-trips compile -> printModule -> compile identically for both compileAdl and adlc', () => {
    const before = mustCompile(PRETTY_PRINT_SOURCE);
    const printed = printModule(before.modules['round']);
    const after = mustCompile(printed);

    expect(Object.keys(after.modules).sort()).toEqual(Object.keys(before.modules).sort());
    for (const name of Object.keys(before.modules)) {
      expect(declsSnapshot(after.modules[name]), `module ${name}`).toEqual(
        declsSnapshot(before.modules[name]),
      );
    }

    const adlcAfter = compileWithAdlc(
      { 'common/ui.adl': COMMON_UI_SOURCE, 'round.adl': printed },
      ['round.adl'],
    );
    expect(declsSnapshot(after.modules['round'])).toEqual(declsSnapshot(adlcAfter['round']));
  });
});

it.skipIf(ADLC)('live adlc parity is skipped: this platform has no adlc', () => {
  expect(ADLC).toBe(false);
});

// --- 3. Offline compile-print-compile round-trip ----------------------

describe('compile -> printModule -> compile round-trip (offline)', () => {
  it('preserves structs, unions, generics, defaults, docstrings, annotations, and @SerializedName', () => {
    const src = `
      module rt {
        import common.ui.FormLabel;
        import sys.types.Maybe;

        type Marker = Void;

        /// Top-level record.
        @Marker
        struct Entry<T> {
          @FormLabel "Key"
          @SerializedName "k"
          String key;
          Maybe<T> value;
          Int32 version = 1;
        };

        union Status {
          Void ok;
          @SerializedName "err_msg"
          String error;
        };

        type StringEntry = Entry<String>;
        newtype Rate = Double = 2.5;
      };
    `;
    const first = mustCompile(src);
    const printed = printModule(first.modules['rt']);
    const second = mustCompile(printed);

    expect(declsSnapshot(second.modules['rt'])).toEqual(declsSnapshot(first.modules['rt']));
  });
});

// --- 4. Resolver diagnostics ------------------------------------------

describe('resolver diagnostics', () => {
  it('reports duplicate module names', () => {
    const src = [
      'module dup { struct A {}; };',
      'module dup { struct B {}; };',
    ].join('\n');
    expectCompileFail(src, 2, 8, /duplicate module 'dup'/);
  });

  it('reports duplicate declaration names within a module', () => {
    const src = [
      'module m {',
      '  struct Foo {};',
      '  type Foo = String;',
      '};',
    ].join('\n');
    expectCompileFail(src, 3, 8, /duplicate declaration 'Foo'/);
  });

  it('reports duplicate field names in structs and unions', () => {
    expectCompileFail(
      'module m {\n  struct S {\n    String x;\n    Int32 x;\n  };\n};',
      4,
      11,
      /duplicate field 'x'/,
    );
    expectCompileFail(
      'module m {\n  union U {\n    Void a;\n    String a;\n  };\n};',
      4,
      12,
      /duplicate field 'a'/,
    );
  });

  it('reports duplicate type parameters', () => {
    expectCompileFail(
      'module m {\n  struct Pair<T, T> { T a; };\n};',
      2,
      18,
      /duplicate type parameter 'T'/,
    );
  });

  it('reports unknown modules, unknown declarations, and conflicting imports', () => {
    expectCompileFail(
      'module m {\n  import no.such.*;\n  struct S {};\n};',
      2,
      3,
      /unknown module 'no\.such'/,
    );
    expectCompileFail(
      'module m {\n  import sys.types.Nope;\n  struct S {};\n};',
      2,
      3,
      /unknown declaration 'sys\.types\.Nope'/,
    );
    expectCompileFail(
      [
        'module a { type X = String; };',
        'module b { type X = Int32; };',
        'module c {',
        '  import a.X;',
        '  import b.X;',
        '  struct S { X x; };',
        '};',
      ].join('\n'),
      5,
      3,
      /conflicting import for 'X'/,
    );
  });

  it('reports unresolved and ambiguous types and annotations', () => {
    expectCompileFail(
      'module m {\n  struct S {\n    Unknown x;\n  };\n};',
      3,
      5,
      /unresolved type 'Unknown'/,
    );
    expectCompileFail(
      'module m {\n  struct S {\n    no.mod.Foo x;\n  };\n};',
      3,
      5,
      /unknown module 'no\.mod'/,
    );
    expectCompileFail(
      'module m {\n  struct S {\n    sys.types.Nope x;\n  };\n};',
      3,
      5,
      /unresolved type 'sys\.types\.Nope'/,
    );
    expectCompileFail(
      [
        'module a { type Dup = String; };',
        'module b { type Dup = Int32; };',
        'module c {',
        '  import a.*;',
        '  import b.*;',
        '  struct S { Dup d; };',
        '};',
      ].join('\n'),
      6,
      14,
      /ambiguous type 'Dup'/,
    );
    expectCompileFail(
      'module m {\n  @Missing "x"\n  struct S {};\n};',
      2,
      4,
      /unresolved annotation 'Missing'/,
    );
    expectCompileFail(
      'module m {\n  @no.mod.Ann "x"\n  struct S {};\n};',
      2,
      4,
      /unknown module 'no\.mod'/,
    );
    expectCompileFail(
      'module m {\n  struct Box<T> { T v; };\n  @Box 1\n  struct S {};\n};',
      3,
      4,
      /cannot take type parameters/,
    );
  });

  it('reports generic arity mismatches for primitives, type params, and declarations', () => {
    expectCompileFail(
      'module m { struct S { String<Int32> x; }; };',
      1,
      23,
      /primitive 'String' expects 0 type arguments, got 1/,
    );
    expectCompileFail(
      'module m { struct S { Vector x; }; };',
      1,
      23,
      /primitive 'Vector' expects 1 type argument, got 0/,
    );
    expectCompileFail(
      'module m { struct S { StringMap<String, Int32> x; }; };',
      1,
      23,
      /primitive 'StringMap' expects 1 type argument, got 2/,
    );
    expectCompileFail(
      'module m { struct S { Nullable x; }; };',
      1,
      23,
      /primitive 'Nullable' expects 1 type argument, got 0/,
    );
    expectCompileFail(
      'module m { struct S { TypeToken x; }; };',
      1,
      23,
      /primitive 'TypeToken' expects 1 type argument, got 0/,
    );
    expectCompileFail(
      'module m { struct S<T> { T<Int32> x; }; };',
      1,
      26,
      /type parameter 'T' does not accept type arguments/,
    );
    expectCompileFail(
      'module m { import sys.types.Maybe; struct S { Maybe x; }; };',
      1,
      47,
      /type 'sys\.types\.Maybe' expects 1 type argument, got 0/,
    );
    expectCompileFail(
      'module m { import sys.types.Pair; struct S { Pair<String> x; }; };',
      1,
      46,
      /type 'sys\.types\.Pair' expects 2 type arguments, got 1/,
    );
    expectCompileFail(
      'module m { struct A {}; struct S { A<String> x; }; };',
      1,
      36,
      /type 'm\.A' expects 0 type arguments, got 1/,
    );
  });

  it('validates @SerializedName string values and external annotation targets', () => {
    expectCompileFail(
      'module m {\n  struct S {\n    @SerializedName 123\n    String x;\n  };\n};',
      3,
      5,
      /@SerializedName requires a string value/,
    );
    expectCompileFail(
      'module m {\n  struct S { String x; };\n  annotation S::x SerializedName null;\n};',
      3,
      3,
      /@SerializedName requires a string value/,
    );
    expectCompileFail(
      'module m {\n  type Tag = Void;\n  annotation Missing @Tag;\n};',
      3,
      14,
      /unknown declaration 'Missing'/,
    );
    expectCompileFail(
      'module m {\n  type Tag = Void;\n  type Alias = String;\n  annotation Alias::x @Tag;\n};',
      4,
      14,
      /declaration 'Alias' has no fields/,
    );
    expectCompileFail(
      'module m {\n  type Tag = Void;\n  struct S { String x; };\n  annotation S::missing @Tag;\n};',
      4,
      17,
      /unknown field 'missing' on declaration 'S'/,
    );
  });

  it('never throws on malformed syntax or empty input', () => {
    const res = compileAdl('not valid adl @@@');
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toMatch(/^1:1: /);
    }
  });
});

// --- 5. Options, overrides, and `makeCompileFn` -----------------------

describe('compileAdl options, overrides, and makeCompileFn', () => {
  it('supports extra modules as ADL source string, string[], and ModuleMap while pruning unused modules', () => {
    const libA = 'module lib.a { type Code = String; };';
    const libB = 'module lib.b { type Unused = Int32; };';
    const user = 'module app { import lib.a.Code; struct Item { Code code; }; };';

    const fromStr = mustCompile(user, { modules: `${libA}\n${libB}` });
    expect(fromStr.requested).toEqual(['app']);
    expect(Object.keys(fromStr.modules).sort()).toEqual(['app', 'lib.a', 'sys.annotations']);

    const fromArr = mustCompile(user, { modules: [libA, libB] });
    expect(fromArr.modules).toEqual(fromStr.modules);

    const precompiled = mustCompile(`${libA}\n${libB}`).modules;
    const fromMap = mustCompile(user, { modules: precompiled });
    expect(fromMap.modules).toEqual(fromStr.modules);
  });

  it('allows user source to override bundled common.ui cleanly', () => {
    const src = `
      module common.ui {
        type CustomRenderer = String;
        type CustomHint = String;
      };
      module page {
        import common.ui.CustomHint;
        struct Card {
          @CustomHint "Enter title"
          String title;
        };
      };
    `;
    const { modules, requested } = mustCompile(src);
    expect(requested).toEqual(['common.ui', 'page']);
    expect(Object.keys(modules['common.ui'].decls).sort()).toEqual([
      'CustomHint',
      'CustomRenderer',
    ]);
    // Bundled stdlib remains untouched after an override.
    expect(Object.keys(bundledStdlib()['common.ui'].decls).sort()).toEqual([
      'CustomRenderer',
      'FormLabel',
    ]);
  });

  it('makeCompileFn matches AdlSourceEditor CompileFn contract', async () => {
    // Compile-time structural assignability check between compiler and editor types.
    const fn: CompilerCompileFn = makeCompileFn();
    const editorFn: EditorCompileFn = fn;

    const okAnswer = await editorFn('module hi { struct S { String name; }; };');
    expect(okAnswer.ok).toBe(true);
    if (okAnswer.ok) {
      expect(okAnswer.compiled.requested).toEqual(['hi']);
      expect(modulesFromJson(JSON.parse(okAnswer.compiled.ast))).toEqual(okAnswer.compiled.modules);
    }

    const failAnswer = await editorFn('module hi { struct S { Nope x; }; };');
    expect(failAnswer.ok).toBe(false);
    if (!failAnswer.ok) {
      expect(failAnswer.error).toMatch(/^1:24: unresolved type 'Nope'/);
    }
  });
});
