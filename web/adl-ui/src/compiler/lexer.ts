// ADL lexer: turns ADL source text into tokens with 1-based line and column positions.
//
// Zero external dependencies. Recognizes identifiers, JSON literals
// (strings, numbers, booleans, null), ADL punctuation, line comments
// (`//`), and docstring lines (`///`).

/** A 1-based source position. */
export interface SourcePos {
  readonly line: number;
  readonly col: number;
}

/** Format a compiler diagnostic as `<line>:<col>: <reason>`. */
export function formatCompileError(pos: SourcePos, reason: string): string {
  return `${pos.line}:${pos.col}: ${reason}`;
}

/** A lexical, syntax, or semantic error with a 1-based source position. */
export class CompileError extends Error {
  readonly line: number;
  readonly col: number;
  readonly reason: string;

  constructor(line: number, col: number, reason: string) {
    super(`${line}:${col}: ${reason}`);
    this.name = 'CompileError';
    this.line = line;
    this.col = col;
    this.reason = reason;
  }
}

export type Punct =
  | '{'
  | '}'
  | '<'
  | '>'
  | ';'
  | ','
  | '='
  | '@'
  | '::'
  | '*'
  | '.'
  | ':'
  | '['
  | ']';

export type Token =
  | { readonly kind: 'ident'; readonly value: string; readonly line: number; readonly col: number }
  | { readonly kind: 'string'; readonly value: string; readonly line: number; readonly col: number }
  | {
      readonly kind: 'number';
      readonly value: number;
      readonly raw: string;
      readonly line: number;
      readonly col: number;
    }
  | {
      readonly kind: 'bool';
      readonly value: boolean;
      readonly raw: 'true' | 'false';
      readonly line: number;
      readonly col: number;
    }
  | { readonly kind: 'null'; readonly raw: 'null'; readonly line: number; readonly col: number }
  | { readonly kind: 'doc'; readonly value: string; readonly line: number; readonly col: number }
  | { readonly kind: 'punct'; readonly value: Punct; readonly line: number; readonly col: number }
  | { readonly kind: 'eof'; readonly line: number; readonly col: number };

const SINGLE_PUNCT = new Set<string>([
  '{',
  '}',
  '<',
  '>',
  ';',
  ',',
  '=',
  '@',
  '*',
  '.',
  ':',
  '[',
  ']',
]);

/** Tokenize ADL source text. Ends with an `eof` token. */
export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  const len = source.length;
  let i = 0;
  let line = 1;
  let col = 1;

  const advance = (): string => {
    const ch = source[i++];
    if (ch === '\r') {
      if (i < len && source[i] === '\n') i++;
      line++;
      col = 1;
      return '\n';
    }
    if (ch === '\n') {
      line++;
      col = 1;
      return '\n';
    }
    col++;
    return ch;
  };

  while (i < len) {
    const ch = source[i];

    // Skip whitespace.
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      advance();
      continue;
    }

    const startLine = line;
    const startCol = col;

    // Comments (`//`) and docstrings (`///`).
    if (ch === '/' && i + 1 < len && source[i + 1] === '/') {
      advance();
      advance();
      if (i < len && source[i] === '/') {
        // Docstring: strip at most one leading ASCII space, matching `adlc`.
        advance();
        if (i < len && source[i] === ' ') {
          advance();
        }
        let text = '';
        while (i < len && source[i] !== '\n' && source[i] !== '\r') {
          text += advance();
        }
        tokens.push({ kind: 'doc', value: text, line: startLine, col: startCol });
      } else {
        while (i < len && source[i] !== '\n' && source[i] !== '\r') {
          advance();
        }
      }
      continue;
    }

    // Double colon `::`.
    if (ch === ':' && i + 1 < len && source[i + 1] === ':') {
      advance();
      advance();
      tokens.push({ kind: 'punct', value: '::', line: startLine, col: startCol });
      continue;
    }

    // Single-character punctuation. `>` is always emitted singly so `>>` closes nested generics.
    if (SINGLE_PUNCT.has(ch)) {
      advance();
      tokens.push({ kind: 'punct', value: ch as Punct, line: startLine, col: startCol });
      continue;
    }

    // JSON string literal.
    if (ch === '"') {
      const value = readString(source, startLine, startCol, () => i, advance);
      tokens.push({ kind: 'string', value, line: startLine, col: startCol });
      continue;
    }

    // JSON number literal.
    if (ch === '-' || isDigit(ch)) {
      const { value, raw } = readNumber(
        source,
        startLine,
        startCol,
        () => i,
        () => line,
        () => col,
        advance,
      );
      tokens.push({ kind: 'number', value, raw, line: startLine, col: startCol });
      continue;
    }

    // Identifiers and JSON keywords (`true`, `false`, `null`).
    if (isIdentStart(ch)) {
      let word = advance();
      while (i < len && isIdentPart(source[i])) {
        word += advance();
      }
      if (word === 'true') {
        tokens.push({ kind: 'bool', value: true, raw: 'true', line: startLine, col: startCol });
      } else if (word === 'false') {
        tokens.push({ kind: 'bool', value: false, raw: 'false', line: startLine, col: startCol });
      } else if (word === 'null') {
        tokens.push({ kind: 'null', raw: 'null', line: startLine, col: startCol });
      } else {
        tokens.push({ kind: 'ident', value: word, line: startLine, col: startCol });
      }
      continue;
    }

    throw new CompileError(startLine, startCol, `unexpected character ${JSON.stringify(ch)}`);
  }

  tokens.push({ kind: 'eof', line, col });
  return tokens;
}

function readString(
  source: string,
  startLine: number,
  startCol: number,
  getIdx: () => number,
  advance: () => string,
): string {
  const len = source.length;
  advance(); // opening '"'
  let out = '';
  let curCol = startCol + 1;

  while (getIdx() < len) {
    const ch = source[getIdx()];
    if (ch === '"') {
      advance();
      return out;
    }
    if (ch === '\n' || ch === '\r') {
      throw new CompileError(startLine, curCol, 'unterminated string literal');
    }
    const code = ch.charCodeAt(0);
    if (code < 0x20) {
      throw new CompileError(
        startLine,
        curCol,
        `unescaped control character 0x${code.toString(16).padStart(2, '0')} in string literal`,
      );
    }
    if (ch === '\\') {
      const escCol = curCol;
      advance();
      curCol++;
      if (getIdx() >= len) {
        throw new CompileError(startLine, startCol, 'unterminated string literal');
      }
      const esc = source[getIdx()];
      if (esc === '\n' || esc === '\r') {
        throw new CompileError(startLine, escCol, 'unterminated string literal');
      }
      advance();
      curCol++;
      switch (esc) {
        case '"':
          out += '"';
          break;
        case '\\':
          out += '\\';
          break;
        case '/':
          out += '/';
          break;
        case 'b':
          out += '\b';
          break;
        case 'f':
          out += '\f';
          break;
        case 'n':
          out += '\n';
          break;
        case 'r':
          out += '\r';
          break;
        case 't':
          out += '\t';
          break;
        case 'u': {
          let hex = '';
          for (let k = 0; k < 4; k++) {
            if (getIdx() >= len || !isHexDigit(source[getIdx()])) {
              throw new CompileError(startLine, escCol, 'invalid \\u escape sequence in string literal');
            }
            hex += advance();
            curCol++;
          }
          out += String.fromCharCode(parseInt(hex, 16));
          break;
        }
        default:
          throw new CompileError(
            startLine,
            escCol,
            `invalid escape sequence '\\${esc}' in string literal`,
          );
      }
      continue;
    }
    out += advance();
    curCol++;
  }

  throw new CompileError(startLine, startCol, 'unterminated string literal');
}

function readNumber(
  source: string,
  startLine: number,
  startCol: number,
  getIdx: () => number,
  getLine: () => number,
  getCol: () => number,
  advance: () => string,
): { value: number; raw: string } {
  const len = source.length;
  let raw = '';

  if (source[getIdx()] === '-') {
    raw += advance();
    if (getIdx() >= len || !isDigit(source[getIdx()])) {
      throw new CompileError(startLine, startCol, "expected digit after '-'");
    }
  }

  if (source[getIdx()] === '0') {
    raw += advance();
    if (getIdx() < len && isDigit(source[getIdx()])) {
      throw new CompileError(getLine(), getCol(), 'leading zero in number literal');
    }
  } else {
    while (getIdx() < len && isDigit(source[getIdx()])) {
      raw += advance();
    }
  }

  if (getIdx() < len && source[getIdx()] === '.') {
    raw += advance();
    if (getIdx() >= len || !isDigit(source[getIdx()])) {
      throw new CompileError(getLine(), getCol(), "expected digit after '.' in number literal");
    }
    while (getIdx() < len && isDigit(source[getIdx()])) {
      raw += advance();
    }
  }

  if (getIdx() < len && (source[getIdx()] === 'e' || source[getIdx()] === 'E')) {
    raw += advance();
    if (getIdx() < len && (source[getIdx()] === '+' || source[getIdx()] === '-')) {
      raw += advance();
    }
    if (getIdx() >= len || !isDigit(source[getIdx()])) {
      throw new CompileError(getLine(), getCol(), 'expected digit in number exponent');
    }
    while (getIdx() < len && isDigit(source[getIdx()])) {
      raw += advance();
    }
  }

  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    throw new CompileError(startLine, startCol, `number literal out of range: ${raw}`);
  }
  const value = parsed === 0 ? 0 : parsed;
  return { value, raw };
}

function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

function isHexDigit(ch: string): boolean {
  return (ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'f') || (ch >= 'A' && ch <= 'F');
}

function isIdentStart(ch: string): boolean {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z');
}

function isIdentPart(ch: string): boolean {
  return isIdentStart(ch) || isDigit(ch) || ch === '_';
}

/** Human-readable token description for diagnostics. */
export function describeToken(tok: Token): string {
  switch (tok.kind) {
    case 'eof':
      return 'end of input';
    case 'ident':
      return `'${tok.value}'`;
    case 'punct':
      return `'${tok.value}'`;
    case 'string':
      return `string ${JSON.stringify(tok.value)}`;
    case 'number':
      return `number ${tok.raw}`;
    case 'bool':
      return `'${tok.raw}'`;
    case 'null':
      return "'null'";
    case 'doc':
      return 'docstring';
  }
}

/** Cursor over a tokenized stream, shared by the JSON and ADL parsers. */
export class TokenStream {
  private readonly tokens: readonly Token[];
  private pos = 0;

  constructor(tokens: readonly Token[]) {
    this.tokens = tokens;
  }

  peek(offset = 0): Token {
    const idx = this.pos + offset;
    if (idx < this.tokens.length) return this.tokens[idx];
    return this.tokens[this.tokens.length - 1];
  }

  next(): Token {
    const tok = this.peek();
    if (this.pos < this.tokens.length - 1) this.pos++;
    return tok;
  }

  isPunct(p: Punct): boolean {
    const tok = this.peek();
    return tok.kind === 'punct' && tok.value === p;
  }

  eatPunct(p: Punct): boolean {
    if (!this.isPunct(p)) return false;
    this.next();
    return true;
  }

  expectPunct(p: Punct): Token {
    const tok = this.peek();
    if (tok.kind === 'punct' && tok.value === p) {
      return this.next();
    }
    throw new CompileError(tok.line, tok.col, `expected '${p}', got ${describeToken(tok)}`);
  }

  error(tok: Token, reason: string): CompileError {
    return new CompileError(tok.line, tok.col, reason);
  }
}
