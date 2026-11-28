// Unit tests for the pure TypeScript ADL lexer, JSON literal parser, and ADL parser.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { parseJsonText } from '../src/compiler/json';
import { CompileError, formatCompileError, tokenize } from '../src/compiler/lexer';
import { parseAdl } from '../src/compiler/parser';

const REPO_ROOT = join(import.meta.dirname, '..', '..', '..');

function readRepoFile(relPath: string): string {
  return readFileSync(join(REPO_ROOT, relPath), 'utf8');
}

function expectCompileError(fn: () => unknown, line: number, col: number, pattern?: RegExp): void {
  let caught: unknown;
  try {
    fn();
  } catch (err) {
    caught = err;
  }
  expect(caught).toBeInstanceOf(CompileError);
  const ce = caught as CompileError;
  expect(ce.line).toBe(line);
  expect(ce.col).toBe(col);
  expect(ce.message.startsWith(`${line}:${col}: `)).toBe(true);
  if (pattern !== undefined) {
    expect(ce.reason).toMatch(pattern);
  }
}

describe('lexer: tokenize', () => {
  it('tokenizes punctuation including :: and separate > tokens', () => {
    const tokens = tokenize('{ } < >> ; , = @ :: * . : [ ]');
    const puncts = tokens.filter((t) => t.kind === 'punct').map((t) => t.value);
    expect(puncts).toEqual(['{', '}', '<', '>', '>', ';', ',', '=', '@', '::', '*', '.', ':', '[', ']']);
    expect(tokens[tokens.length - 1]).toEqual({ kind: 'eof', line: 1, col: 30 });
  });

  it('tracks 1-based line and column across LF and CRLF', () => {
    const tokens = tokenize('module a\r\n  struct B\n    String x;');
    expect(tokens.slice(0, 7)).toEqual([
      { kind: 'ident', value: 'module', line: 1, col: 1 },
      { kind: 'ident', value: 'a', line: 1, col: 8 },
      { kind: 'ident', value: 'struct', line: 2, col: 3 },
      { kind: 'ident', value: 'B', line: 2, col: 10 },
      { kind: 'ident', value: 'String', line: 3, col: 5 },
      { kind: 'ident', value: 'x', line: 3, col: 12 },
      { kind: 'punct', value: ';', line: 3, col: 13 },
    ]);
  });

  it('skips // comments and emits /// docstrings with one leading space stripped', () => {
    const src = [
      '// plain comment',
      '/// one space',
      '///no space',
      '///  two spaces',
      '///\ttab kept',
      '///',
      '// comment at eof without newline',
    ].join('\n');
    const docs = tokenize(src)
      .filter((t) => t.kind === 'doc')
      .map((t) => ({ value: t.value, line: t.line, col: t.col }));
    expect(docs).toEqual([
      { value: 'one space', line: 2, col: 1 },
      { value: 'no space', line: 3, col: 1 },
      { value: ' two spaces', line: 4, col: 1 },
      { value: '\ttab kept', line: 5, col: 1 },
      { value: '', line: 6, col: 1 },
    ]);
  });

  it('parses JSON string escape sequences and unicode escapes', () => {
    const tokens = tokenize(
      '"\\"\\\\\\/\\b\\f\\n\\r\\t\\u0041\\uD83D\\uDE00"',
    );
    expect(tokens[0]).toEqual({
      kind: 'string',
      value: '"\\/\b\f\n\r\tA😀',
      line: 1,
      col: 1,
    });
  });

  it('tokenizes numbers, booleans, null, and identifiers', () => {
    const tokens = tokenize('0 -0 42 -42 3.14 -0.5 1e5 1.5e+2 1.5E-3 true false null a_1');
    expect(tokens.slice(0, -1)).toEqual([
      { kind: 'number', value: 0, raw: '0', line: 1, col: 1 },
      { kind: 'number', value: 0, raw: '-0', line: 1, col: 3 },
      { kind: 'number', value: 42, raw: '42', line: 1, col: 6 },
      { kind: 'number', value: -42, raw: '-42', line: 1, col: 9 },
      { kind: 'number', value: 3.14, raw: '3.14', line: 1, col: 13 },
      { kind: 'number', value: -0.5, raw: '-0.5', line: 1, col: 18 },
      { kind: 'number', value: 1e5, raw: '1e5', line: 1, col: 23 },
      { kind: 'number', value: 150, raw: '1.5e+2', line: 1, col: 27 },
      { kind: 'number', value: 0.0015, raw: '1.5E-3', line: 1, col: 34 },
      { kind: 'bool', value: true, raw: 'true', line: 1, col: 41 },
      { kind: 'bool', value: false, raw: 'false', line: 1, col: 46 },
      { kind: 'null', raw: 'null', line: 1, col: 52 },
      { kind: 'ident', value: 'a_1', line: 1, col: 57 },
    ]);
  });

  it('formats compile errors consistently', () => {
    expect(formatCompileError({ line: 4, col: 9 }, 'bad token')).toBe('4:9: bad token');
  });

  it('reports exact line:col for lexical errors', () => {
    expectCompileError(() => tokenize('module a\n  $'), 2, 3, /unexpected character "\$"/);
    expectCompileError(() => tokenize('  _bad'), 1, 3, /unexpected character "_"/);
    expectCompileError(() => tokenize('  "unterminated'), 1, 3, /unterminated string/);
    expectCompileError(() => tokenize('"line1\nline2"'), 1, 7, /unterminated string/);
    expectCompileError(() => tokenize('"a\tb"'), 1, 3, /unescaped control character/);
    expectCompileError(() => tokenize('"bad\\q"'), 1, 5, /invalid escape sequence/);
    expectCompileError(() => tokenize('"bad\\u12g4"'), 1, 5, /invalid \\u escape/);
    expectCompileError(() => tokenize('"short\\u12"'), 1, 7, /invalid \\u escape/);
    expectCompileError(() => tokenize('  -'), 1, 3, /expected digit after '-'/);
    expectCompileError(() => tokenize('  -x'), 1, 3, /expected digit after '-'/);
    expectCompileError(() => tokenize('01'), 1, 2, /leading zero/);
    expectCompileError(() => tokenize('1.'), 1, 3, /expected digit after '\.'/);
    expectCompileError(() => tokenize('1e'), 1, 3, /expected digit in number exponent/);
    expectCompileError(() => tokenize('1e+'), 1, 4, /expected digit in number exponent/);
    expectCompileError(() => tokenize('1e9999'), 1, 1, /out of range/);
  });
});

describe('json: parseJsonText', () => {
  it('parses all JSON literal forms including nested structures', () => {
    expect(parseJsonText('null')).toBe(null);
    expect(parseJsonText('true')).toBe(true);
    expect(parseJsonText('false')).toBe(false);
    expect(parseJsonText('-12.5e1')).toBe(-125);
    expect(parseJsonText('"hello\\nworld"')).toBe('hello\nworld');
    expect(parseJsonText('[]')).toEqual([]);
    expect(parseJsonText('{}')).toEqual({});
    expect(
      parseJsonText('{"a": [1, true, null, {"b": "x"}], "c": -0}'),
    ).toEqual({ a: [1, true, null, { b: 'x' }], c: 0 });
  });

  it('stores __proto__ as an own enumerable data property', () => {
    const val = parseJsonText('{"__proto__": 42}') as Record<string, unknown>;
    expect(Object.keys(val)).toEqual(['__proto__']);
    expect(Object.getOwnPropertyDescriptor(val, '__proto__')?.value).toBe(42);
  });

  it('reports exact line:col on malformed JSON literals', () => {
    expectCompileError(() => parseJsonText(''), 1, 1, /expected JSON value/);
    expectCompileError(() => parseJsonText('[1,]'), 1, 4, /trailing comma/);
    expectCompileError(() => parseJsonText('{"a": 1,}'), 1, 9, /trailing comma/);
    expectCompileError(() => parseJsonText('{"a" 1}'), 1, 6, /expected ':'/);
    expectCompileError(() => parseJsonText('{a: 1}'), 1, 2, /expected string key/);
    expectCompileError(() => parseJsonText('[1 2]'), 1, 4, /expected ',' or '\]'/);
    expectCompileError(() => parseJsonText('{"a": 1 "b": 2}'), 1, 9, /expected ',' or '\}'/);
    expectCompileError(() => parseJsonText('[1, 2'), 1, 6, /expected ',' or '\]'/);
    expectCompileError(() => parseJsonText('{"a": 1'), 1, 8, /expected ',' or '\}'/);
    expectCompileError(() => parseJsonText('1 2'), 1, 3, /unexpected number 2/);
  });
});

describe('parser: real repository ADL files', () => {
  it('parses web/playground/samples/adl/ui_cust_comp.adl', () => {
    const mods = parseAdl(readRepoFile('web/playground/samples/adl/ui_cust_comp.adl'));
    expect(mods).toHaveLength(1);
    const mod = mods[0];
    expect(mod.name).toBe('ui_cust_comp');
    expect(mod.imports).toEqual([
      { kind: 'scoped', moduleName: 'common.ui', name: 'CustomRenderer', line: 6, col: 1 },
    ]);
    expect(mod.decls).toHaveLength(1);
    const geoloc = mod.decls[0];
    expect(geoloc.name).toBe('Geoloc');
    expect(geoloc.annotations).toEqual([
      {
        kind: 'doc',
        name: null,
        value: 'Two numbers. The generic form is two boxes, which is what a real\ncomponent beats.\n',
        line: 8,
        col: 1,
      },
      {
        kind: 'ann',
        name: { parts: ['CustomRenderer'], text: 'CustomRenderer', line: 10, col: 2 },
        value: 'geoloc',
        line: 10,
        col: 1,
      },
    ]);
    expect(geoloc.body.kind).toBe('struct');
    if (geoloc.body.kind === 'struct') {
      expect(geoloc.body.fields.map((f) => [f.typeExpr.name.text, f.name])).toEqual([
        ['Double', 'lat'],
        ['Double', 'long'],
      ]);
    }
  });

  it('parses web/playground/samples/adl/ui_date.adl', () => {
    const mods = parseAdl(readRepoFile('web/playground/samples/adl/ui_date.adl'));
    expect(mods).toHaveLength(1);
    expect(mods[0].name).toBe('ui_date');
    expect(mods[0].decls.map((d) => d.name)).toEqual(['Date']);
  });

  it('parses web/playground/samples/adl/demo.adl', () => {
    const mods = parseAdl(readRepoFile('web/playground/samples/adl/demo.adl'));
    expect(mods).toHaveLength(1);
    const demo = mods[0];
    expect(demo.name).toBe('demo');
    expect(demo.imports).toEqual([
      { kind: 'scoped', moduleName: 'common.ui', name: 'FormLabel', line: 6, col: 1 },
      { kind: 'scoped', moduleName: 'sys.types', name: 'Maybe', line: 7, col: 1 },
    ]);
    expect(demo.decls.map((d) => `${d.body.kind}:${d.name}`)).toEqual([
      'struct:Address',
      'struct:Line',
      'union:Dispatch',
      'struct:Order',
    ]);
    const addr = demo.decls[0].body;
    expect(addr.kind).toBe('struct');
    if (addr.kind === 'struct') {
      expect(addr.fields[0].annotations[0]).toMatchObject({
        kind: 'ann',
        value: 'Street and number',
      });
      expect(addr.fields[2].default).toEqual({ value: '3000', line: 14, col: 21 });
    }
    const order = demo.decls[3].body;
    expect(order.kind).toBe('struct');
    if (order.kind === 'struct') {
      expect(order.fields[1].typeExpr.name.text).toBe('Vector');
      expect(order.fields[1].typeExpr.parameters[0].name.text).toBe('Line');
      expect(order.fields[3].typeExpr.name.text).toBe('Maybe');
      expect(order.fields[3].typeExpr.parameters[0].name.text).toBe('String');
    }
  });

  it('parses web/playground/samples/adl/common/ui.adl', () => {
    const mods = parseAdl(readRepoFile('web/playground/samples/adl/common/ui.adl'));
    expect(mods).toHaveLength(1);
    expect(mods[0].name).toBe('common.ui');
    expect(mods[0].decls.map((d) => `${d.body.kind}:${d.name}`)).toEqual([
      'type:CustomRenderer',
      'type:FormLabel',
    ]);
  });

  it('parses adl/uireg.adl matching adlc prefix docstring attachment', () => {
    const mods = parseAdl(readRepoFile('adl/uireg.adl'));
    expect(mods).toHaveLength(1);
    const uireg = mods[0];
    expect(uireg.name).toBe('uireg');
    expect(uireg.decls.map((d) => d.name)).toEqual([
      'TypeName',
      'FileRef',
      'Manifest',
      'Selector',
      'Binding',
      'Ask',
      'Hit',
      'Answer',
    ]);

    // `adlc` parses `///` strictly as a leading annotation on the following field.
    const fileRef = uireg.decls[1].body;
    expect(fileRef.kind).toBe('struct');
    if (fileRef.kind === 'struct') {
      expect(fileRef.fields[0].name).toBe('path');
      expect(fileRef.fields[0].annotations).toEqual([]);
      expect(fileRef.fields[1].name).toBe('sha256');
      expect(fileRef.fields[1].annotations[0]?.value).toBe('as "component.js", under the version\n');
      expect(fileRef.fields[2].name).toBe('size');
      expect(fileRef.fields[2].annotations[0]?.value).toBe('lower-case hex of the bytes\n');
    }
  });
});

describe('parser: all ADL grammar constructs', () => {
  it('parses struct, union, type, and newtype with type params, defaults, and nested generics', () => {
    const src = `
      /// Module docstring.
      @sys.annotations.CustomSerialization true
      module app.core {
        import sys.types.*;
        import common.ui.FormLabel;

        struct Empty {};
        union EmptyUnion {};

        /// Pair struct.
        struct Pair<A, B> {
          A first;
          B second;
        };

        union Choice<T> {
          Void none;
          StringMap<Vector<Maybe<Pair<String, T>>>> nested;
          Int32 count = 0;
        };

        type Alias<X> = sys.types.Either<X, String>;
        newtype Id = String;
        newtype Rate<T> = Double = 1.5;
      };
    `;
    const mods = parseAdl(src);
    expect(mods).toHaveLength(1);
    const mod = mods[0];
    expect(mod.name).toBe('app.core');
    expect(mod.annotations).toHaveLength(2);
    expect(mod.annotations[0]).toMatchObject({ kind: 'doc', value: 'Module docstring.\n' });
    expect(mod.annotations[1]).toMatchObject({
      kind: 'ann',
      name: { text: 'sys.annotations.CustomSerialization' },
      value: true,
    });
    expect(mod.imports).toEqual([
      { kind: 'module', moduleName: 'sys.types', line: 5, col: 9 },
      { kind: 'scoped', moduleName: 'common.ui', name: 'FormLabel', line: 6, col: 9 },
    ]);

    const choice = mod.decls[3];
    expect(choice.body.kind).toBe('union');
    if (choice.body.kind === 'union') {
      expect(choice.body.typeParams.map((p) => p.name)).toEqual(['T']);
      const nested = choice.body.fields[1].typeExpr;
      expect(nested.name.text).toBe('StringMap');
      expect(nested.parameters[0].name.text).toBe('Vector');
      expect(nested.parameters[0].parameters[0].name.text).toBe('Maybe');
      expect(nested.parameters[0].parameters[0].parameters[0].name.text).toBe('Pair');
      expect(
        nested.parameters[0].parameters[0].parameters[0].parameters.map((p) => p.name.text),
      ).toEqual(['String', 'T']);
      expect(choice.body.fields[2].default?.value).toBe(0);
    }

    const alias = mod.decls[4];
    expect(alias.body.kind).toBe('type');
    if (alias.body.kind === 'type') {
      expect(alias.body.typeParams.map((p) => p.name)).toEqual(['X']);
      expect(alias.body.typeExpr.name.parts).toEqual(['sys', 'types', 'Either']);
    }

    const id = mod.decls[5];
    expect(id.body.kind).toBe('newtype');
    if (id.body.kind === 'newtype') {
      expect(id.body.default).toBeNull();
    }

    const rate = mod.decls[6];
    expect(rate.body.kind).toBe('newtype');
    if (rate.body.kind === 'newtype') {
      expect(rate.body.typeParams.map((p) => p.name)).toEqual(['T']);
      expect(rate.body.default?.value).toBe(1.5);
    }
  });

  it('parses bare annotations, JSON annotations, and interleaved docstrings', () => {
    const src = `
      module anns {
        @Bare
        @WithObj {"a": [1, 2], "b": false}
        /// First line.
        ///
        // skipped comment inside docstring block
        /// After blank.
        @Qualified.Ann null
        struct S {
          @Flag
          @sys.annotations.SerializedName "wire_name"
          String field;
        };
      };
    `;
    const [mod] = parseAdl(src);
    const s = mod.decls[0];
    expect(s.annotations.map((a) => [a.kind, a.name?.text ?? null, a.value])).toEqual([
      ['ann', 'Bare', null],
      ['ann', 'WithObj', { a: [1, 2], b: false }],
      ['doc', null, 'First line.\n\nAfter blank.\n'],
      ['ann', 'Qualified.Ann', null],
    ]);
    if (s.body.kind === 'struct') {
      expect(s.body.fields[0].annotations.map((a) => [a.name?.text, a.value])).toEqual([
        ['Flag', null],
        ['sys.annotations.SerializedName', 'wire_name'],
      ]);
    }
  });

  it('parses external annotation statements in both adlc and @-prefixed forms', () => {
    const src = `
      module ext {
        struct S {
          String x;
        };
        annotation ModAnn "m";
        annotation sys.annotations.Doc "module doc";
        annotation S DeclAnn {"k": 1};
        annotation S::x sys.annotations.SerializedName "wire_x";
        annotation @BareMod;
        annotation @ValMod 42;
        annotation S @BareDecl;
        annotation S @ValDecl true;
        annotation S::x @BareField;
        annotation S::x @ValField [1, 2];
      };
    `;
    const [mod] = parseAdl(src);
    expect(mod.extAnnotations).toHaveLength(10);
    expect(
      mod.extAnnotations.map((a) => ({
        target: a.target.kind === 'module'
          ? 'module'
          : a.target.kind === 'decl'
            ? `decl:${a.target.declName}`
            : `field:${a.target.declName}::${a.target.fieldName}`,
        name: a.name.text,
        value: a.value,
      })),
    ).toEqual([
      { target: 'module', name: 'ModAnn', value: 'm' },
      { target: 'module', name: 'sys.annotations.Doc', value: 'module doc' },
      { target: 'decl:S', name: 'DeclAnn', value: { k: 1 } },
      { target: 'field:S::x', name: 'sys.annotations.SerializedName', value: 'wire_x' },
      { target: 'module', name: 'BareMod', value: null },
      { target: 'module', name: 'ValMod', value: 42 },
      { target: 'decl:S', name: 'BareDecl', value: null },
      { target: 'decl:S', name: 'ValDecl', value: true },
      { target: 'field:S::x', name: 'BareField', value: null },
      { target: 'field:S::x', name: 'ValField', value: [1, 2] },
    ]);
    const fieldTarget = mod.extAnnotations[3].target;
    expect(fieldTarget.kind).toBe('field');
    if (fieldTarget.kind === 'field') {
      expect(fieldTarget.fieldPos).toEqual({ line: 9, col: 23 });
    }
  });

  it('parses multiple modules in one source text and contextual field names', () => {
    const src = `
      module first {
        type Tag = String;
      };
      module second {
        import first.Tag;
        struct Item {
          Tag annotation;
          String true;
          String false;
          String null;
        };
      };
    `;
    const mods = parseAdl(src);
    expect(mods.map((m) => m.name)).toEqual(['first', 'second']);
    const item = mods[1].decls[0].body;
    expect(item.kind).toBe('struct');
    if (item.kind === 'struct') {
      expect(item.fields.map((f) => f.name)).toEqual(['annotation', 'true', 'false', 'null']);
    }
  });
});

describe('parser: malformed inputs with exact line:col', () => {
  it('rejects empty or comment-only source', () => {
    expectCompileError(() => parseAdl(''), 1, 1, /expected 'module'/);
    expectCompileError(() => parseAdl('// nothing here\n'), 2, 1, /expected 'module'/);
  });

  it('rejects missing semicolons and unclosed blocks', () => {
    expectCompileError(() => parseAdl('module a {}'), 1, 12, /expected ';'/);
    expectCompileError(() => parseAdl('module a {\n  struct S {}\n};'), 3, 1, /expected ';'/);
    expectCompileError(() => parseAdl('module a {\n  struct S {\n    String x\n  };\n};'), 4, 3, /expected ';'/);
    expectCompileError(() => parseAdl('module a {\n  type T = String\n};'), 3, 1, /expected ';'/);
    expectCompileError(() => parseAdl('module a {\n  newtype N = String = "x"\n};'), 3, 1, /expected ';'/);
    expectCompileError(() => parseAdl('module a {\n  struct S { String x; };'), 2, 26, /expected '\}'/);
    expectCompileError(() => parseAdl('module a {\n  struct S { String x;'), 2, 23, /expected '\}'/);
  });

  it('rejects reserved words in identifier positions', () => {
    expectCompileError(() => parseAdl('module struct {};'), 1, 8, /reserved word 'struct'/);
    expectCompileError(() => parseAdl('module a { struct union {}; };'), 1, 19, /reserved word 'union'/);
    expectCompileError(() => parseAdl('module a { struct S { String type; }; };'), 1, 30, /reserved word 'type'/);
    expectCompileError(() => parseAdl('module a { struct S { String module; }; };'), 1, 30, /reserved word 'module'/);
    expectCompileError(() => parseAdl('module a { struct S<import> {}; };'), 1, 21, /reserved word 'import'/);
  });

  it('rejects malformed imports', () => {
    expectCompileError(() => parseAdl('module a { import foo; };'), 1, 22, /expected '\.' in import path/);
    expectCompileError(() => parseAdl('module a { import a.*.T; };'), 1, 22, /expected ';'/);
    expectCompileError(
      () => parseAdl('module a {\n  struct S {};\n  import b.T;\n};'),
      3,
      3,
      /'import' statements must appear before declarations/,
    );
    expectCompileError(
      () => parseAdl('module a {\n  /// doc\n  import b.T;\n};'),
      3,
      3,
      /'import' statements cannot be annotated/,
    );
  });

  it('rejects empty or trailing-comma generic lists', () => {
    expectCompileError(() => parseAdl('module a { struct S<> {}; };'), 1, 21, /expected type parameter name/);
    expectCompileError(() => parseAdl('module a { struct S<T,> {}; };'), 1, 23, /expected type parameter name/);
    expectCompileError(() => parseAdl('module a { struct S { Vector<> x; }; };'), 1, 30, /expected identifier/);
    expectCompileError(() => parseAdl('module a { struct S { Vector<String,> x; }; };'), 1, 37, /expected identifier/);
  });

  it('rejects dangling docstrings and annotations', () => {
    expectCompileError(() => parseAdl('/// orphan\n'), 2, 1, /expected 'module' after annotation/);
    expectCompileError(() => parseAdl('module a {\n  /// orphan\n};'), 3, 1, /expected declaration after annotation/);
    expectCompileError(
      () => parseAdl('module a {\n  struct S {\n    String x; /// trailing on last field\n  };\n};'),
      4,
      3,
      /expected field after annotation/,
    );
  });

  it('rejects malformed external annotations', () => {
    expectCompileError(() => parseAdl('module a { annotation S Ann; };'), 1, 28, /expected JSON value/);
    expectCompileError(() => parseAdl('module a { annotation a.S::x Ann "v"; };'), 1, 23, /expected declaration name before '::'/);
    expectCompileError(() => parseAdl('module a { annotation a.S @Ann "v"; };'), 1, 23, /expected declaration name before '@'/);
    expectCompileError(() => parseAdl('module a { annotation a.S Ann "v"; };'), 1, 23, /expected declaration name/);
    expectCompileError(() => parseAdl('module a { annotation S; };'), 1, 24, /expected annotation name or JSON value/);
  });
});
