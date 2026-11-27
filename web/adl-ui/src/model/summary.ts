// One line for one value, for a cell that has one line.
//
// A table that shows one value per row is the caller: the row has
// one line, and this writes it. **It is the same walk the form
// is**: `createAdlTree` resolves the type, and this file
// switches on the same shapes `create.ts` switches on. One walk, two
// outputs -- the form and the line -- so a kind added in a later
// step gets both, and the two do not drift.
//
// # The notation
//
// The word is at the thing, which is the root `AGENTS.md` rule:
//
//   - a struct writes `<label> <value>` per field, joined by `, `;
//   - a union writes the branch's label, then the branch's value;
//   - an enum, a union of `Void` branches, writes the branch alone;
//   - a `Maybe` or a `Nullable` with no value writes nothing, and a
//     field whose value writes nothing is left out;
//   - a vector writes its elements, or `N items` when they do not
//     fit;
//   - a string writes itself, and nothing is quoted. The line is
//     read, not parsed.
//
// # The one type that is not walked
//
// `rules.ValueType` and `rules.AdlType` hold an ADL type the host
// stored as text, and their line is **the pretty printer's output,
// cut to one line**. The generic walk would write the stored AST,
// which is hundreds of bytes of JSON in a cell that holds about
// eighty. `struct Money · 2 fields` is the fallback when the printed
// line does not fit.
//
// That one `if` is this file's whole knowledge of a host's own ADL.
// It is a default, and an annotation or a registry entry replaces it
// where a host says how a type draws.

import type * as adlast from '@uireg/adl-runtime/sys/adlast';
import type { DeclResolver } from '@uireg/adl-runtime/adl';
import { isVoid } from '@uireg/adl-runtime/utils';

import { createAdlTree, type AdlTree, type AdlTreeField } from './adltree';
import { fieldLabel } from './annotations';
import { modulesFromJson } from './astJson';
import { oneLine, printDeclOneLine } from './prettyPrint';

/** How wide the cell is, in characters. */
export interface SummaryOpts {
  /**
   * The longest line the cell takes. A line past it is cut with an
   * ellipsis, and a type rule's line falls back to
   * `struct Money · 2 fields` instead of being cut.
   */
  max?: number;
}

const MAX = 80;

/** One line for one value of one type. */
export function summaryOf(
  typeExpr: adlast.TypeExpr,
  resolver: DeclResolver,
  value: unknown,
  opts: SummaryOpts = {},
): string {
  const max = opts.max ?? MAX;
  return cut(walk(createAdlTree(typeExpr, resolver), value, max), max);
}

/** A string cut to `max`, with an ellipsis where it was cut. */
export function cut(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

// --- the walk --------------------------------------------------------

function walk(tree: AdlTree, value: unknown, max: number): string {
  const adl = storedType(tree.typeExpr);
  if (adl !== null) return adlTypeLine(value, max, adl);

  const details = tree.details();
  switch (details.kind) {
    case 'primitive':
      return details.ptype === 'Void' ? '' : scalar(value);

    case 'struct':
      return parts(details.fields, value, max).join(', ');

    case 'union':
      return isMaybeTree(tree.typeExpr)
        ? maybeLine(details.fields, value, max)
        : unionLine(details.fields, value, max);

    case 'nullable':
      return value === null || value === undefined ? '' : walk(details.param, value, max);

    case 'newtype':
    case 'typedef':
      return walk(details.adlTree, value, max);

    case 'vector': {
      const items = Array.isArray(value) ? value : [];
      if (items.length === 0) return '';
      const joined = items.map((v) => walk(details.param, v, max)).join(', ');
      return joined.length <= max ? joined : countText(items.length, 'item');
    }

    case 'stringmap': {
      const map = isRecord(value) ? value : {};
      const keys = Object.keys(map);
      if (keys.length === 0) return '';
      const joined = keys.map((k) => `${k} ${walk(details.param, map[k], max)}`.trim()).join(', ');
      return joined.length <= max ? joined : countText(keys.length, 'entry', 'entries');
    }
  }
}

/** The fields that say something, each with its label in front. */
function parts(fields: AdlTreeField[], value: unknown, max: number): string[] {
  const obj = isRecord(value) ? value : {};
  const out: string[] = [];
  for (const f of fields) {
    const inner = walk(f.adlTree, obj[f.astField.name], max);
    if (inner === '') continue;
    out.push(`${fieldLabel(f.astField)} ${inner}`);
  }
  return out;
}

/**
 * A union. The generated TypeScript holds one as `{kind, value}`,
 * and an **enum** -- every branch `Void` -- as the branch's name
 * alone, which is what `create.ts` maps it to as well.
 */
function unionLine(fields: AdlTreeField[], value: unknown, max: number): string {
  if (typeof value === 'string') return labelOf(fields, value);
  if (!isRecord(value) || typeof value.kind !== 'string') return '';
  const branch = fields.find((f) => f.astField.name === value.kind);
  if (branch === undefined) return String(value.kind);
  const label = fieldLabel(branch.astField);
  if (isVoid(branch.astField.typeExpr)) return label;
  const inner = walk(branch.adlTree, value.value, max);
  return inner === '' ? label : `${label} ${inner}`;
}

/** `Maybe<T>`: nothing writes nothing, so an unset field drops out. */
function maybeLine(fields: AdlTreeField[], value: unknown, max: number): string {
  if (!isRecord(value) || value.kind !== 'just') return '';
  return walk(fields[1].adlTree, value.value, max);
}

function labelOf(fields: AdlTreeField[], name: string): string {
  const f = fields.find((x) => x.astField.name === name);
  return f === undefined ? name : fieldLabel(f.astField);
}

function scalar(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

function countText(n: number, one: string, many?: string): string {
  return `${n} ${n === 1 ? one : (many ?? `${one}s`)}`;
}

// --- the type rule ---------------------------------------------------

/** The two names whose value is a stored ADL type, or null. */
function storedType(te: adlast.TypeExpr): 'ValueType' | 'AdlType' | null {
  if (te.typeRef.kind !== 'reference') return null;
  if (te.typeRef.value.moduleName !== 'rules') return null;
  const name = te.typeRef.value.name;
  return name === 'ValueType' || name === 'AdlType' ? name : null;
}

/** The members of `rules.AdlType` this file reads. */
interface StoredAdlType {
  source: string;
  decl: string;
  ast: string;
}

/**
 * A type rule's line: the stored declaration, pretty-printed and cut
 * to one line, or `struct Money · 2 fields` when that does not fit.
 */
export function adlTypeLine(value: unknown, max: number, at: 'ValueType' | 'AdlType'): string {
  const stored = at === 'AdlType' ? asAdlType(value) : branchOfValueType(value);
  if (stored === null) return at === 'ValueType' ? 'none' : '';
  const decl = declOf(stored);
  if (decl === null) return oneLine(stored.source) === '' ? 'no type' : cut(oneLine(stored.source), max);
  const line = printDeclOneLine(decl);
  return line.length <= max ? line : headline(decl);
}

/** `struct Money · 2 fields`, the line that is always short enough. */
export function headline(decl: adlast.Decl): string {
  switch (decl.type_.kind) {
    case 'struct_':
      return `struct ${decl.name} · ${countText(decl.type_.value.fields.length, 'field')}`;
    case 'union_':
      return `union ${decl.name} · ${countText(decl.type_.value.fields.length, 'branch', 'branches')}`;
    case 'type_':
      return `type ${decl.name}`;
    case 'newtype_':
      return `newtype ${decl.name}`;
  }
}

/** `rules.ValueType`'s `adl` branch, or null for `none`. */
function branchOfValueType(value: unknown): StoredAdlType | null {
  if (typeof value === 'string') return null;
  if (!isRecord(value) || value.kind !== 'adl') return null;
  return asAdlType(value.value);
}

function asAdlType(value: unknown): StoredAdlType | null {
  if (!isRecord(value)) return null;
  return {
    source: typeof value.source === 'string' ? value.source : '',
    decl: typeof value.decl === 'string' ? value.decl : '',
    ast: typeof value.ast === 'string' ? value.ast : '',
  };
}

/**
 * The declaration `decl` names, out of the stored AST. A stored AST
 * that will not read, or that does not hold the declaration, gives
 * null. The host reports that fault its own way, and a cell shows
 * what it can meanwhile.
 */
function declOf(stored: StoredAdlType): adlast.Decl | null {
  if (stored.ast === '') return null;
  const dot = stored.decl.lastIndexOf('.');
  if (dot <= 0) return null;
  const moduleName = stored.decl.slice(0, dot);
  const name = stored.decl.slice(dot + 1);
  try {
    const modules = modulesFromJson(JSON.parse(stored.ast));
    return modules[moduleName]?.decls[name] ?? null;
  } catch {
    return null;
  }
}

// --- small helpers ---------------------------------------------------

function isMaybeTree(te: adlast.TypeExpr): boolean {
  return (
    te.typeRef.kind === 'reference' &&
    te.typeRef.value.moduleName === 'sys.types' &&
    te.typeRef.value.name === 'Maybe'
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
