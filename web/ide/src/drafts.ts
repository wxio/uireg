// The publish door, 002 section 5, through the service's draft store
// (010 prd section 2). One click runs the whole flow, and each leg is
// a route of the service:
//
//   1. save   — the set becomes a draft named after the manifest:
//               POST ./v1/drafts.json the first time, then
//               PUT ./v1/drafts/{id}/files with the counter it read.
//   2. build  — POST ./v1/drafts/{id}/build with the transformed set,
//               so the result persists under the draft on the service.
//   3. publish— POST ./v1/drafts/{id}/publish: the service packs the
//               draft, posts it to the registry through its own client
//               (the page never holds the release right, 010 prd
//               section 4), and binds the bare key per rendered type.
//
// The flow never throws; every outcome is a state the page draws.

import { buildInputs, type FileSet } from './vfs';
import { readManifest } from './manifest';
import { BUILD_ENTRY, type BuildError } from './build';

/** What the publish door came to. */
export type PublishState =
  | { kind: 'idle' }
  | { kind: 'working'; step: string }
  | { kind: 'published'; name: string; version: string; bindings: number }
  | { kind: 'failed'; message: string };

/** The status region's one line, per state. */
export function publishStatusLine(state: PublishState): string {
  switch (state.kind) {
    case 'idle':
      return 'publishing is the one explicit step; nothing leaves this page until you press it';
    case 'working':
      return `${state.step}…`;
    case 'published':
      return `published ${state.name}@${state.version}; ${state.bindings} ${
        state.bindings === 1 ? 'binding' : 'bindings'
      } written`;
    case 'failed':
      return state.message;
  }
}

/** What GET ./v1/drafts/{id}/files.json answers, the part the flow reads. */
interface WireDraft {
  counter?: number;
}

/** What the draft build route answers, the part the flow reads. */
interface WireDraftBuild {
  errors?: BuildError[];
}

/** What the publish route answers, the part the flow reads. */
interface WirePublished {
  manifest?: { name?: string; version?: string };
  bindings?: unknown[];
}

/** One refusal's sentence: the body where there is one, the status
 * where there is not. */
async function refusal(res: Response): Promise<string> {
  const body = (await res.text()).trim();
  return body !== '' ? body : `the service answered ${res.status}`;
}

/**
 * The whole flow: save, build, publish. `onStep` hears each leg start,
 * so the page can say what is running. The answer is the final state.
 */
export async function publishFlow(
  files: FileSet,
  fetchFn: typeof fetch = fetch,
  onStep: (step: string) => void = () => {},
): Promise<PublishState> {
  const manifest = readManifest(files['uireg.json'] ?? '');
  if (manifest.kind === 'bad') {
    return { kind: 'failed', message: `uireg.json does not parse: ${manifest.message}` };
  }
  const id = manifest.fields.name;
  if (id === '') {
    return { kind: 'failed', message: 'uireg.json names no component; the draft takes its name' };
  }
  const base = `./v1/drafts/${encodeURIComponent(id)}`;
  try {
    // 1. Save: create the draft, or replace its set with the counter
    // the service last answered (last-write-wins; the counter makes a
    // race visible, 010 prd section 2).
    onStep(`saving the draft ${id}`);
    const read = await fetchFn(`${base}/files.json`);
    if (read.ok) {
      const draft = (await read.json()) as WireDraft;
      const put = await fetchFn(`${base}/files`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ counter: draft.counter ?? 0, files }),
      });
      if (!put.ok) {
        return { kind: 'failed', message: await refusal(put) };
      }
    } else if (read.status === 404) {
      const post = await fetchFn('./v1/drafts.json', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, files }),
      });
      if (!post.ok) {
        return { kind: 'failed', message: await refusal(post) };
      }
    } else {
      return { kind: 'failed', message: await refusal(read) };
    }

    // 2. Build, on the draft, so the service holds what it will pack.
    // The Solid transform runs here, as the preview loop's does (001
    // section 3.2).
    onStep('building the draft');
    const { transformFiles } = await import('./transform');
    const transformed = transformFiles(buildInputs(files));
    if (transformed.kind === 'failed') {
      const n = transformed.errors.length;
      return { kind: 'failed', message: `the transform failed: ${n} ${n === 1 ? 'error' : 'errors'}` };
    }
    const build = await fetchFn(`${base}/build`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entry: BUILD_ENTRY, files: transformed.files }),
    });
    if (!build.ok) {
      return { kind: 'failed', message: await refusal(build) };
    }
    const built = (await build.json()) as WireDraftBuild;
    if (built.errors !== undefined && built.errors.length > 0) {
      const n = built.errors.length;
      return { kind: 'failed', message: `the build failed: ${n} ${n === 1 ? 'error' : 'errors'}` };
    }

    // 3. Publish: the one door from the draft store to the immutable
    // store, through the service's client.
    onStep(`publishing ${id}`);
    const pub = await fetchFn(`${base}/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    if (!pub.ok) {
      return { kind: 'failed', message: await refusal(pub) };
    }
    const published = (await pub.json()) as WirePublished;
    return {
      kind: 'published',
      name: published.manifest?.name ?? id,
      version: published.manifest?.version ?? manifest.fields.version,
      bindings: published.bindings?.length ?? 0,
    };
  } catch (e) {
    return { kind: 'failed', message: e instanceof Error ? e.message : String(e) };
  }
}
