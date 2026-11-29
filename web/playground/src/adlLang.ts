// ADL language mode, Helix-style syntax highlighting, and compile-error
// diagnostic mapping for CodeMirror 6.
//
// Zero external dependencies beyond the locked CodeMirror 6 packages.
// Maps ADL lexical constructs to @lezer/highlight tags aligned with
// Helix capture categories, styled through light/dark CSS custom
// properties.

import {
  HighlightStyle,
  StreamLanguage,
  syntaxHighlighting,
  type StreamParser,
} from '@codemirror/language';
import type { Diagnostic } from '@codemirror/lint';
import type { Extension, Text } from '@codemirror/state';
import { tags } from '@lezer/highlight';

/** Module and import keywords in ADL. */
export const ADL_MODULE_KEYWORDS: ReadonlySet<string> = new Set([
  'module',
  'import',
]);

/** Type and annotation definition keywords in ADL. */
export const ADL_DEFINITION_KEYWORDS: ReadonlySet<string> = new Set([
  'struct',
  'union',
  'type',
  'newtype',
  'annotation',
]);

/** All 19 built-in ADL primitive type names. */
export const ADL_PRIMITIVES: ReadonlySet<string> = new Set([
  'Void',
  'Bool',
  'Int8',
  'Int16',
  'Int32',
  'Int64',
  'Word8',
  'Word16',
  'Word32',
  'Word64',
  'Float',
  'Double',
  'Json',
  'Bytes',
  'String',
  'Vector',
  'StringMap',
  'Nullable',
  'TypeToken',
]);

interface AdlStreamState {
  expectTypeName: boolean;
  afterDoubleColon: boolean;
}

const TYPE_DECL_KEYWORDS: ReadonlySet<string> = new Set([
  'struct',
  'union',
  'type',
  'newtype',
]);

const adlStreamParser: StreamParser<AdlStreamState> = {
  name: 'adl',

  startState(): AdlStreamState {
    return {
      expectTypeName: false,
      afterDoubleColon: false,
    };
  },

  copyState(state: AdlStreamState): AdlStreamState {
    return {
      expectTypeName: state.expectTypeName,
      afterDoubleColon: state.afterDoubleColon,
    };
  },

  token(stream, state): string | null {
    if (stream.eatSpace()) {
      return null;
    }

    // Docstrings (`///`) must be matched before line comments (`//`).
    if (stream.match('///')) {
      stream.skipToEnd();
      return 'docComment';
    }
    if (stream.match('//')) {
      stream.skipToEnd();
      return 'lineComment';
    }

    // JSON string literals with backslash escape handling.
    if (stream.peek() === '"') {
      state.expectTypeName = false;
      state.afterDoubleColon = false;
      stream.next();
      while (!stream.eol()) {
        const ch = stream.next();
        if (ch === '\\') {
          if (!stream.eol()) {
            stream.next();
          }
          continue;
        }
        if (ch === '"') {
          break;
        }
      }
      return 'string';
    }

    // Annotations (`@Name` or `@a.b.Name`).
    if (stream.peek() === '@') {
      state.expectTypeName = false;
      state.afterDoubleColon = false;
      stream.match(/^@(?:[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)*)?/);
      return 'attributeName';
    }

    // JSON numbers: optional sign, digits, optional fraction, optional exponent.
    if (stream.match(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/)) {
      state.expectTypeName = false;
      state.afterDoubleColon = false;
      return 'number';
    }

    // Double colon operator (`::`) introduces a field name in external annotations.
    if (stream.match('::')) {
      state.expectTypeName = false;
      state.afterDoubleColon = true;
      return 'operator';
    }

    // Identifiers, keywords, primitives, booleans, null, types, and field names.
    if (stream.match(/^[A-Za-z][A-Za-z0-9_]*/)) {
      const word = stream.current();

      if (state.afterDoubleColon) {
        state.afterDoubleColon = false;
        state.expectTypeName = false;
        return 'propertyName';
      }

      if (state.expectTypeName) {
        state.expectTypeName = false;
        return 'typeName';
      }

      if (ADL_MODULE_KEYWORDS.has(word)) {
        return 'moduleKeyword';
      }
      if (ADL_DEFINITION_KEYWORDS.has(word)) {
        if (TYPE_DECL_KEYWORDS.has(word)) {
          state.expectTypeName = true;
        }
        return 'definitionKeyword';
      }
      if (word === 'true' || word === 'false') {
        return 'bool';
      }
      if (word === 'null') {
        return 'null';
      }
      if (ADL_PRIMITIVES.has(word)) {
        return 'typeName.standard';
      }
      if (word[0] >= 'A' && word[0] <= 'Z') {
        return 'typeName';
      }
      return 'propertyName';
    }

    // Operators, brackets, and punctuation.
    const ch = stream.next();
    state.expectTypeName = false;
    state.afterDoubleColon = false;

    if (ch === '=' || ch === '*') {
      return 'operator';
    }
    if (ch === '{' || ch === '}') {
      return 'brace';
    }
    if (ch === '[' || ch === ']') {
      return 'squareBracket';
    }
    if (ch === '<' || ch === '>') {
      return 'angleBracket';
    }
    if (ch === ';' || ch === ',' || ch === '.' || ch === ':') {
      return 'punctuation';
    }
    return null;
  },

  languageData: {
    commentTokens: { line: '//' },
  },
};

/** CodeMirror 6 StreamLanguage extension for ADL. */
export const adlLanguage = StreamLanguage.define(adlStreamParser);

/**
 * Helix-inspired ADL highlight style driven by CSS custom properties
 * (`--adl-*`) with crisp light-mode fallbacks.
 */
export const adlHighlightStyle = HighlightStyle.define([
  {
    tag: tags.keyword,
    color: 'var(--adl-keyword, #7c3aed)',
    fontWeight: '600',
  },
  {
    tag: tags.moduleKeyword,
    color: 'var(--adl-keyword-import, #7c3aed)',
    fontWeight: '600',
  },
  {
    tag: tags.definitionKeyword,
    color: 'var(--adl-keyword-type, #8839ef)',
    fontWeight: '600',
  },
  {
    tag: tags.typeName,
    color: 'var(--adl-type, #1d4ed8)',
  },
  {
    tag: tags.standard(tags.typeName),
    color: 'var(--adl-type-builtin, #0f766e)',
    fontWeight: '500',
  },
  {
    tag: tags.attributeName,
    color: 'var(--adl-attribute, #b45309)',
  },
  {
    tag: [tags.lineComment, tags.comment],
    color: 'var(--adl-comment, #6b7280)',
    fontStyle: 'italic',
  },
  {
    tag: tags.docComment,
    color: 'var(--adl-doc-comment, #4b5563)',
    fontStyle: 'italic',
  },
  {
    tag: tags.string,
    color: 'var(--adl-string, #15803d)',
  },
  {
    tag: tags.number,
    color: 'var(--adl-number, #c2410c)',
  },
  {
    tag: tags.bool,
    color: 'var(--adl-bool, #be185d)',
    fontWeight: '500',
  },
  {
    tag: tags.null,
    color: 'var(--adl-null, #be185d)',
    fontStyle: 'italic',
  },
  {
    tag: tags.propertyName,
    color: 'var(--adl-property, #1e293b)',
  },
  {
    tag: tags.operator,
    color: 'var(--adl-operator, #0369a1)',
  },
  {
    tag: [tags.brace, tags.squareBracket, tags.angleBracket, tags.bracket],
    color: 'var(--adl-bracket, #475569)',
  },
  {
    tag: [tags.punctuation, tags.separator],
    color: 'var(--adl-punctuation, #64748b)',
  },
  {
    tag: tags.invalid,
    color: 'var(--adl-invalid, #dc2626)',
    textDecoration: 'underline wavy',
  },
]);

/** Language and syntax-highlighting extensions for an ADL editor. */
export function adlExtensions(): Extension[] {
  return [adlLanguage, syntaxHighlighting(adlHighlightStyle)];
}

/** Parsed 1-based location and reason from a compiler error string. */
export interface ParsedCompileError {
  readonly line: number;
  readonly col: number;
  readonly message: string;
}

const COMPILE_ERROR_RE = /^(\d+):(\d+):\s*([\s\S]+)$/;

/** Parse `<line>:<col>: <message>` from `compileAdl`, or return null. */
export function parseCompileError(error: string): ParsedCompileError | null {
  const match = COMPILE_ERROR_RE.exec(error.trim());
  if (match === null) {
    return null;
  }
  return {
    line: Number(match[1]),
    col: Number(match[2]),
    message: match[3],
  };
}

/**
 * Turn an ADL compiler error string into CodeMirror lint diagnostics.
 *
 * Maps 1-based `<line>:<col>: <message>` onto clamped document offsets.
 * Anchors a placeless error at the start of the document. Returns an
 * empty list when `error` is null or blank.
 */
export function diagnosticsFromCompileError(doc: Text, error: string | null): Diagnostic[] {
  if (error === null || error.trim() === '') {
    return [];
  }

  const parsed = parseCompileError(error);
  if (parsed === null) {
    const firstLine = doc.line(1);
    return [
      {
        from: 0,
        to: firstLine.to > 0 ? 1 : 0,
        severity: 'error',
        message: error,
      },
    ];
  }

  const lineNo = Math.min(Math.max(parsed.line, 1), doc.lines);
  const line = doc.line(lineNo);
  const from = Math.min(line.from + Math.max(parsed.col - 1, 0), line.to);
  let to = from;

  if (from < line.to) {
    const offsetInLine = from - line.from;
    const rest = line.text.slice(offsetInLine);
    const word = /^[A-Za-z0-9_]+/.exec(rest);
    const span = word !== null ? word[0].length : 1;
    to = Math.min(from + span, line.to);
  }

  return [
    {
      from,
      to,
      severity: 'error',
      message: parsed.message,
    },
  ];
}
