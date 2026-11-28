// The Solid transform, client-side: `@babel/standalone` plus
// `babel-preset-solid`, the first rung of 001 section 3.2's order to
// try — the official Solid playground's shape. The page transforms
// each source to plain JavaScript, then POSTs the set to /v1/build,
// where esbuild (in the binary) bundles it.
//
// The transform is deterministic: the same text answers the same
// JavaScript, so the route behind it can answer byte-stable output —
// 001's question 1.
//
// A defect found here is answered in the build's one error shape
// (file, line, column, message; both counts 1-based), so a Babel
// syntax error and an esbuild error draw the same squiggle.
//
// This module is loaded lazily (build.ts dynamic-imports it): Babel
// standalone is megabytes, and the page shell must not wait for it.
// scripts/make-go-fixture.mjs imports it under Node too, so everything
// here is erasable TypeScript.

import * as BabelNamespace from '@babel/standalone';
import solidPreset from 'babel-preset-solid';

import type { BuildError } from './build';
import type { FileSet } from './vfs';

// Node's CommonJS interop can hang the module on `default`; Vite and
// the browser answer the namespace itself. Take whichever carries
// `transform`.
const Babel =
  typeof BabelNamespace.transform === 'function'
    ? BabelNamespace
    : (BabelNamespace as unknown as { default: typeof BabelNamespace }).default;

/** What a transform came to: the set with each source compiled, or the
 * defects in the build's one error shape. */
export type TransformResult =
  | { kind: 'ok'; files: FileSet }
  | { kind: 'failed'; errors: BuildError[] };

/** A source the transform compiles; everything else passes through. */
function isSource(path: string): boolean {
  return path.endsWith('.tsx') || path.endsWith('.jsx') || path.endsWith('.ts');
}

/** The compiled name: the source's path with a .js extension. */
function compiledName(path: string): string {
  return path.replace(/\.(tsx|jsx|ts)$/, '.js');
}

/**
 * Compiles every source in the set and passes the rest through. Babel
 * applies presets last-first, so the TypeScript preset strips types
 * (and the type-only `@host/adl-ui` imports with them) before the
 * Solid preset compiles the JSX.
 */
export function transformFiles(files: FileSet): TransformResult {
  const out: FileSet = {};
  const errors: BuildError[] = [];
  for (const [path, text] of Object.entries(files)) {
    if (!isSource(path)) {
      out[path] = text;
      continue;
    }
    try {
      const result = Babel.transform(text, {
        filename: path,
        presets: [
          [solidPreset, { generate: 'dom', hydratable: false }],
          'typescript',
        ],
      });
      out[compiledName(path)] = result?.code ?? '';
    } catch (e) {
      errors.push(babelError(path, e));
    }
  }
  if (errors.length > 0) return { kind: 'failed', errors };
  return { kind: 'ok', files: out };
}

/**
 * One Babel defect in the build's error shape. Babel's `loc` counts
 * the line from 1 and the column from 0; the shape counts both from 1.
 * The message is cut at its first newline: the rest is Babel's code
 * frame, and the editor draws its own.
 */
function babelError(path: string, e: unknown): BuildError {
  const err = e as { message?: unknown; loc?: { line?: unknown; column?: unknown } };
  const message = typeof err.message === 'string' ? err.message : String(e);
  const line = typeof err.loc?.line === 'number' ? err.loc.line : 0;
  const column = typeof err.loc?.column === 'number' ? err.loc.column + 1 : 0;
  return {
    file: path,
    line,
    column,
    message: message.split('\n', 1)[0] ?? message,
  };
}
