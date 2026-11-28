// Pure TypeScript ADL compiler entry point (`@uireg/adl-ui/compiler`).
//
// Zero external dependencies and zero framework imports. Compiles ADL source
// text into `sys.adlast.Module` maps matching `adlc ast --combined-output`.

import type { ModuleMap } from '../model/ast';
import { modulesToJson } from '../model/astJson';
import { CompileError, formatCompileError, type SourcePos } from './lexer';
import { parseAdl, type ParsedModule } from './parser';
import { PRIMITIVE_ARITY, resolveModules } from './resolve';
import {
  COMMON_UI_MODULE_NAME,
  SYS_ANNOTATIONS_MODULE_NAME,
  SYS_TYPES_MODULE_NAME,
  bundledStdlib,
  commonUiModule,
  sysAnnotationsModule,
  sysTypesModule,
} from './stdlib';

/** Extra library modules supplied as ADL source text(s) or a precompiled `ModuleMap`. */
export type ExtraModules = string | readonly string[] | ModuleMap;

/** Options for `compileAdl` and `makeCompileFn`. */
export interface CompileOptions {
  /**
   * Extra library modules available for import or qualified reference.
   * Layered over the bundled `sys.types`, `sys.annotations`, and `common.ui`
   * modules. A module declared in the user's `source` overrides both.
   */
  modules?: ExtraModules;
}

/** Result of a synchronous `compileAdl` call. */
export type CompileResult =
  | { readonly ok: true; readonly modules: ModuleMap; readonly requested: string[] }
  | { readonly ok: false; readonly error: string };

/** Output of a successful `CompileFn` call, matching `AdlSourceEditor`'s contract. */
export interface Compiled {
  /** The combined AST as JSON. */
  ast: string;
  /** The combined AST as `sys.adlast.Module` values. */
  modules: ModuleMap;
  /** The modules declared in the user's source text. */
  requested: string[];
}

/** Answer returned by a `CompileFn`, matching `AdlSourceEditor`'s contract. */
export type CompileAnswer = { ok: true; compiled: Compiled } | { ok: false; error: string };

/** Async compiler callback matching `AdlSourceEditor`'s `CompileFn` prop. */
export type CompileFn = (source: string) => Promise<CompileAnswer>;

/**
 * Compile ADL source text synchronously into a combined `ModuleMap`.
 *
 * Never throws on user text: lexical, syntax, and semantic errors return
 * `{ ok: false, error: "<line>:<col>: <message>" }`.
 */
export function compileAdl(source: string, opts?: CompileOptions): CompileResult {
  try {
    const libraryModules: ModuleMap = bundledStdlib();
    const extraParsedModules: ParsedModule[] = [];

    if (opts?.modules !== undefined) {
      const extra = opts.modules;
      if (typeof extra === 'string') {
        if (extra.trim() !== '') {
          extraParsedModules.push(...parseAdl(extra));
        }
      } else if (Array.isArray(extra)) {
        for (const text of extra) {
          if (text.trim() !== '') {
            extraParsedModules.push(...parseAdl(text));
          }
        }
      } else {
        Object.assign(libraryModules, extra);
      }
    }

    const parsed = parseAdl(source);
    const { modules, requested } = resolveModules(parsed, {
      libraryModules,
      extraParsedModules,
    });
    return { ok: true, modules, requested };
  } catch (err: unknown) {
    if (err instanceof CompileError) {
      return { ok: false, error: err.message };
    }
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Build an async `CompileFn` compatible with `AdlSourceEditor`.
 */
export function makeCompileFn(opts?: CompileOptions): CompileFn {
  return async (source: string): Promise<CompileAnswer> => {
    const result = compileAdl(source, opts);
    if (!result.ok) {
      return { ok: false, error: result.error };
    }
    return {
      ok: true,
      compiled: {
        ast: JSON.stringify(modulesToJson(result.modules)),
        modules: result.modules,
        requested: result.requested,
      },
    };
  };
}

export {
  COMMON_UI_MODULE_NAME,
  CompileError,
  PRIMITIVE_ARITY,
  SYS_ANNOTATIONS_MODULE_NAME,
  SYS_TYPES_MODULE_NAME,
  bundledStdlib,
  commonUiModule,
  formatCompileError,
  sysAnnotationsModule,
  sysTypesModule,
  type SourcePos,
};
