// Recursive-descent parser for ADL source text.
//
// Parses one or more `module <name> { ... };` blocks into a syntax
// tree that carries 1-based line and column positions on every node
// for downstream semantic resolution.

import { canStartJson, parseJsonValue, type JsonValue } from './json';
import {
  CompileError,
  TokenStream,
  describeToken,
  tokenize,
  type SourcePos,
  type Token,
} from './lexer';

/** Reserved words that cannot name modules, declarations, type parameters, or fields. */
const RESERVED_WORDS = new Set(['module', 'import', 'struct', 'union', 'type', 'newtype']);

export interface ParsedScopedName {
  readonly parts: readonly string[];
  readonly text: string;
  readonly line: number;
  readonly col: number;
}

export interface ParsedAnnotation {
  readonly kind: 'doc' | 'ann';
  readonly name: ParsedScopedName | null;
  readonly value: JsonValue;
  readonly line: number;
  readonly col: number;
}

export interface ParsedImport {
  readonly kind: 'module' | 'scoped';
  readonly moduleName: string;
  readonly name?: string;
  readonly line: number;
  readonly col: number;
}

export interface ParsedTypeParam {
  readonly name: string;
  readonly line: number;
  readonly col: number;
}

export interface ParsedTypeExpr {
  readonly name: ParsedScopedName;
  readonly parameters: readonly ParsedTypeExpr[];
  readonly line: number;
  readonly col: number;
}

export interface ParsedDefault {
  readonly value: JsonValue;
  readonly line: number;
  readonly col: number;
}

export interface ParsedField {
  readonly name: string;
  readonly namePos: SourcePos;
  readonly typeExpr: ParsedTypeExpr;
  readonly default: ParsedDefault | null;
  readonly annotations: readonly ParsedAnnotation[];
  readonly line: number;
  readonly col: number;
}

export type ParsedDeclBody =
  | {
      readonly kind: 'struct';
      readonly typeParams: readonly ParsedTypeParam[];
      readonly fields: readonly ParsedField[];
    }
  | {
      readonly kind: 'union';
      readonly typeParams: readonly ParsedTypeParam[];
      readonly fields: readonly ParsedField[];
    }
  | {
      readonly kind: 'type';
      readonly typeParams: readonly ParsedTypeParam[];
      readonly typeExpr: ParsedTypeExpr;
    }
  | {
      readonly kind: 'newtype';
      readonly typeParams: readonly ParsedTypeParam[];
      readonly typeExpr: ParsedTypeExpr;
      readonly default: ParsedDefault | null;
    };

export interface ParsedDecl {
  readonly name: string;
  readonly namePos: SourcePos;
  readonly body: ParsedDeclBody;
  readonly annotations: readonly ParsedAnnotation[];
  readonly line: number;
  readonly col: number;
}

export type ParsedExtAnnotationTarget =
  | { readonly kind: 'module' }
  | {
      readonly kind: 'decl';
      readonly declName: string;
      readonly line: number;
      readonly col: number;
    }
  | {
      readonly kind: 'field';
      readonly declName: string;
      readonly fieldName: string;
      readonly fieldPos: SourcePos;
      readonly line: number;
      readonly col: number;
    };

export interface ParsedExtAnnotation {
  readonly target: ParsedExtAnnotationTarget;
  readonly name: ParsedScopedName;
  readonly value: JsonValue;
  readonly line: number;
  readonly col: number;
}

export interface ParsedModule {
  readonly name: string;
  readonly namePos: SourcePos;
  readonly imports: readonly ParsedImport[];
  readonly decls: readonly ParsedDecl[];
  readonly extAnnotations: readonly ParsedExtAnnotation[];
  readonly annotations: readonly ParsedAnnotation[];
  readonly line: number;
  readonly col: number;
}

/** Parse one or more ADL modules from source text. */
export function parseAdl(source: string): ParsedModule[] {
  const stream = new TokenStream(tokenize(source));
  const modules: ParsedModule[] = [];

  while (stream.peek().kind !== 'eof') {
    modules.push(parseModule(stream));
  }

  if (modules.length === 0) {
    const eof = stream.peek();
    throw new CompileError(eof.line, eof.col, "expected 'module'");
  }

  return modules;
}

function parseModule(stream: TokenStream): ParsedModule {
  const annotations = parseAnnotations(stream);
  const kw = stream.peek();
  if (!isKeyword(kw, 'module')) {
    if (annotations.length > 0) {
      throw new CompileError(
        kw.line,
        kw.col,
        `expected 'module' after annotation, got ${describeToken(kw)}`,
      );
    }
    throw new CompileError(kw.line, kw.col, `expected 'module', got ${describeToken(kw)}`);
  }
  stream.next();

  const modName = parseScopedName(stream);
  stream.expectPunct('{');

  const imports: ParsedImport[] = [];
  while (isKeyword(stream.peek(), 'import')) {
    imports.push(parseImport(stream));
  }

  const decls: ParsedDecl[] = [];
  const extAnnotations: ParsedExtAnnotation[] = [];

  while (!stream.isPunct('}')) {
    const tok = stream.peek();
    if (tok.kind === 'eof') {
      throw new CompileError(tok.line, tok.col, "expected '}' to close module");
    }

    if (tok.kind === 'ident' && tok.value === 'annotation') {
      extAnnotations.push(parseExtAnnotation(stream));
      continue;
    }

    if (isKeyword(tok, 'import')) {
      throw new CompileError(
        tok.line,
        tok.col,
        "'import' statements must appear before declarations",
      );
    }

    const declAnns = parseAnnotations(stream);
    const next = stream.peek();
    if (isKeyword(next, 'import')) {
      throw new CompileError(
        next.line,
        next.col,
        "'import' statements cannot be annotated and must appear before declarations",
      );
    }
    if (next.kind === 'punct' && next.value === '}') {
      throw new CompileError(
        next.line,
        next.col,
        "expected declaration after annotation, got '}'",
      );
    }
    decls.push(parseDecl(stream, declAnns));
  }

  stream.expectPunct('}');
  stream.expectPunct(';');

  return {
    name: modName.text,
    namePos: { line: modName.line, col: modName.col },
    imports,
    decls,
    extAnnotations,
    annotations,
    line: kw.line,
    col: kw.col,
  };
}

function parseImport(stream: TokenStream): ParsedImport {
  const kw = stream.next(); // 'import'
  const first = expectIdent(stream, 'module name');
  const parts: string[] = [first.value];

  if (!stream.eatPunct('.')) {
    const tok = stream.peek();
    throw new CompileError(
      tok.line,
      tok.col,
      `expected '.' in import path, got ${describeToken(tok)}`,
    );
  }

  while (true) {
    if (stream.eatPunct('*')) {
      stream.expectPunct(';');
      return {
        kind: 'module',
        moduleName: parts.join('.'),
        line: kw.line,
        col: kw.col,
      };
    }
    const seg = expectIdent(stream, "identifier or '*'");
    parts.push(seg.value);
    if (!stream.eatPunct('.')) break;
  }

  stream.expectPunct(';');
  const name = parts.pop()!;
  return {
    kind: 'scoped',
    moduleName: parts.join('.'),
    name,
    line: kw.line,
    col: kw.col,
  };
}

function parseDecl(stream: TokenStream, annotations: readonly ParsedAnnotation[]): ParsedDecl {
  const kw = stream.peek();
  if (kw.kind !== 'ident') {
    throw new CompileError(
      kw.line,
      kw.col,
      `expected 'struct', 'union', 'type', or 'newtype', got ${describeToken(kw)}`,
    );
  }

  switch (kw.value) {
    case 'struct':
    case 'union': {
      const kind = kw.value;
      stream.next();
      const nameTok = expectIdent(stream, `${kind} name`);
      const typeParams = parseOptionalTypeParams(stream);
      stream.expectPunct('{');
      const fields = parseFields(stream);
      stream.expectPunct('}');
      stream.expectPunct(';');
      return {
        name: nameTok.value,
        namePos: { line: nameTok.line, col: nameTok.col },
        body: { kind, typeParams, fields },
        annotations,
        line: kw.line,
        col: kw.col,
      };
    }
    case 'type': {
      stream.next();
      const nameTok = expectIdent(stream, 'type name');
      const typeParams = parseOptionalTypeParams(stream);
      stream.expectPunct('=');
      const typeExpr = parseTypeExpr(stream);
      stream.expectPunct(';');
      return {
        name: nameTok.value,
        namePos: { line: nameTok.line, col: nameTok.col },
        body: { kind: 'type', typeParams, typeExpr },
        annotations,
        line: kw.line,
        col: kw.col,
      };
    }
    case 'newtype': {
      stream.next();
      const nameTok = expectIdent(stream, 'newtype name');
      const typeParams = parseOptionalTypeParams(stream);
      stream.expectPunct('=');
      const typeExpr = parseTypeExpr(stream);
      let dflt: ParsedDefault | null = null;
      if (stream.eatPunct('=')) {
        const valTok = stream.peek();
        dflt = {
          value: parseJsonValue(stream),
          line: valTok.line,
          col: valTok.col,
        };
      }
      stream.expectPunct(';');
      return {
        name: nameTok.value,
        namePos: { line: nameTok.line, col: nameTok.col },
        body: { kind: 'newtype', typeParams, typeExpr, default: dflt },
        annotations,
        line: kw.line,
        col: kw.col,
      };
    }
    default:
      throw new CompileError(
        kw.line,
        kw.col,
        `expected 'struct', 'union', 'type', or 'newtype', got ${describeToken(kw)}`,
      );
  }
}

function parseFields(stream: TokenStream): ParsedField[] {
  const fields: ParsedField[] = [];
  while (!stream.isPunct('}')) {
    const tok = stream.peek();
    if (tok.kind === 'eof') {
      throw new CompileError(tok.line, tok.col, "expected '}' to close declaration");
    }
    const annotations = parseAnnotations(stream);
    if (stream.isPunct('}')) {
      const close = stream.peek();
      throw new CompileError(
        close.line,
        close.col,
        "expected field after annotation, got '}'",
      );
    }
    const typeExpr = parseTypeExpr(stream);
    const fieldName = expectFieldName(stream);
    let dflt: ParsedDefault | null = null;
    if (stream.eatPunct('=')) {
      const valTok = stream.peek();
      dflt = {
        value: parseJsonValue(stream),
        line: valTok.line,
        col: valTok.col,
      };
    }
    stream.expectPunct(';');
    fields.push({
      name: fieldName.value,
      namePos: { line: fieldName.line, col: fieldName.col },
      typeExpr,
      default: dflt,
      annotations,
      line: typeExpr.line,
      col: typeExpr.col,
    });
  }
  return fields;
}

function parseOptionalTypeParams(stream: TokenStream): ParsedTypeParam[] {
  if (!stream.eatPunct('<')) return [];
  const params: ParsedTypeParam[] = [];
  while (true) {
    const tok = expectIdent(stream, 'type parameter name');
    params.push({ name: tok.value, line: tok.line, col: tok.col });
    if (stream.eatPunct(',')) continue;
    if (stream.eatPunct('>')) return params;
    const next = stream.peek();
    throw new CompileError(
      next.line,
      next.col,
      `expected ',' or '>' in type parameter list, got ${describeToken(next)}`,
    );
  }
}

function parseTypeExpr(stream: TokenStream): ParsedTypeExpr {
  const name = parseScopedName(stream);
  const parameters: ParsedTypeExpr[] = [];
  if (stream.eatPunct('<')) {
    while (true) {
      parameters.push(parseTypeExpr(stream));
      if (stream.eatPunct(',')) continue;
      if (stream.eatPunct('>')) break;
      const next = stream.peek();
      throw new CompileError(
        next.line,
        next.col,
        `expected ',' or '>' in type argument list, got ${describeToken(next)}`,
      );
    }
  }
  return { name, parameters, line: name.line, col: name.col };
}

function parseAnnotations(stream: TokenStream): ParsedAnnotation[] {
  const out: ParsedAnnotation[] = [];
  while (true) {
    const tok = stream.peek();
    if (tok.kind === 'doc') {
      const lines: string[] = [];
      while (stream.peek().kind === 'doc') {
        const d = stream.next();
        if (d.kind === 'doc') lines.push(d.value);
      }
      out.push({
        kind: 'doc',
        name: null,
        value: `${lines.join('\n')}\n`,
        line: tok.line,
        col: tok.col,
      });
      continue;
    }
    if (tok.kind === 'punct' && tok.value === '@') {
      stream.next();
      const name = parseScopedName(stream);
      const value = canStartJson(stream.peek()) ? parseJsonValue(stream) : null;
      out.push({
        kind: 'ann',
        name,
        value,
        line: tok.line,
        col: tok.col,
      });
      continue;
    }
    break;
  }
  return out;
}

/**
 * Parse an external `annotation` statement inside a module.
 *
 * Accepts both the `adlc` forms:
 *   `annotation <AnnName> <json>;`
 *   `annotation <Decl> <AnnName> <json>;`
 *   `annotation <Decl>::<field> <AnnName> <json>;`
 * and the `@`-prefixed forms:
 *   `annotation @<AnnName> [<json>];`
 *   `annotation <Decl> @<AnnName> [<json>];`
 *   `annotation <Decl>::<field> @<AnnName> [<json>];`
 */
function parseExtAnnotation(stream: TokenStream): ParsedExtAnnotation {
  const kw = stream.next(); // 'annotation'

  // `annotation @AnnName [json];` (module-level)
  if (stream.eatPunct('@')) {
    const name = parseScopedName(stream);
    const value = stream.isPunct(';') ? null : parseJsonValue(stream);
    stream.expectPunct(';');
    return { target: { kind: 'module' }, name, value, line: kw.line, col: kw.col };
  }

  const first = parseScopedName(stream);

  // `annotation Decl::field [@]AnnName [json];`
  if (stream.eatPunct('::')) {
    if (first.parts.length !== 1) {
      throw new CompileError(
        first.line,
        first.col,
        `expected declaration name before '::', got '${first.text}'`,
      );
    }
    const fieldName = expectFieldName(stream);
    const hasAt = stream.eatPunct('@');
    const name = parseScopedName(stream);
    const value = hasAt && stream.isPunct(';') ? null : parseJsonValue(stream);
    stream.expectPunct(';');
    return {
      target: {
        kind: 'field',
        declName: first.text,
        fieldName: fieldName.value,
        fieldPos: { line: fieldName.line, col: fieldName.col },
        line: first.line,
        col: first.col,
      },
      name,
      value,
      line: kw.line,
      col: kw.col,
    };
  }

  // `annotation Decl @AnnName [json];`
  if (stream.eatPunct('@')) {
    if (first.parts.length !== 1) {
      throw new CompileError(
        first.line,
        first.col,
        `expected declaration name before '@', got '${first.text}'`,
      );
    }
    const name = parseScopedName(stream);
    const value = stream.isPunct(';') ? null : parseJsonValue(stream);
    stream.expectPunct(';');
    return {
      target: { kind: 'decl', declName: first.text, line: first.line, col: first.col },
      name,
      value,
      line: kw.line,
      col: kw.col,
    };
  }

  // `annotation AnnName <json>;` (module-level)
  if (canStartJson(stream.peek())) {
    const value = parseJsonValue(stream);
    stream.expectPunct(';');
    return { target: { kind: 'module' }, name: first, value, line: kw.line, col: kw.col };
  }

  // `annotation Decl AnnName <json>;`
  if (stream.peek().kind === 'ident') {
    if (first.parts.length !== 1) {
      throw new CompileError(
        first.line,
        first.col,
        `expected declaration name, got '${first.text}'`,
      );
    }
    const name = parseScopedName(stream);
    const value = parseJsonValue(stream);
    stream.expectPunct(';');
    return {
      target: { kind: 'decl', declName: first.text, line: first.line, col: first.col },
      name,
      value,
      line: kw.line,
      col: kw.col,
    };
  }

  const next = stream.peek();
  throw new CompileError(
    next.line,
    next.col,
    `expected annotation name or JSON value, got ${describeToken(next)}`,
  );
}

function parseScopedName(stream: TokenStream): ParsedScopedName {
  const first = expectIdent(stream, 'identifier');
  const parts: string[] = [first.value];
  while (stream.eatPunct('.')) {
    parts.push(expectIdent(stream, 'identifier').value);
  }
  return {
    parts,
    text: parts.join('.'),
    line: first.line,
    col: first.col,
  };
}

function expectIdent(stream: TokenStream, what: string): { value: string; line: number; col: number } {
  const tok = stream.peek();
  if (tok.kind !== 'ident') {
    throw new CompileError(tok.line, tok.col, `expected ${what}, got ${describeToken(tok)}`);
  }
  if (RESERVED_WORDS.has(tok.value)) {
    throw new CompileError(tok.line, tok.col, `unexpected reserved word '${tok.value}'`);
  }
  stream.next();
  return { value: tok.value, line: tok.line, col: tok.col };
}

function expectFieldName(stream: TokenStream): { value: string; line: number; col: number } {
  const tok = stream.peek();
  if (tok.kind === 'ident') {
    if (RESERVED_WORDS.has(tok.value)) {
      throw new CompileError(tok.line, tok.col, `unexpected reserved word '${tok.value}'`);
    }
    stream.next();
    return { value: tok.value, line: tok.line, col: tok.col };
  }
  if (tok.kind === 'bool' || tok.kind === 'null') {
    stream.next();
    return { value: tok.raw, line: tok.line, col: tok.col };
  }
  throw new CompileError(tok.line, tok.col, `expected field name, got ${describeToken(tok)}`);
}

function isKeyword(tok: Token, word: string): boolean {
  return tok.kind === 'ident' && tok.value === word;
}
