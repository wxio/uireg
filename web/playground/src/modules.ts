// In-memory module workspace state for the playground.
//
// Holds the three built-in samples beside user-created ADL modules.
// Each module tracks its current source text and chosen declaration so
// switching modules preserves edits and declaration selection.

import { samples } from './samples';

/** One module entry shown in the playground's module picker. */
export interface SourceModule {
  /** Stable identifier used to key per-module CodeMirror EditorState. */
  readonly id: string;
  /** Label shown in the module picker. */
  readonly title: string;
  /** Current editable ADL text of the module. */
  readonly source: string;
  /** Seeded source for built-in samples (used by Reset), or null for custom modules. */
  readonly originalSource: string | null;
  /** Default declaration for built-in samples, or null for custom modules. */
  readonly defaultDecl: string | null;
  /** Last selected renderable declaration ("module.Name"), or null. */
  readonly decl: string | null;
  /** True for the three bundled samples; false for user-created modules. */
  readonly builtIn: boolean;
}

const MODULE_SEGMENT_RE = /^[a-zA-Z][a-zA-Z0-9_]*$/;

const ADL_RESERVED_WORDS: ReadonlySet<string> = new Set([
  'module',
  'import',
  'struct',
  'union',
  'type',
  'newtype',
  'annotation',
  'true',
  'false',
  'null',
]);

/** Seed the workspace with the three built-in playground samples. */
export function initialModules(): SourceModule[] {
  return samples.map((s, index) => ({
    id: `sample:${index}`,
    title: s.title,
    source: s.source,
    originalSource: s.source,
    defaultDecl: s.decl,
    decl: s.decl,
    builtIn: true,
  }));
}

/**
 * Validate an ADL scoped module name (`a` or `a.b.c`).
 *
 * Each dot-separated segment must start with an ASCII letter, contain
 * only ASCII letters, digits, or underscores, and must not be an ADL
 * keyword or boolean/null literal.
 */
export function isValidModuleName(name: string): boolean {
  if (name.length === 0) {
    return false;
  }
  const segments = name.split('.');
  for (const seg of segments) {
    if (!MODULE_SEGMENT_RE.test(seg) || ADL_RESERVED_WORDS.has(seg)) {
      return false;
    }
  }
  return true;
}

/**
 * Return trimmed `preferred` when non-empty, or generate the next
 * unused default name (`custom`, `custom2`, `custom3`, ...).
 */
export function nextModuleName(
  existing: readonly SourceModule[],
  preferred?: string,
): string {
  const trimmed = preferred?.trim() ?? '';
  if (trimmed.length > 0) {
    return trimmed;
  }
  const taken = new Set<string>();
  for (const mod of existing) {
    taken.add(mod.id);
    taken.add(mod.title);
  }
  if (!taken.has('custom') && !taken.has('custom:custom')) {
    return 'custom';
  }
  let n = 2;
  while (taken.has(`custom${n}`) || taken.has(`custom:custom${n}`)) {
    n += 1;
  }
  return `custom${n}`;
}

/** Build a minimal, immediately compilable ADL module skeleton. */
export function starterModuleSource(moduleName: string): string {
  return [
    `module ${moduleName} {`,
    '',
    'struct Item {',
    '  String name;',
    '  Int32 count = 0;',
    '};',
    '',
    '};',
    '',
  ].join('\n');
}

function uniqueCustomId(existing: readonly SourceModule[], moduleName: string): string {
  const used = new Set(existing.map((m) => m.id));
  const base = `custom:${moduleName}`;
  if (!used.has(base)) {
    return base;
  }
  let n = 2;
  while (used.has(`${base}-${n}`)) {
    n += 1;
  }
  return `${base}-${n}`;
}

/**
 * Append a new custom ADL module with a starter struct skeleton.
 * Throws if the resolved module name is not a valid ADL module name.
 */
export function createCustomModule(
  existing: readonly SourceModule[],
  preferred?: string,
): { modules: SourceModule[]; created: SourceModule } {
  const name = nextModuleName(existing, preferred);
  if (!isValidModuleName(name)) {
    throw new Error(`invalid ADL module name: ${name}`);
  }
  const created: SourceModule = {
    id: uniqueCustomId(existing, name),
    title: name,
    source: starterModuleSource(name),
    originalSource: null,
    defaultDecl: null,
    decl: `${name}.Item`,
    builtIn: false,
  };
  return {
    modules: [...existing, created],
    created,
  };
}

/** Return a new module list with `source` updated for `id`. */
export function updateModuleSource(
  existing: readonly SourceModule[],
  id: string,
  source: string,
): SourceModule[] {
  return existing.map((m) => (m.id === id ? { ...m, source } : m));
}

/** Return a new module list with the chosen declaration updated for `id`. */
export function updateModuleDecl(
  existing: readonly SourceModule[],
  id: string,
  decl: string | null,
): SourceModule[] {
  return existing.map((m) => (m.id === id ? { ...m, decl } : m));
}

/** Restore a built-in sample's original source and default declaration. */
export function resetBuiltInModule(
  existing: readonly SourceModule[],
  id: string,
): SourceModule[] {
  return existing.map((m) => {
    if (m.id !== id || !m.builtIn || m.originalSource === null) {
      return m;
    }
    return {
      ...m,
      source: m.originalSource,
      decl: m.defaultDecl,
    };
  });
}

/**
 * Remove a custom module and return the adjacent module id to select.
 * Built-in samples and unknown ids are left untouched.
 */
export function deleteCustomModule(
  existing: readonly SourceModule[],
  id: string,
): { modules: SourceModule[]; nextActiveId: string | null } {
  const idx = existing.findIndex((m) => m.id === id);
  if (idx === -1 || existing[idx].builtIn) {
    return {
      modules: [...existing],
      nextActiveId: idx === -1 ? (existing[0]?.id ?? null) : existing[idx].id,
    };
  }
  const next = [...existing.slice(0, idx), ...existing.slice(idx + 1)];
  const nextActiveId = next.length === 0 ? null : next[Math.min(idx, next.length - 1)].id;
  return {
    modules: next,
    nextActiveId,
  };
}

/** Report whether a built-in sample's source differs from its seeded original. */
export function isModifiedSample(mod: SourceModule | undefined): boolean {
  return (
    mod !== undefined &&
    mod.builtIn &&
    mod.originalSource !== null &&
    mod.source !== mod.originalSource
  );
}
