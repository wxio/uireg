// The publish flow at the logic level: save (create or replace with
// the counter), build on the draft, publish — and every refusal a
// state, never a throw. The file set here is plain JavaScript, so the
// transform passes it through and the test stays fast.

import { describe, expect, it } from 'vitest';
import { publishFlow, publishStatusLine } from '../src/drafts';
import type { FileSet } from '../src/vfs';

const manifest = JSON.stringify({
  name: 'ui_hello.Hello',
  version: '0.1.0',
  summary: 's',
  api: '1',
  renders: [{ moduleName: 'ui_hello', name: 'Hello' }],
  keys: ['hello'],
  peers: [],
});

const files: FileSet = {
  'src/index.js': 'export default 1;',
  'uireg.json': manifest,
};

/** One recorded call: the method, the path, and the decoded body. */
interface Call {
  method: string;
  path: string;
  body: unknown;
}

/** A stub service over the draft routes. `exists` says the draft is
 * already there; `answers` overrides a route's response by suffix. */
function stubFetch(
  exists: boolean,
  answers: Record<string, Response | (() => Response)> = {},
): { fetchFn: typeof fetch; calls: Call[] } {
  const calls: Call[] = [];
  const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input);
    const method = init?.method ?? 'GET';
    calls.push({
      method,
      path,
      body: typeof init?.body === 'string' && init.body !== '' ? JSON.parse(init.body) : null,
    });
    for (const [suffix, answer] of Object.entries(answers)) {
      if (path.endsWith(suffix)) {
        return typeof answer === 'function' ? answer() : answer.clone();
      }
    }
    if (path.endsWith('/files.json')) {
      return exists
        ? Response.json({ id: 'ui_hello.Hello', counter: 4, files: {} })
        : new Response('the draft "ui_hello.Hello" is not here', { status: 404 });
    }
    if (path.endsWith('/v1/drafts.json') && method === 'POST') {
      return Response.json({ id: 'ui_hello.Hello', counter: 1 }, { status: 201 });
    }
    if (path.endsWith('/files') && method === 'PUT') {
      return Response.json({ counter: 5, stale: false });
    }
    if (path.endsWith('/build')) {
      return Response.json({ js: 'export default 1;', jsHash: 'x', css: '', cssHash: '' });
    }
    if (path.endsWith('/publish')) {
      return Response.json({
        manifest: { name: 'ui_hello.Hello', version: '0.1.0' },
        bindings: [{}, {}],
      });
    }
    return new Response('nothing here', { status: 404 });
  }) as typeof fetch;
  return { fetchFn, calls };
}

describe('the publish flow', () => {
  it('creates the draft the first time, then builds and publishes', async () => {
    const { fetchFn, calls } = stubFetch(false);
    const steps: string[] = [];
    const state = await publishFlow(files, fetchFn, (s) => steps.push(s));
    expect(state).toEqual({
      kind: 'published',
      name: 'ui_hello.Hello',
      version: '0.1.0',
      bindings: 2,
    });
    const methods = calls.map((c) => `${c.method} ${c.path.split('/v1/')[1]}`);
    expect(methods).toEqual([
      'GET drafts/ui_hello.Hello/files.json',
      'POST drafts.json',
      'POST drafts/ui_hello.Hello/build',
      'POST drafts/ui_hello.Hello/publish',
    ]);
    // The create carried the whole set, and the build the transformed
    // one — the manifest and the ADL stay out of the bundle's input.
    const create = calls[1].body as { id: string; files: FileSet };
    expect(create.id).toBe('ui_hello.Hello');
    expect(create.files['uireg.json']).toBe(manifest);
    const build = calls[2].body as { entry: string; files: FileSet };
    expect(build.entry).toBe('src/index.js');
    expect(build.files['uireg.json']).toBeUndefined();
    expect(steps.length).toBe(3);
  });

  it('replaces an existing draft with the counter it read', async () => {
    const { fetchFn, calls } = stubFetch(true);
    const state = await publishFlow(files, fetchFn);
    expect(state.kind).toBe('published');
    const put = calls.find((c) => c.method === 'PUT');
    expect(put).toBeDefined();
    expect((put?.body as { counter: number }).counter).toBe(4);
  });

  it('stops on a failed build and says how many errors', async () => {
    const { fetchFn, calls } = stubFetch(true, {
      '/build': Response.json({
        errors: [{ file: 'src/index.js', line: 1, column: 1, message: 'broken' }],
      }),
    });
    const state = await publishFlow(files, fetchFn);
    expect(state).toEqual({ kind: 'failed', message: 'the build failed: 1 error' });
    expect(calls.some((c) => c.path.endsWith('/publish'))).toBe(false);
  });

  it("answers the registry's own refusal on a publish it refused", async () => {
    const { fetchFn } = stubFetch(true, {
      '/publish': new Response('ui_hello.Hello 0.1.0 is already published', { status: 409 }),
    });
    const state = await publishFlow(files, fetchFn);
    expect(state).toEqual({
      kind: 'failed',
      message: 'ui_hello.Hello 0.1.0 is already published',
    });
  });

  it('refuses a manifest that does not parse, before any call', async () => {
    const { fetchFn, calls } = stubFetch(true);
    const state = await publishFlow({ 'uireg.json': '{ broken' }, fetchFn);
    expect(state.kind).toBe('failed');
    expect(calls).toHaveLength(0);
  });

  it('never throws: a service that is down is a failed state', async () => {
    const down = (async () => {
      throw new Error('connection refused');
    }) as unknown as typeof fetch;
    const state = await publishFlow(files, down);
    expect(state).toEqual({ kind: 'failed', message: 'connection refused' });
  });
});

describe('the publish status line', () => {
  it('says each state in one line', () => {
    expect(publishStatusLine({ kind: 'idle' })).toContain('explicit');
    expect(publishStatusLine({ kind: 'working', step: 'publishing ui_hello.Hello' })).toBe(
      'publishing ui_hello.Hello…',
    );
    expect(
      publishStatusLine({ kind: 'published', name: 'a.B', version: '1.0.0', bindings: 2 }),
    ).toBe('published a.B@1.0.0; 2 bindings written');
    expect(publishStatusLine({ kind: 'failed', message: 'no' })).toBe('no');
  });
});
