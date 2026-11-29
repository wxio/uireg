// Unit tests for ADL StreamLanguage tokenization, Helix-style
// HighlightStyle mapping, and compile-error diagnostic conversion.

import { describe, expect, it, vi } from 'vitest';
import { EditorState, Text } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';
import { highlightTree } from '@lezer/highlight';

import {
  ADL_DEFINITION_KEYWORDS,
  ADL_MODULE_KEYWORDS,
  ADL_PRIMITIVES,
  adlExtensions,
  adlHighlightStyle,
  adlLanguage,
  diagnosticsFromCompileError,
  parseCompileError,
} from '../src/adlLang';

interface TokenSpan {
  text: string;
  name: string;
}

function tokenizeAdl(source: string): TokenSpan[] {
  const tree = adlLanguage.parser.parse(source);
  const out: TokenSpan[] = [];
  const cursor = tree.cursor();
  while (cursor.next()) {
    if (cursor.name === 'Document') continue;
    out.push({
      text: source.slice(cursor.from, cursor.to),
      name: cursor.name,
    });
  }
  return out;
}

describe('adlLanguage StreamLanguage tokenizer', () => {
  it('tokenizes every module and definition keyword without unknown-tag warnings', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const sample = [
        '/// Module doc comment',
        '// Regular comment',
        '@CustomRenderer "card"',
        '@sys.annotations.Doc "extra"',
        'module demo.orders {',
        '  import sys.types.*;',
        '  import common.ui.CustomRenderer;',
        '  struct Order {',
        '    String id = "ord-\\"1\\"";',
        '    Int32 count = -42;',
        '    Double rate = 3.14e-2;',
        '    Bool active = true;',
        '    Nullable<String> note = null;',
        '    Vector<Nullable<StringMap<LineItem>>> grid = [];',
        '  };',
        '  union Status {',
        '    Void pending;',
        '    String failed;',
        '  };',
        '  type Alias = Order;',
        '  newtype Label = String = "ok";',
        '  annotation Order::id Doc "identifier";',
        '};',
      ].join('\n');

      const tokens = tokenizeAdl(sample);
      expect(warn).not.toHaveBeenCalled();

      const byText = (text: string) => tokens.filter((t) => t.text === text).map((t) => t.name);

      for (const kw of ADL_MODULE_KEYWORDS) {
        expect(byText(kw)).toContain('moduleKeyword');
      }
      for (const kw of ADL_DEFINITION_KEYWORDS) {
        expect(byText(kw)).toContain('definitionKeyword');
      }

      expect(tokens.find((t) => t.text.startsWith('///'))?.name).toBe('docComment');
      expect(tokens.find((t) => t.text.startsWith('// Regular'))?.name).toBe('lineComment');
      expect(byText('@CustomRenderer')).toEqual(['attributeName']);
      expect(byText('@sys.annotations.Doc')).toEqual(['attributeName']);
      expect(byText('"ord-\\"1\\""')).toEqual(['string']);
      expect(byText('-42')).toEqual(['number']);
      expect(byText('3.14e-2')).toEqual(['number']);
      expect(byText('true')).toEqual(['bool']);
      expect(byText('null')).toEqual(['null']);
      expect(byText('Order')).toEqual(['typeName', 'typeName', 'typeName']);
      expect(byText('LineItem')).toEqual(['typeName']);
      expect(byText('::')).toEqual(['operator']);
      expect(byText('=')).toContain('operator');
      expect(byText('*')).toContain('operator');
      expect(byText('id')).toEqual(['propertyName', 'propertyName']);
    } finally {
      warn.mockRestore();
    }
  });

  it('tokenizes all 19 ADL primitives as standard built-in types', () => {
    expect(ADL_PRIMITIVES.size).toBe(19);
    const lines = [...ADL_PRIMITIVES].map((prim, idx) => `  ${prim} f${idx};`);
    const source = `module prims {\nstruct All {\n${lines.join('\n')}\n};\n};`;
    const tokens = tokenizeAdl(source);

    for (const prim of ADL_PRIMITIVES) {
      const hit = tokens.find((t) => t.text === prim);
      expect(hit, `primitive ${prim}`).toBeDefined();
      expect(hit?.name, `primitive ${prim}`).toBe('typeName.standard');
    }
  });

  it('handles false, negative/exponent numbers, nested generics, and :: field names', () => {
    const source = [
      'module m {',
      '  struct custom_lower {',
      '    Bool flag = false;',
      '    Double n = -1.5E+3;',
      '    Vector<Nullable<StringMap<Item>>> items;',
      '  };',
      '  annotation custom_lower::UpperField Doc "x";',
      '};',
    ].join('\n');

    const tokens = tokenizeAdl(source);
    expect(tokens.find((t) => t.text === 'custom_lower')?.name).toBe('typeName');
    expect(tokens.find((t) => t.text === 'false')?.name).toBe('bool');
    expect(tokens.find((t) => t.text === '-1.5E+3')?.name).toBe('number');
    expect(tokens.find((t) => t.text === 'Vector')?.name).toBe('typeName.standard');
    expect(tokens.find((t) => t.text === 'Nullable')?.name).toBe('typeName.standard');
    expect(tokens.find((t) => t.text === 'StringMap')?.name).toBe('typeName.standard');
    expect(tokens.find((t) => t.text === 'Item')?.name).toBe('typeName');
    expect(tokens.find((t) => t.text === 'UpperField')?.name).toBe('propertyName');
    expect(tokens.filter((t) => t.text === '<' || t.text === '>').every((t) => t.name === 'angleBracket')).toBe(true);
  });

  it('assigns distinct highlight classes to primitives, user types, keywords, and comments', () => {
    const source = '/// doc\nmodule m { struct User { String name = "hi"; }; };';
    const tree = adlLanguage.parser.parse(source);
    const classes = new Map<string, string>();
    highlightTree(tree, adlHighlightStyle, (from, to, cls) => {
      classes.set(source.slice(from, to), cls);
    });

    expect(classes.get('/// doc')).toBeTruthy();
    expect(classes.get('module')).toBeTruthy();
    expect(classes.get('struct')).toBeTruthy();
    expect(classes.get('User')).toBeTruthy();
    expect(classes.get('String')).toBeTruthy();
    expect(classes.get('"hi"')).toBeTruthy();
    expect(classes.get('String')).not.toBe(classes.get('User'));
    expect(classes.get('module')).not.toBe(classes.get('String'));
  });

  it('renders highlight classes inside a mounted CodeMirror EditorView', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const state = EditorState.create({
      doc: 'module demo {\n  struct Item {\n    String name = "ok";\n  };\n};',
      extensions: adlExtensions(),
    });
    const view = new EditorView({ state, parent: host });
    try {
      expect(syntaxTree(view.state).length).toBe(view.state.doc.length);
      const styledSpans = host.querySelectorAll('.cm-line span[class]');
      expect(styledSpans.length).toBeGreaterThan(4);
      const content = host.querySelector('.cm-content');
      expect(content?.getAttribute('data-language')).toBe('adl');
    } finally {
      view.destroy();
      host.remove();
    }
  });
});

describe('parseCompileError and diagnosticsFromCompileError', () => {
  const doc = Text.of([
    'module demo {',
    '  struct Order {',
    '    BadType total;',
    '  };',
    '};',
  ]);

  it('parses 1-based line:col: message errors', () => {
    expect(parseCompileError("3:5: unresolved type 'BadType'")).toEqual({
      line: 3,
      col: 5,
      message: "unresolved type 'BadType'",
    });
    expect(parseCompileError("1:2: unexpected ':' in value")).toEqual({
      line: 1,
      col: 2,
      message: "unexpected ':' in value",
    });
    expect(parseCompileError('no location here')).toBeNull();
  });

  it('returns an empty list when error is null or blank', () => {
    expect(diagnosticsFromCompileError(doc, null)).toEqual([]);
    expect(diagnosticsFromCompileError(doc, '   ')).toEqual([]);
  });

  it('maps 1-based line and column onto document offsets', () => {
    const diags = diagnosticsFromCompileError(doc, "3:5: unresolved type 'BadType'");
    expect(diags).toHaveLength(1);
    const line3 = doc.line(3);
    expect(diags[0].from).toBe(line3.from + 4);
    expect(diags[0].to).toBe(line3.from + 4 + 'BadType'.length);
    expect(diags[0].severity).toBe('error');
    expect(diags[0].message).toBe("unresolved type 'BadType'");
  });

  it('clamps out-of-range coordinates to document bounds', () => {
    const diags = diagnosticsFromCompileError(doc, '99:99: past end');
    expect(diags).toHaveLength(1);
    expect(diags[0].from).toBeLessThanOrEqual(doc.length);
    expect(diags[0].to).toBeLessThanOrEqual(doc.length);
    expect(diags[0].from).toBe(doc.length);
  });

  it('anchors placeless errors at offset 0', () => {
    const diags = diagnosticsFromCompileError(doc, 'the source declares no type');
    expect(diags).toHaveLength(1);
    expect(diags[0].from).toBe(0);
    expect(diags[0].to).toBe(1);
    expect(diags[0].message).toBe('the source declares no type');

    const empty = Text.of(['']);
    const emptyDiags = diagnosticsFromCompileError(empty, 'empty source');
    expect(emptyDiags[0].from).toBe(0);
    expect(emptyDiags[0].to).toBe(0);
  });
});
