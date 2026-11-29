import { describe, expect, it, vi } from 'vitest';
import {
  MAX_STACK_CHARS,
  MAX_STEPS,
  createRecorder,
  truncateStack,
  type FeedbackRecording,
  type PlaygroundSnapshot,
  type StateChange,
} from '../src/feedback/recording';
import {
  MAX_SLUG_LEN,
  READING_LIST,
  promptLine,
  renderReport,
  reportBaseName,
  serializeRecording,
  slug,
} from '../src/feedback/report';
import {
  FEEDBACK_PART_URL,
  FEEDBACK_URL,
  NotSavedError,
  RECORDING_FILE,
  downloadFeedback,
  saveFeedback,
  shotFiles,
  type CapturedShot,
} from '../src/feedback/reportSink';

function makeSnapshot(overrides: Partial<PlaygroundSnapshot> = {}): PlaygroundSnapshot {
  return {
    url: 'http://127.0.0.1:8080/',
    registry: 'http://127.0.0.1:8099',
    userAgent: 'Vitest/jsdom',
    viewport: { width: 1280, height: 800 },
    activeModuleId: 'sample:0',
    activeDecl: 'demo.Order',
    compile: { kind: 'compiled', decls: ['demo.Order', 'demo.LineItem'] },
    formKind: 'form',
    formValue: { kind: 'valid', json: { id: 'ord-1', total: 42 } },
    loaded: [
      {
        typeName: 'demo.Order',
        component: 'order-card',
        version: '0.1.0',
        store: 'local',
      },
    ],
    refusals: [],
    modules: [
      {
        id: 'sample:0',
        title: 'demo.Order',
        builtIn: true,
        decl: 'demo.Order',
        source: 'module demo {\nstruct Order { String id; };\n};\n',
      },
    ],
    ...overrides,
  };
}

function makeShot(overrides: Partial<CapturedShot> = {}): CapturedShot {
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return {
    id: 'shot-1',
    at: 1200,
    mode: 'dom',
    width: 1280,
    height: 800,
    scale: 2,
    png: new Blob([pngBytes], { type: 'image/png' }),
    caption: 'Form shows broken alignment',
    ...overrides,
  };
}

function assertAlignedMarkdownTables(md: string): void {
  const lines = md.split('\n');
  let i = 0;
  let tableCount = 0;
  while (i < lines.length) {
    if (!lines[i].startsWith('|')) {
      i += 1;
      continue;
    }
    const block: string[] = [];
    while (i < lines.length && lines[i].startsWith('|')) {
      block.push(lines[i]);
      i += 1;
    }
    expect(block.length).toBeGreaterThanOrEqual(2);
    tableCount += 1;
    const expectedLen = block[0].length;
    const pipePositions = [...block[0]]
      .map((ch, idx) => (ch === '|' ? idx : -1))
      .filter((idx) => idx >= 0);
    for (const row of block) {
      expect(row.length).toBe(expectedLen);
      const rowPipes = [...row]
        .map((ch, idx) => (ch === '|' ? idx : -1))
        .filter((idx) => idx >= 0);
      expect(rowPipes).toEqual(pipePositions);
    }
  }
  expect(tableCount).toBeGreaterThan(0);
}

describe('feedback/recording', () => {
  it('records all 11 state-change kinds with monotonic timestamps', () => {
    let clock = 1000;
    const rec = createRecorder(makeSnapshot(), {
      nowMs: () => clock,
      recordedAt: new Date('2026-11-29T03:04:05.000Z'),
    });

    const changes: StateChange[] = [
      { kind: 'module-create', id: 'custom:acme', title: 'acme', decl: 'acme.Item' },
      { kind: 'module-select', fromId: 'sample:0', toId: 'custom:acme', title: 'acme' },
      { kind: 'source-edit', moduleId: 'custom:acme', chars: 120, lines: 8 },
      { kind: 'compile', moduleId: 'custom:acme', outcome: 'failed', message: '3:1: syntax error' },
      { kind: 'compile', moduleId: 'custom:acme', outcome: 'compiled', decls: ['acme.Item'] },
      { kind: 'decl-select', moduleId: 'custom:acme', from: 'acme.Item', to: 'acme.Order' },
      { kind: 'form-value', status: 'invalid', errorCount: 1, errors: ['count must be >= 0'] },
      { kind: 'form-value', status: 'valid', summary: '{"name":"widget"}' },
      {
        kind: 'registry-load',
        registry: 'http://127.0.0.1:8099',
        types: ['acme.Item'],
        rendererKeys: ['badge'],
        loaded: [],
        refusals: ['acme.Item: digest mismatch'],
      },
      { kind: 'screenshot', index: 1, mode: 'dom', width: 1280, height: 800 },
      { kind: 'module-reset', id: 'sample:0', title: 'demo.Order' },
      { kind: 'module-delete', id: 'custom:acme', title: 'acme', nextId: 'sample:0' },
      {
        kind: 'fault',
        source: 'unhandledrejection',
        message: 'boom',
        stack: 'Error: boom\n  at app.ts:1:1',
      },
    ];

    for (const change of changes) {
      clock += 50;
      expect(rec.record(change)).toBe(true);
    }

    expect(rec.stepCount()).toBe(changes.length);
    expect(rec.elapsedMs()).toBe(changes.length * 50);

    const out = rec.finish(makeSnapshot({ activeDecl: 'demo.LineItem' }));
    expect(out.format).toBe(1);
    expect(out.recorded).toBe('2026-11-29T03:04:05.000Z');
    expect(out.steps.length).toBe(changes.length);
    expect(out.steps[0].at).toBe(50);
    expect(out.steps[out.steps.length - 1].at).toBe(changes.length * 50);
    expect(out.ending?.activeDecl).toBe('demo.LineItem');
    expect(out.gaps).toEqual([]);
    expect(rec.isPaused()).toBe(true);
  });

  it('ignores events while paused and resumes cleanly', () => {
    let clock = 0;
    const rec = createRecorder(makeSnapshot(), { nowMs: () => clock });

    expect(rec.isPaused()).toBe(false);
    clock = 10;
    expect(rec.record({ kind: 'source-edit', moduleId: 'sample:0', chars: 10, lines: 1 })).toBe(
      true,
    );

    rec.pause();
    expect(rec.isPaused()).toBe(true);
    clock = 20;
    expect(rec.record({ kind: 'source-edit', moduleId: 'sample:0', chars: 20, lines: 2 })).toBe(
      false,
    );
    expect(rec.stepCount()).toBe(1);

    rec.resume();
    expect(rec.isPaused()).toBe(false);
    clock = 30;
    expect(rec.record({ kind: 'source-edit', moduleId: 'sample:0', chars: 30, lines: 3 })).toBe(
      true,
    );
    expect(rec.stepCount()).toBe(2);
    expect(rec.snapshot().steps.map((s) => s.at)).toEqual([10, 30]);
  });

  it('enforces the 2,000-step cap and logs one gap line', () => {
    let clock = 0;
    const rec = createRecorder(makeSnapshot(), { nowMs: () => clock });

    for (let i = 0; i < MAX_STEPS; i += 1) {
      clock = i;
      expect(rec.record({ kind: 'source-edit', moduleId: 'sample:0', chars: i, lines: 1 })).toBe(
        true,
      );
    }
    expect(rec.stepCount()).toBe(MAX_STEPS);

    // Extra events after the cap are dropped and record only one gap entry.
    expect(rec.record({ kind: 'source-edit', moduleId: 'sample:0', chars: 9999, lines: 1 })).toBe(
      false,
    );
    expect(rec.record({ kind: 'source-edit', moduleId: 'sample:0', chars: 9999, lines: 1 })).toBe(
      false,
    );

    const out = rec.snapshot();
    expect(out.steps.length).toBe(MAX_STEPS);
    expect(out.gaps.length).toBe(1);
    expect(out.gaps[0]).toContain('2000');
  });

  it('truncates fault stack traces to MAX_STACK_CHARS (8192)', () => {
    const rec = createRecorder(makeSnapshot(), { nowMs: () => 5 });
    const hugeStack = 'at fn (file.ts:1:1)\n'.repeat(1000);
    expect(hugeStack.length).toBeGreaterThan(MAX_STACK_CHARS);

    rec.record({
      kind: 'fault',
      source: 'error',
      message: 'stack overflow',
      stack: hugeStack,
    });

    const step = rec.snapshot().steps[0];
    expect(step.change.kind).toBe('fault');
    if (step.change.kind === 'fault') {
      expect(step.change.stack).toBeDefined();
      expect(step.change.stack!.length).toBeLessThanOrEqual(MAX_STACK_CHARS);
      expect(step.change.stack).toContain('truncated');
    }

    expect(truncateStack('short', 100)).toBe('short');
    expect(truncateStack('abcdefghij', 4)).toBe('abcd');
  });

  it('ignores blank gaps and keeps snapshot copies isolated', () => {
    const rec = createRecorder(makeSnapshot(), { nowMs: () => 0 });
    rec.addGap('   ');
    rec.addGap('window capture was cancelled');
    const first = rec.snapshot();
    rec.addGap('second gap');
    expect(first.gaps).toEqual(['window capture was cancelled']);
    expect(rec.snapshot().gaps).toEqual(['window capture was cancelled', 'second gap']);
  });
});

describe('feedback/report', () => {
  it('matches Go backend slug rules and formats base names in local time', () => {
    expect(slug('Broken Form | Decl Picker!!')).toBe('broken-form-decl-picker');
    expect(slug('   ---   ')).toBe('feedback');
    expect(slug('')).toBe('feedback');

    const long = 'a'.repeat(39) + '---' + 'bbb';
    const result = slug(long);
    expect(result.length).toBeLessThanOrEqual(MAX_SLUG_LEN);
    expect(result.endsWith('-')).toBe(false);
    expect(result).toBe('a'.repeat(39));

    const at = new Date(2026, 10, 29, 7, 5); // 2026-11-29 07:05 local time
    expect(reportBaseName('Date widget off by one', at)).toBe(
      '20261129-0705__date-widget-off-by-one',
    );
  });

  it('produces kind-specific prompt lines', () => {
    expect(promptLine('bug', '.bugreports/r/report.md')).toContain('bug');
    expect(promptLine('idea', '.bugreports/r/report.md')).toContain('idea');
    expect(promptLine('question', '.bugreports/r/report.md')).toContain('question');
    expect(promptLine('bug', '.bugreports/r/report.md')).toContain('.bugreports/r/report.md');
  });

  it('renders aligned Markdown tables, screenshots, edits, backtick-safe fences, faults, and gaps', () => {
    let clock = 0;
    const opening = makeSnapshot({
      modules: [
        {
          id: 'sample:0',
          title: 'demo | pipe',
          builtIn: true,
          decl: 'demo.Order',
          source: '/// Doc with ```triple``` ticks\nmodule demo { struct Order { String s; }; };\n',
        },
      ],
    });
    const rec = createRecorder(opening, {
      nowMs: () => clock,
      recordedAt: new Date('2026-11-29T03:00:00.000Z'),
    });
    clock = 120;
    rec.record({ kind: 'source-edit', moduleId: 'sample:0', chars: 80, lines: 2 });
    clock = 250;
    rec.record({
      kind: 'compile',
      moduleId: 'sample:0',
      outcome: 'failed',
      message: '1:5: unexpected | token',
    });
    clock = 400;
    rec.record({
      kind: 'fault',
      source: 'error',
      message: 'TypeError: cannot read',
      stack: 'line1\n````nested````\nline2',
    });
    rec.addGap('window capture unavailable on plain HTTP');

    const recording: FeedbackRecording = rec.finish(
      makeSnapshot({
        formKind: 'failed',
        formValue: { kind: 'invalid', errors: ['field x is required'] },
        refusals: ['demo.Order: hash mismatch'],
      }),
    );

    const md = renderReport({
      title: 'Pipe | in title',
      kind: 'bug',
      description: 'Editing the field triggers an error.',
      recording,
      screenshots: [
        {
          mode: 'dom',
          caption: '  Before clicking submit  ',
          link: 'shot-1-edited.png',
          original: 'shot-1.png',
          texts: ['Wrong label', 'Missing border'],
        },
      ],
    });

    assertAlignedMarkdownTables(md);
    expect(md).toContain('# Pipe | in title');
    expect(md).toContain('demo ¦ pipe');
    expect(md).toContain('unexpected ¦ token');
    expect(md).toContain('## What the user says');
    expect(md).toContain('Editing the field triggers an error.');
    expect(md).toContain('## Screenshots');
    expect(md).toContain('![Before clicking submit](shot-1-edited.png)');
    expect(md).toContain('On the screenshot: "Wrong label", "Missing border"');
    expect(md).toContain('Original capture: [shot-1.png](shot-1.png)');
    expect(md).toContain('````adl');
    expect(md).toContain('`````text');
    expect(md).toContain('## Faults');
    expect(md).toContain('## Gaps');
    expect(md).toContain('- window capture unavailable on plain HTTP');
    expect(md).toContain('## Reading list');
    for (const file of READING_LIST) {
      expect(md).toContain(`\`${file}\``);
    }

    const json = serializeRecording(recording);
    expect(json.endsWith('\n')).toBe(true);
    expect(JSON.parse(json).format).toBe(1);
  });
});

describe('feedback/reportSink', () => {
  it('plans filenames for unedited and edited shots', () => {
    const editedBlob = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], {
      type: 'image/png',
    });
    const plans = shotFiles([
      makeShot({ id: 'a' }),
      makeShot({ id: 'b', editedPng: editedBlob }),
    ]);
    expect(plans).toEqual([
      { link: 'shot-1.png' },
      { link: 'shot-2-edited.png', original: 'shot-2.png' },
    ]);
  });

  it('posts report.md and all parts on the happy path', async () => {
    const rec = createRecorder(makeSnapshot(), { nowMs: () => 0 });
    const recording = rec.finish(makeSnapshot());
    const editedBlob = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], {
      type: 'image/png',
    });
    const shots = [
      makeShot({ id: 's1', caption: 'First shot' }),
      makeShot({
        id: 's2',
        caption: 'Second shot',
        edit: { marks: [{ kind: 'text', at: { x: 10, y: 10 }, text: 'Look here' }] },
        editedPng: editedBlob,
      }),
    ];

    const calls: Array<{ url: string; method?: string; contentType: string | null; body: BodyInit | null | undefined }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      calls.push({
        url,
        method: init?.method,
        contentType: headers.get('content-type'),
        body: init?.body,
      });
      if (url === FEEDBACK_URL) {
        return new Response(
          JSON.stringify({
            name: '20261129-1400__form-glitch',
            path: '.bugreports/20261129-1400__form-glitch/report.md',
            parts: '.bugreports/20261129-1400__form-glitch',
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ path: '.bugreports/20261129-1400__form-glitch/ok' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const saved = await saveFeedback(
      {
        title: 'Form glitch',
        kind: 'bug',
        description: 'See screenshots.',
        recording,
        shots,
      },
      { fetch: fetchMock as unknown as typeof fetch },
    );

    expect(saved).toEqual({
      where: 'server',
      name: '20261129-1400__form-glitch',
      path: '.bugreports/20261129-1400__form-glitch/report.md',
      parts: '.bugreports/20261129-1400__form-glitch',
      shots: 2,
    });

    expect(calls.length).toBe(5);
    expect(calls[0].url).toBe(FEEDBACK_URL);
    const reqBody = JSON.parse(String(calls[0].body)) as {
      title: string;
      kind: string;
      markdown: string;
      partNames: string[];
    };
    expect(reqBody.title).toBe('Form glitch');
    expect(reqBody.kind).toBe('bug');
    expect(reqBody.partNames).toEqual([
      RECORDING_FILE,
      'shot-1.png',
      'shot-2.png',
      'shot-2-edited.png',
    ]);
    expect(reqBody.markdown).toContain('shot-2-edited.png');
    expect(reqBody.markdown).toContain('On the screenshot: "Look here"');

    const partUrls = calls.slice(1).map((c) => c.url);
    expect(partUrls).toEqual([
      `${FEEDBACK_PART_URL}?report=20261129-1400__form-glitch&name=recording.json`,
      `${FEEDBACK_PART_URL}?report=20261129-1400__form-glitch&name=shot-1.png`,
      `${FEEDBACK_PART_URL}?report=20261129-1400__form-glitch&name=shot-2.png`,
      `${FEEDBACK_PART_URL}?report=20261129-1400__form-glitch&name=shot-2-edited.png`,
    ]);
  });

  it('collects partial part upload failures in notSent without discarding the saved report', async () => {
    const rec = createRecorder(makeSnapshot(), { nowMs: () => 0 });
    const recording = rec.finish(makeSnapshot());
    const shots = [makeShot({ id: 's1' })];

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === FEEDBACK_URL) {
        return new Response(
          JSON.stringify({
            name: '20261129-1400__partial',
            path: '.bugreports/20261129-1400__partial/report.md',
            parts: '.bugreports/20261129-1400__partial',
          }),
          { status: 201 },
        );
      }
      if (url.includes('name=shot-1.png')) {
        return new Response('PNG part lacks valid PNG signature', { status: 400 });
      }
      return new Response(JSON.stringify({ path: 'ok' }), { status: 201 });
    });

    const saved = await saveFeedback(
      {
        title: 'Partial',
        kind: 'bug',
        description: 'Part failed',
        recording,
        shots,
      },
      { fetch: fetchMock as unknown as typeof fetch },
    );

    expect(saved.where).toBe('server');
    expect(saved.notSent).toEqual([
      {
        name: 'shot-1.png',
        reason: 'HTTP 400: PNG part lacks valid PNG signature',
      },
    ]);
  });

  it('throws NotSavedError when POST /api/feedback fails or cannot be reached', async () => {
    const rec = createRecorder(makeSnapshot(), { nowMs: () => 0 });
    const recording = rec.finish(makeSnapshot());

    const failingFetch = vi.fn(async () => new Response('feedback disabled', { status: 404 }));
    await expect(
      saveFeedback(
        {
          title: 'Disabled',
          kind: 'idea',
          description: 'Test',
          recording,
          shots: [],
        },
        { fetch: failingFetch as unknown as typeof fetch },
      ),
    ).rejects.toThrow(NotSavedError);

    const offlineFetch = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(
      saveFeedback(
        {
          title: 'Offline',
          kind: 'idea',
          description: 'Test',
          recording,
          shots: [],
        },
        { fetch: offlineFetch as unknown as typeof fetch },
      ),
    ).rejects.toThrow(NotSavedError);
  });

  it('downloads flat files locally with linked screenshot filenames', async () => {
    const rec = createRecorder(makeSnapshot(), { nowMs: () => 0 });
    const recording = rec.finish(makeSnapshot());
    const editedBlob = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], {
      type: 'image/png',
    });
    const shots = [makeShot({ id: 's1', editedPng: editedBlob })];

    const downloads: Array<{ filename: string; blob: Blob }> = [];
    const saved = downloadFeedback(
      {
        title: 'Local export',
        kind: 'question',
        description: 'Saved locally.',
        recording,
        shots,
        now: new Date(2026, 10, 29, 9, 15),
      },
      {
        download: (blob, filename) => {
          downloads.push({ filename, blob });
        },
      },
    );

    expect(saved).toEqual({
      where: 'download',
      baseName: '20261129-0915__local-export',
      files: [
        '20261129-0915__local-export.md',
        '20261129-0915__local-export.recording.json',
        '20261129-0915__local-export.shot-1.png',
        '20261129-0915__local-export.shot-1-edited.png',
      ],
    });
    expect(downloads.map((d) => d.filename)).toEqual(saved.files);

    const mdText = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(reader.error ?? new Error('FileReader failed'));
      reader.readAsText(downloads[0].blob);
    });
    expect(mdText).toContain('20261129-0915__local-export.shot-1-edited.png');
    expect(mdText).toContain('20261129-0915__local-export.shot-1.png');
  });
});
