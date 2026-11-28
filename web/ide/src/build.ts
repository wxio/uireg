// The edit-to-built loop's client half, 001 section 3: transform the
// virtual file set (src/transform.ts, loaded lazily), POST it to the
// service's /v1/build, and answer one state the page can draw.

import { buildInputs, type FileSet } from './vfs';

/**
 * One defect, located: the one error shape of 001's question 3, shared
 * by the transform, the build route, the editor's squiggles and (in
 * feature 003) the agent. Line and column both count from 1; a defect
 * with no place carries zeros, and the editor shows it unanchored.
 */
export interface BuildError {
  file: string;
  line: number;
  column: number;
  message: string;
}

/** What the loop came to. `failed` is the set's own defects; `unreachable`
 * is the service's — no route, or no answer. */
export type BuildState =
  | { kind: 'idle' }
  | { kind: 'building' }
  | { kind: 'built'; js: string; jsHash: string; css: string; cssHash: string; ms: number }
  | { kind: 'failed'; errors: BuildError[] }
  | { kind: 'unreachable'; message: string };

/** The pause after the last keystroke before the loop runs. */
export const BUILD_DEBOUNCE_MS = 500;

/** The member the bundle starts at, after the transform. */
export const BUILD_ENTRY = 'src/index.js';

/** What POST /v1/build answers on the wire. */
interface WireBuildResponse {
  js?: string;
  jsHash?: string;
  css?: string;
  cssHash?: string;
  errors?: BuildError[];
}

/**
 * One run of the loop: transform, POST, decode. It never throws; every
 * outcome is a state. `ms` is the whole loop as the page felt it, from
 * call to decoded answer.
 */
export async function buildFileSet(
  files: FileSet,
  fetchFn: typeof fetch = fetch,
): Promise<BuildState> {
  const started = performance.now();
  const { transformFiles } = await import('./transform');
  const transformed = transformFiles(buildInputs(files));
  if (transformed.kind === 'failed') {
    return { kind: 'failed', errors: transformed.errors };
  }
  try {
    const res = await fetchFn('./v1/build', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entry: BUILD_ENTRY, files: transformed.files }),
    });
    if (!res.ok) {
      const body = (await res.text()).trim();
      return {
        kind: 'unreachable',
        message: body !== '' ? body : `the service answered ${res.status}`,
      };
    }
    const data = (await res.json()) as WireBuildResponse;
    if (data.errors !== undefined && data.errors.length > 0) {
      return { kind: 'failed', errors: data.errors };
    }
    return {
      kind: 'built',
      js: data.js ?? '',
      jsHash: data.jsHash ?? '',
      css: data.css ?? '',
      cssHash: data.cssHash ?? '',
      ms: Math.round(performance.now() - started),
    };
  } catch (e) {
    return { kind: 'unreachable', message: e instanceof Error ? e.message : String(e) };
  }
}
