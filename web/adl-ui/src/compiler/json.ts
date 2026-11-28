// ADL JSON literal parser.
//
// ADL field defaults, newtype defaults, and annotation values use
// standard JSON syntax. Parsing directly from the ADL token stream
// preserves exact 1-based line and column diagnostics.

import {
  CompileError,
  TokenStream,
  describeToken,
  tokenize,
  type Token,
} from './lexer';

export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue };

/** Report whether a token can begin an ADL JSON literal. */
export function canStartJson(tok: Token): boolean {
  switch (tok.kind) {
    case 'string':
    case 'number':
    case 'bool':
    case 'null':
      return true;
    case 'punct':
      return tok.value === '[' || tok.value === '{';
    case 'ident':
    case 'doc':
    case 'eof':
      return false;
  }
}

/** Parse one JSON literal from the current position in the token stream. */
export function parseJsonValue(stream: TokenStream): JsonValue {
  const tok = stream.peek();
  switch (tok.kind) {
    case 'string':
      stream.next();
      return tok.value;
    case 'number':
      stream.next();
      return tok.value;
    case 'bool':
      stream.next();
      return tok.value;
    case 'null':
      stream.next();
      return null;
    case 'punct':
      if (tok.value === '[') return parseArray(stream);
      if (tok.value === '{') return parseObject(stream);
      throw new CompileError(
        tok.line,
        tok.col,
        `expected JSON value, got ${describeToken(tok)}`,
      );
    case 'ident':
    case 'doc':
    case 'eof':
      throw new CompileError(
        tok.line,
        tok.col,
        `expected JSON value, got ${describeToken(tok)}`,
      );
  }
}

function parseArray(stream: TokenStream): JsonValue[] {
  stream.expectPunct('[');
  const items: JsonValue[] = [];
  if (stream.eatPunct(']')) return items;

  while (true) {
    if (stream.isPunct(']')) {
      const tok = stream.peek();
      throw new CompileError(tok.line, tok.col, "trailing comma before ']' in JSON array");
    }
    items.push(parseJsonValue(stream));
    if (stream.eatPunct(',')) continue;
    if (stream.eatPunct(']')) return items;
    const tok = stream.peek();
    throw new CompileError(tok.line, tok.col, `expected ',' or ']', got ${describeToken(tok)}`);
  }
}

function parseObject(stream: TokenStream): { [key: string]: JsonValue } {
  stream.expectPunct('{');
  const obj: { [key: string]: JsonValue } = {};
  if (stream.eatPunct('}')) return obj;

  while (true) {
    const keyTok = stream.peek();
    if (keyTok.kind === 'punct' && keyTok.value === '}') {
      throw new CompileError(keyTok.line, keyTok.col, "trailing comma before '}' in JSON object");
    }
    if (keyTok.kind !== 'string') {
      throw new CompileError(
        keyTok.line,
        keyTok.col,
        `expected string key in JSON object, got ${describeToken(keyTok)}`,
      );
    }
    stream.next();
    stream.expectPunct(':');
    const val = parseJsonValue(stream);
    if (keyTok.value === '__proto__') {
      Object.defineProperty(obj, '__proto__', {
        value: val,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    } else {
      obj[keyTok.value] = val;
    }
    if (stream.eatPunct(',')) continue;
    if (stream.eatPunct('}')) return obj;
    const tok = stream.peek();
    throw new CompileError(tok.line, tok.col, `expected ',' or '}', got ${describeToken(tok)}`);
  }
}

/** Parse a standalone JSON literal string with exact 1-based diagnostics. */
export function parseJsonText(source: string): JsonValue {
  const stream = new TokenStream(tokenize(source));
  const value = parseJsonValue(stream);
  const trailing = stream.peek();
  if (trailing.kind !== 'eof') {
    throw new CompileError(
      trailing.line,
      trailing.col,
      `unexpected ${describeToken(trailing)} after JSON value`,
    );
  }
  return value;
}
