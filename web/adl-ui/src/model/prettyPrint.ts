// The adlast pretty printer: `sys.adlast` back to ADL source.
//
// It is the inverse of the `astJson.ts` walk beside it. That one
// reads a compiler's JSON into values; this one writes values back
// as the text a person wrote. Nothing in `adlc` or in the Go port of
// it prints ADL, so this is new code and not a wrapper over
// something upstream.
//
// # Why the page needs it at all
//
// Everywhere a page shows a stored type and is not editing it -- a
// one-line cell, a dialog before the first keystroke, a type that
// arrived from an import, a type an older document holds the AST of
// and not the source -- it prints the AST. The alternative is a
// generic form over `Vector<sys.adlast.Module>`, which is a tree of
// nested unions nobody can read.
//
// # It is the default renderer, and the dumb one on purpose
//
// **This printer is the default renderer for a stored type, and as
// the display of an adlast gets more sophisticated it is replaced,
// not extended.** An annotation on a declaration, or an entry in
// this library's custom renderer registry, will decide how a type
// draws, so that `struct Gis { Double lat; Double lon; }` shows a
// map and not two printed lines. This printer is the default that
// the later work replaces, and it starts none of it.
//
// # What it writes, and what it does not
//
// It writes: a module, the four declaration forms (struct, union,
// type alias, newtype), type parameters, fields with their ADL
// defaults, type expressions with their arguments, `///` docstrings
// and every other annotation.
//
// A **type** reference outside the module being printed is written
// in full, `sys.types.Maybe<String>`, and needs no import line:
// `spec/rules.adl` names `sys.types.Maybe` that way today. An
// **annotation** is not the same. `adlc` refuses
// `@common.ui.FormLabel` unless the name is imported, so
// `printModule` writes one `import` line per annotation the module
// uses, and nothing else. `Module.imports` is therefore the one
// part of an AST that a print and a re-read do not return
// unchanged.
//
// It does not write `Decl.version`, which has no ADL syntax.

import type * as adlast from '@uireg/adl-runtime/sys/adlast';

/** How a print is laid out, and what module it is read in. */
export interface PrintOpts {
  /** One level of indent. Four spaces, as `spec/*.adl` is written. */
  indent?: string;
  /**
   * The module the text will be read in. A reference into that
   * module is written bare, `Money`; every other reference is
   * written in full, `sys.types.Maybe`, and needs no import.
   * `printModule` sets it from the module it prints.
   */
  moduleName?: string;
  /** Write the `///` docstrings. On by default. */
  docs?: boolean;
}

const INDENT = '    ';

/** `module name { … }`, with one declaration per paragraph. */
export function printModule(mod: adlast.Module, opts: PrintOpts = {}): string {
  const inner: PrintOpts = { ...opts, moduleName: mod.name };
  const ind = opts.indent ?? INDENT;
  const head = [...docLines(mod.annotations, inner, ''), ...annotationLines(mod.annotations, '')];
  const names = Object.keys(mod.decls);
  const imports = annotationImports(mod).map((n) => `${ind}import ${n};`);
  const body = names.map((name) => indentBlock(printDecl(mod.decls[name], inner), ind));
  return [
    ...head,
    `module ${mod.name} {`,
    ...(imports.length === 0 ? [] : [...imports, '']),
    ...interleave(body),
    '};',
    '',
  ].join('\n');
}

/**
 * Several modules, in the order given, one after another.
 *
 * `only` names the modules to write. A page that prints a stored
 * type passes the modules the modeller's own source declared, so the
 * standard library is read and not printed.
 */
export function printModules(
  modules: Record<string, adlast.Module>,
  only?: string[],
  opts: PrintOpts = {},
): string {
  const names = only ?? Object.keys(modules);
  return names
    .filter((n) => modules[n] !== undefined)
    .map((n) => printModule(modules[n], opts))
    .join('\n');
}

/** One declaration: a struct, a union, a type alias or a newtype. */
export function printDecl(decl: adlast.Decl, opts: PrintOpts = {}): string {
  const ind = opts.indent ?? INDENT;
  const head = [...docLines(decl.annotations, opts, ''), ...annotationLines(decl.annotations, '')];
  const params = paramsText(decl.type_.value.typeParams);

  switch (decl.type_.kind) {
    case 'struct_':
    case 'union_': {
      const word = decl.type_.kind === 'struct_' ? 'struct' : 'union';
      const fields = decl.type_.value.fields.flatMap((f) => fieldLines(f, opts, ind));
      return [...head, `${word} ${decl.name}${params} {`, ...fields, '};'].join('\n');
    }
    case 'type_':
      return [
        ...head,
        `type ${decl.name}${params} = ${printTypeExpr(decl.type_.value.typeExpr, opts)};`,
      ].join('\n');
    case 'newtype_': {
      const dflt = decl.type_.value.default;
      const tail = dflt.kind === 'just' ? ` = ${literal(dflt.value)}` : '';
      return [
        ...head,
        `newtype ${decl.name}${params} = ${printTypeExpr(decl.type_.value.typeExpr, opts)}${tail};`,
      ].join('\n');
    }
  }
}

/** A type expression: `StringMap<Vector<tree.Ref>>`. */
export function printTypeExpr(te: adlast.TypeExpr, opts: PrintOpts = {}): string {
  const head = refText(te.typeRef, opts.moduleName);
  if (te.parameters.length === 0) return head;
  return `${head}<${te.parameters.map((p) => printTypeExpr(p, opts)).join(', ')}>`;
}

/**
 * The declaration as one line of ADL, for a cell that has one line.
 *
 * The docstrings go, every run of spaces becomes one space, and the
 * text is not cut: a caller that has a width cuts it, and
 * `summary.ts` is the caller that does.
 */
export function printDeclOneLine(decl: adlast.Decl, opts: PrintOpts = {}): string {
  return oneLine(printDecl(decl, { ...opts, docs: false }));
}

/** Any printed ADL, with its line breaks and runs of spaces collapsed. */
export function oneLine(text: string): string {
  return text
    .split('\n')
    .filter((l) => !l.trim().startsWith('///'))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// --- the parts -------------------------------------------------------

function refText(ref: adlast.TypeRef, inModule: string | undefined): string {
  switch (ref.kind) {
    case 'primitive':
      return ref.value;
    case 'typeParam':
      return ref.value;
    case 'reference':
      return ref.value.moduleName === inModule
        ? ref.value.name
        : `${ref.value.moduleName}.${ref.value.name}`;
  }
}

function paramsText(typeParams: string[]): string {
  return typeParams.length === 0 ? '' : `<${typeParams.join(', ')}>`;
}

function fieldLines(field: adlast.Field, opts: PrintOpts, ind: string): string[] {
  const dflt = field.default.kind === 'just' ? ` = ${literal(field.default.value)}` : '';
  return [
    ...docLines(field.annotations, opts, ind),
    ...annotationLines(field.annotations, ind),
    // `serializedName` is what `@SerializedName` left behind, so it
    // is written back as that annotation and not as a member.
    ...(field.serializedName !== field.name
      ? [`${ind}@sys.annotations.SerializedName ${JSON.stringify(field.serializedName)}`]
      : []),
    `${ind}${printTypeExpr(field.typeExpr, opts)} ${field.name}${dflt};`,
  ];
}

/**
 * The `///` lines of a docstring.
 *
 * ADL desugars `///` to a `sys.annotations.Doc` annotation whose
 * value is the lines joined by newlines, with a trailing one. The
 * print is that, backwards.
 */
function docLines(anns: adlast.Annotations, opts: PrintOpts, ind: string): string[] {
  if (opts.docs === false) return [];
  const doc = anns.find((a) => a.key.moduleName === 'sys.annotations' && a.key.name === 'Doc');
  if (doc === undefined || typeof doc.value !== 'string') return [];
  const text = doc.value.replace(/\n+$/, '');
  if (text === '') return [];
  return text.split('\n').map((l) => (l === '' ? `${ind}///` : `${ind}/// ${l}`));
}

/**
 * Every annotation but the two the syntax already carries: `Doc`,
 * which is the `///` lines above, and `SerializedName`, which the
 * field writes from its own member.
 */
function annotationLines(anns: adlast.Annotations, ind: string): string[] {
  return anns
    .filter((a) => a.key.moduleName !== 'sys.annotations' || !SUGARED.has(a.key.name))
    .map((a) => {
      const name = `${a.key.moduleName}.${a.key.name}`;
      return a.value === null ? `${ind}@${name}` : `${ind}@${name} ${literal(a.value)}`;
    });
}

const SUGARED = new Set(['Doc', 'SerializedName']);

/**
 * The names a module's annotations must import, sorted.
 *
 * `adlc` resolves a type reference written in full and refuses an
 * annotation written the same way, so every annotation the module
 * writes gets an `import` line. `Doc` never does: it is the `///`
 * lines, which the grammar reads with no import.
 */
function annotationImports(mod: adlast.Module): string[] {
  const names = new Set<string>();
  const take = (anns: adlast.Annotations): void => {
    for (const a of anns) {
      if (a.key.moduleName === 'sys.annotations' && a.key.name === 'Doc') continue;
      names.add(`${a.key.moduleName}.${a.key.name}`);
    }
  };
  take(mod.annotations);
  for (const name of Object.keys(mod.decls)) {
    const decl = mod.decls[name];
    take(decl.annotations);
    const body = decl.type_;
    if (body.kind === 'struct_' || body.kind === 'union_') {
      for (const f of body.value.fields) {
        take(f.annotations);
        if (f.serializedName !== f.name) names.add('sys.annotations.SerializedName');
      }
    }
  }
  return [...names].sort();
}

/**
 * An ADL literal. ADL's literal syntax is JSON, so a default and an
 * annotation's value are written as they arrived.
 */
function literal(value: unknown): string {
  return JSON.stringify(value);
}

function indentBlock(text: string, ind: string): string {
  return text
    .split('\n')
    .map((l) => (l === '' ? l : `${ind}${l}`))
    .join('\n');
}

/** The blocks, with one blank line between them. */
function interleave(blocks: string[]): string[] {
  const out: string[] = [];
  blocks.forEach((b, i) => {
    if (i > 0) out.push('');
    out.push(b);
  });
  return out;
}
