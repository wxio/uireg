// End-to-end UI integration tests for playground feedback recording,
// screenshots, annotation editor, upload, download fallback, and discard.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@solidjs/testing-library';
import { EditorView } from '@codemirror/view';
import { App, type FeedbackDeps } from '../src/App';
import { FEEDBACK_PART_URL, FEEDBACK_URL } from '../src/feedback/reportSink';
import type { DomShotResult } from '../src/feedback/screenshot';
import type { CaptureMode } from '../src/feedback/windowShot';

const PNG_HEADER = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function makeFakeShot(width = 1280, height = 800): DomShotResult {
  return {
    png: new Blob([PNG_HEADER], { type: 'image/png' }),
    width,
    height,
    scale: 1,
  };
}

function editSource(container: HTMLElement, nextText: string): void {
  const cm = container.querySelector('[data-part="source"] .cm-editor') as HTMLElement | null;
  if (cm === null) {
    throw new Error('CodeMirror .cm-editor element not found');
  }
  const view = EditorView.findFromDOM(cm);
  if (view === null) {
    throw new Error('EditorView instance not found');
  }
  view.dispatch({
    changes: {
      from: 0,
      to: view.state.doc.length,
      insert: nextText,
    },
  });
}

function isDialogOpen(el: Element | null): boolean {
  if (el === null) return false;
  return Boolean((el as HTMLDialogElement).open) || el.hasAttribute('open');
}

function assertNoVoiceControls(container: HTMLElement): void {
  expect(container.querySelectorAll('audio').length).toBe(0);
  expect(container.textContent ?? '').not.toMatch(/\b(voice|audio|microphone|narration|wav)\b/i);
  const interactive = [...container.querySelectorAll('button, input, select, textarea, label')];
  for (const el of interactive) {
    const label = [
      el.textContent ?? '',
      el.getAttribute('aria-label') ?? '',
      el.getAttribute('data-part') ?? '',
      el.getAttribute('title') ?? '',
    ].join(' ');
    expect(label).not.toMatch(/voice|audio|microphone|narration|\.wav/i);
  }
}

afterEach(() => {
  cleanup();
});

describe('playground feedback UI', () => {
  it('records state changes and screenshots, supports edit/remove/keep-recording, submits to server, and shows Copy prompt', async () => {
    let clock = 1000;
    const takeShot = vi.fn(async (_mode: CaptureMode) => makeFakeShot());
    const requests: Array<{ url: string; method?: string; body: BodyInit | null | undefined }> = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      requests.push({ url, method: init?.method, body: init?.body });
      if (url === FEEDBACK_URL) {
        return new Response(
          JSON.stringify({
            name: '20261129-1430__decl-switch-glitch',
            path: '.bugreports/20261129-1430__decl-switch-glitch/report.md',
            parts: '.bugreports/20261129-1430__decl-switch-glitch',
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.startsWith(FEEDBACK_PART_URL)) {
        return new Response(
          JSON.stringify({ path: '.bugreports/20261129-1430__decl-switch-glitch/ok' }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('not found', { status: 404 });
    });

    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const feedbackDeps: FeedbackDeps = {
      takeShot,
      sinkDeps: { fetch: fetchMock as unknown as typeof fetch },
      captureEnv: { isSecureContext: true, mediaDevices: { getDisplayMedia: vi.fn() } },
      nowMs: () => {
        clock += 25;
        return clock;
      },
      recordedAt: new Date('2026-11-29T03:30:00.000Z'),
    };

    const { container } = render(() => <App quietMs={10} feedbackDeps={feedbackDeps} />);

    // Idle toolbar shows Record Feedback and zero voice controls.
    const recordBtn = container.querySelector('[data-part="feedback-record"]');
    expect(recordBtn).not.toBeNull();
    assertNoVoiceControls(container);

    // Start recording.
    fireEvent.click(recordBtn!);
    expect(container.querySelector('[data-part="feedback-finish"]')?.textContent).toContain(
      'Finish',
    );
    expect(container.querySelector('[data-part="feedback-shot"]')).not.toBeNull();
    assertNoVoiceControls(container);

    // Create a custom module.
    fireEvent.click(container.querySelector('[data-part="new-module"]')!);
    fireEvent.input(container.querySelector<HTMLInputElement>('[data-part="new-module-name"]')!, {
      target: { value: 'acme' },
    });
    fireEvent.click(container.querySelector('[data-part="new-module-create"]')!);

    // Edit ADL source to add two structs and wait for compile.
    const twoStructs = `module acme {
  struct First {
    String label = "alpha";
  };
  struct Second {
    Int32 count = 7;
  };
};
`;
    editSource(container, twoStructs);
    await waitFor(() => {
      const declPicker = container.querySelector<HTMLSelectElement>('[data-part="decl-picker"]');
      const opts = [...(declPicker?.querySelectorAll('option') ?? [])].map((o) => o.value);
      expect(opts).toEqual(['acme.First', 'acme.Second']);
    });

    // Switch declaration.
    fireEvent.change(container.querySelector<HTMLSelectElement>('[data-part="decl-picker"]')!, {
      target: { value: 'acme.Second' },
    });

    // Take first screenshot via Screenshot button.
    const shotBtn = container.querySelector<HTMLButtonElement>('[data-part="feedback-shot"]')!;
    fireEvent.click(shotBtn);
    await waitFor(() => {
      expect(takeShot).toHaveBeenCalledTimes(1);
      expect(shotBtn.disabled).toBe(false);
    });

    // Take second screenshot via Alt+Shift+S.
    fireEvent.keyDown(window, {
      code: 'KeyS',
      key: 'S',
      altKey: true,
      shiftKey: true,
      ctrlKey: false,
      metaKey: false,
    });
    await waitFor(() => {
      expect(takeShot).toHaveBeenCalledTimes(2);
      expect(shotBtn.disabled).toBe(false);
    });

    // Click Finish to open FeedbackDialog.
    fireEvent.click(container.querySelector('[data-part="feedback-finish"]')!);
    const dialog = container.querySelector('[data-part="feedback-dialog"]');
    expect(isDialogOpen(dialog)).toBe(true);
    expect(container.querySelectorAll('[data-part="feedback-shot-row"]').length).toBe(2);
    assertNoVoiceControls(container);

    // Edit first screenshot's caption.
    const captions = container.querySelectorAll<HTMLInputElement>('[data-part="shot-caption"]');
    fireEvent.input(captions[0], { target: { value: 'Second struct renders count field' } });
    expect(
      container.querySelectorAll<HTMLInputElement>('[data-part="shot-caption"]')[0].value,
    ).toBe('Second struct renders count field');

    // Remove second screenshot.
    const removeButtons = container.querySelectorAll('[data-part="shot-remove"]');
    fireEvent.click(removeButtons[1]);
    expect(container.querySelectorAll('[data-part="feedback-shot-row"]').length).toBe(1);

    // Open and close ShotEditor without applying changes.
    fireEvent.click(container.querySelector('[data-part="shot-edit"]')!);
    const editorDialog = container.querySelector('[data-part="shot-editor"]');
    expect(isDialogOpen(editorDialog)).toBe(true);
    expect(
      container.querySelector<HTMLInputElement>('[data-part="shot-editor-caption"]')?.value,
    ).toBe('Second struct renders count field');
    fireEvent.click(container.querySelector('[data-part="shot-editor-cancel"]')!);
    expect(isDialogOpen(editorDialog)).toBe(false);

    // Click Keep recording: dialog closes and recording continues without losing steps or shots.
    const changesBeforeKeep =
      container.querySelector('[data-part="feedback-finish"]')?.textContent ?? '';
    fireEvent.click(container.querySelector('[data-part="feedback-keep"]')!);
    expect(isDialogOpen(dialog)).toBe(false);
    expect(container.querySelector('[data-part="feedback-finish"]')?.textContent).toBe(
      changesBeforeKeep,
    );

    // Make one more declaration switch while resumed to verify recording is active again.
    fireEvent.change(container.querySelector<HTMLSelectElement>('[data-part="decl-picker"]')!, {
      target: { value: 'acme.First' },
    });

    // Click Finish again, confirm screenshot and caption survived, fill title/description, Submit.
    fireEvent.click(container.querySelector('[data-part="feedback-finish"]')!);
    expect(isDialogOpen(dialog)).toBe(true);
    expect(container.querySelectorAll('[data-part="feedback-shot-row"]').length).toBe(1);
    expect(
      container.querySelector<HTMLInputElement>('[data-part="shot-caption"]')?.value,
    ).toBe('Second struct renders count field');

    fireEvent.input(container.querySelector<HTMLInputElement>('[data-part="feedback-title"]')!, {
      target: { value: 'Decl switch glitch' },
    });
    fireEvent.input(
      container.querySelector<HTMLTextAreaElement>('[data-part="feedback-description"]')!,
      {
        target: { value: 'Switching declarations works, verifying full report payload.' },
      },
    );
    fireEvent.click(container.querySelector('[data-part="feedback-submit"]')!);

    await waitFor(() => {
      const result = container.querySelector('[data-part="feedback-result"]');
      expect(result?.textContent).toContain(
        '.bugreports/20261129-1430__decl-switch-glitch/report.md',
      );
      expect(container.querySelector('[data-part="feedback-copy-prompt"]')).not.toBeNull();
    });

    // Verify POST /api/feedback received report.md with recorded state changes and caption.
    const reportPost = requests.find((r) => r.url === FEEDBACK_URL);
    expect(reportPost).toBeDefined();
    const reportPayload = JSON.parse(String(reportPost!.body)) as {
      title: string;
      kind: string;
      markdown: string;
      partNames: string[];
    };
    expect(reportPayload.title).toBe('Decl switch glitch');
    expect(reportPayload.kind).toBe('bug');
    expect(reportPayload.partNames).toEqual(['recording.json', 'shot-1.png']);
    expect(reportPayload.markdown).toContain('module-create');
    expect(reportPayload.markdown).toContain('source-edit');
    expect(reportPayload.markdown).toContain('compile');
    expect(reportPayload.markdown).toContain('decl-select');
    expect(reportPayload.markdown).toContain('screenshot');
    expect(reportPayload.markdown).toContain('Second struct renders count field');

    // Verify POST /api/feedback/part received recording.json and shot-1.png.
    const partPosts = requests.filter((r) => r.url.startsWith(FEEDBACK_PART_URL));
    expect(partPosts.map((p) => p.url)).toEqual([
      `${FEEDBACK_PART_URL}?report=20261129-1430__decl-switch-glitch&name=recording.json`,
      `${FEEDBACK_PART_URL}?report=20261129-1430__decl-switch-glitch&name=shot-1.png`,
    ]);
    const recordingJson = JSON.parse(String(partPosts[0].body)) as {
      format: number;
      steps: Array<{ change: { kind: string } }>;
    };
    expect(recordingJson.format).toBe(1);
    expect(recordingJson.steps.some((s) => s.change.kind === 'module-create')).toBe(true);
    expect(recordingJson.steps.some((s) => s.change.kind === 'decl-select')).toBe(true);

    // Click Copy prompt and confirm clipboard received the prompt line.
    fireEvent.click(container.querySelector('[data-part="feedback-copy-prompt"]')!);
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        'Read .bugreports/20261129-1430__decl-switch-glitch/report.md and investigate the bug it describes.',
      );
    });
  });

  it('supports ShotEditor annotations, Ctrl+Z undo, Keep rendering edited PNG, and Alt+Shift+S while dialog is open', async () => {
    const editedBlob = new Blob([PNG_HEADER], { type: 'image/png' });
    const renderEdit = vi.fn(async () => editedBlob);
    const takeShot = vi.fn(async () => makeFakeShot(400, 300));
    const partUrls: string[] = [];
    let submittedMarkdown = '';

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === FEEDBACK_URL) {
        const parsed = JSON.parse(String(init?.body)) as { markdown: string };
        submittedMarkdown = parsed.markdown;
        return new Response(
          JSON.stringify({
            name: '20261129-1445__annotated',
            path: '.bugreports/20261129-1445__annotated/report.md',
            parts: '.bugreports/20261129-1445__annotated',
          }),
          { status: 201 },
        );
      }
      partUrls.push(url);
      return new Response(JSON.stringify({ path: 'ok' }), { status: 201 });
    });

    const { container } = render(() => (
      <App
        feedbackDeps={{
          takeShot,
          renderEdit,
          sinkDeps: { fetch: fetchMock as unknown as typeof fetch },
        }}
      />
    ));

    fireEvent.click(container.querySelector('[data-part="feedback-record"]')!);
    fireEvent.click(container.querySelector('[data-part="feedback-finish"]')!);

    // Alt+Shift+S works even while FeedbackDialog is open.
    fireEvent.keyDown(window, {
      code: 'KeyS',
      key: 'S',
      altKey: true,
      shiftKey: true,
      ctrlKey: false,
      metaKey: false,
    });
    await waitFor(() => {
      expect(container.querySelectorAll('[data-part="feedback-shot-row"]').length).toBe(1);
    });

    // Open ShotEditor, stamp two text notes, undo the second via Ctrl+Z, and Keep.
    fireEvent.click(container.querySelector('[data-part="shot-edit"]')!);
    fireEvent.click(container.querySelector('[data-part="shot-editor-tool"][data-tool="text"]')!);
    const textIn = container.querySelector<HTMLInputElement>('[data-part="shot-editor-text"]')!;
    const canvas = container.querySelector<HTMLCanvasElement>('[data-part="shot-editor-canvas"]')!;

    fireEvent.input(textIn, { target: { value: 'Keep this note' } });
    fireEvent.pointerDown(canvas, { clientX: 50, clientY: 50, pointerId: 1 });

    fireEvent.input(textIn, { target: { value: 'Undo this note' } });
    fireEvent.pointerDown(canvas, { clientX: 100, clientY: 100, pointerId: 2 });

    // Trigger Ctrl+Z on window (target is canvas, not an input).
    fireEvent.keyDown(canvas, { key: 'z', ctrlKey: true, shiftKey: false, altKey: false });

    fireEvent.input(
      container.querySelector<HTMLInputElement>('[data-part="shot-editor-caption"]')!,
      { target: { value: 'Annotated screenshot' } },
    );
    fireEvent.click(container.querySelector('[data-part="shot-editor-keep"]')!);

    await waitFor(() => {
      expect(renderEdit).toHaveBeenCalledTimes(1);
      expect(isDialogOpen(container.querySelector('[data-part="shot-editor"]'))).toBe(false);
    });

    // Submit and verify both shot-1.png and shot-1-edited.png were uploaded.
    fireEvent.input(container.querySelector<HTMLInputElement>('[data-part="feedback-title"]')!, {
      target: { value: 'Annotated' },
    });
    fireEvent.click(container.querySelector('[data-part="feedback-submit"]')!);

    await waitFor(() => {
      expect(partUrls).toContain(
        `${FEEDBACK_PART_URL}?report=20261129-1445__annotated&name=shot-1.png`,
      );
      expect(partUrls).toContain(
        `${FEEDBACK_PART_URL}?report=20261129-1445__annotated&name=shot-1-edited.png`,
      );
    });
    expect(submittedMarkdown).toContain('Keep this note');
    expect(submittedMarkdown).not.toContain('Undo this note');
    expect(submittedMarkdown).toContain('Annotated screenshot');
  });

  it('displays server 500 error reason and triggers local downloads via Download files', async () => {
    const takeShot = vi.fn(async () => makeFakeShot());
    const downloads: Array<{ filename: string; blob: Blob }> = [];
    const fetchMock = vi.fn(async () => new Response('disk full', { status: 500 }));

    const { container } = render(() => (
      <App
        feedbackDeps={{
          takeShot,
          sinkDeps: {
            fetch: fetchMock as unknown as typeof fetch,
            download: (blob, filename) => downloads.push({ filename, blob }),
          },
        }}
      />
    ));

    fireEvent.click(container.querySelector('[data-part="feedback-record"]')!);
    fireEvent.click(container.querySelector('[data-part="feedback-shot"]')!);
    await waitFor(() => {
      expect(takeShot).toHaveBeenCalledTimes(1);
    });

    fireEvent.click(container.querySelector('[data-part="feedback-finish"]')!);
    fireEvent.input(container.querySelector<HTMLInputElement>('[data-part="feedback-title"]')!, {
      target: { value: 'Server refused' },
    });
    fireEvent.click(container.querySelector('[data-part="feedback-submit"]')!);

    await waitFor(() => {
      const result = container.querySelector('[data-part="feedback-result"]');
      expect(result?.textContent).toContain('500');
      expect(result?.textContent).toContain('disk full');
      expect(container.querySelector('[data-part="feedback-fallback-download"]')).not.toBeNull();
    });

    fireEvent.click(container.querySelector('[data-part="feedback-fallback-download"]')!);
    expect(downloads.length).toBe(3);
    expect(downloads[0].filename).toMatch(/__server-refused\.md$/);
    expect(downloads[1].filename).toMatch(/__server-refused\.recording\.json$/);
    expect(downloads[2].filename).toMatch(/__server-refused\.shot-1\.png$/);
    expect(container.querySelector('[data-part="feedback-result"]')?.textContent).toContain(
      downloads[0].filename,
    );
  });

  it('discards a recording cleanly without contacting /api/feedback', async () => {
    const fetchMock = vi.fn(async () => new Response('should not be called', { status: 500 }));
    const { container } = render(() => (
      <App
        feedbackDeps={{
          takeShot: async () => makeFakeShot(),
          sinkDeps: { fetch: fetchMock as unknown as typeof fetch },
        }}
      />
    ));

    fireEvent.click(container.querySelector('[data-part="feedback-record"]')!);
    fireEvent.click(container.querySelector('[data-part="feedback-finish"]')!);
    expect(isDialogOpen(container.querySelector('[data-part="feedback-dialog"]'))).toBe(true);

    fireEvent.click(container.querySelector('[data-part="feedback-discard"]')!);
    expect(isDialogOpen(container.querySelector('[data-part="feedback-dialog"]'))).toBe(false);
    expect(container.querySelector('[data-part="feedback-record"]')).not.toBeNull();
    expect(container.querySelector('[data-part="feedback-finish"]')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('disables window capture modes when unavailable and reports refusal notices cleanly', async () => {
    const refused = new Error('User cancelled');
    refused.name = 'NotAllowedError';
    const takeShot = vi.fn(async () => {
      throw refused;
    });

    const { container } = render(() => (
      <App
        feedbackDeps={{
          takeShot,
          captureEnv: { isSecureContext: false },
        }}
      />
    ));

    fireEvent.click(container.querySelector('[data-part="feedback-record"]')!);
    const modeSelect = container.querySelector<HTMLSelectElement>(
      '[data-part="feedback-shot-mode"]',
    )!;
    const options = [...modeSelect.querySelectorAll('option')];
    expect(options[0].disabled).toBe(false);
    expect(options[1].disabled).toBe(true);
    expect(options[1].title).toContain('HTTPS');
    expect(options[2].disabled).toBe(true);
    expect(options[2].title).toContain('HTTPS');

    fireEvent.click(container.querySelector('[data-part="feedback-shot"]')!);
    await waitFor(() => {
      expect(container.querySelector('[data-part="feedback-notice"]')?.textContent).toBe(
        'the window was not shared',
      );
    });
  });

  it('records window error faults while active and stops listening once finished', async () => {
    let submittedRecording = '';
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === FEEDBACK_URL) {
        return new Response(
          JSON.stringify({
            name: '20261129-1450__fault-test',
            path: '.bugreports/20261129-1450__fault-test/report.md',
            parts: '.bugreports/20261129-1450__fault-test',
          }),
          { status: 201 },
        );
      }
      if (url.includes('name=recording.json')) {
        submittedRecording = String(init?.body ?? '');
      }
      return new Response(JSON.stringify({ path: 'ok' }), { status: 201 });
    });

    const { container } = render(() => (
      <App
        feedbackDeps={{
          sinkDeps: { fetch: fetchMock as unknown as typeof fetch },
        }}
      />
    ));

    fireEvent.click(container.querySelector('[data-part="feedback-record"]')!);
    window.dispatchEvent(new ErrorEvent('error', { message: 'boom while recording' }));

    fireEvent.click(container.querySelector('[data-part="feedback-finish"]')!);
    // Dispatching another error while dialog is open (paused) must not be recorded.
    window.dispatchEvent(new ErrorEvent('error', { message: 'ignored while paused' }));

    fireEvent.click(container.querySelector('[data-part="feedback-submit"]')!);
    await waitFor(() => {
      expect(submittedRecording.length).toBeGreaterThan(0);
    });

    expect(submittedRecording).toContain('boom while recording');
    expect(submittedRecording).not.toContain('ignored while paused');
  });

  it('preserves drawn marks on pointer release and keeps tool selection sticky with a real 2D canvas context', async () => {
    const editedBlob = new Blob([PNG_HEADER], { type: 'image/png' });
    let keptEdit: { crop?: { x: number; y: number; w: number; h: number }; marks: readonly unknown[] } | null = null;
    const renderEdit = vi.fn(async (_shot, edit) => {
      keptEdit = edit;
      return editedBlob;
    });
    const takeShot = vi.fn(async () => makeFakeShot(400, 300));

    // Provide a stub 2D canvas context so ShotEditor's redraw() executes past
    // `getContext('2d')` and reads `draft()`, matching real browser execution.
    const ctxStub = {
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      strokeRect: vi.fn(),
      fillRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      arc: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      setLineDash: vi.fn(),
      strokeText: vi.fn(),
      fillText: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
    const getContextSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(ctxStub);

    try {
      const { container } = render(() => (
        <App feedbackDeps={{ takeShot, renderEdit }} />
      ));

      fireEvent.click(container.querySelector('[data-part="feedback-record"]')!);
      const shotBtn = container.querySelector<HTMLButtonElement>('[data-part="feedback-shot"]')!;
      fireEvent.click(shotBtn);
      await waitFor(() => {
        expect(takeShot).toHaveBeenCalledTimes(1);
        expect(shotBtn.disabled).toBe(false);
      });
      fireEvent.click(container.querySelector('[data-part="feedback-finish"]')!);
      await waitFor(() => {
        expect(container.querySelector('[data-part="shot-edit"]')).not.toBeNull();
      });
      fireEvent.click(container.querySelector('[data-part="shot-edit"]')!);

      const canvas = container.querySelector<HTMLCanvasElement>('[data-part="shot-editor-canvas"]')!;
      const arrowBtn = container.querySelector<HTMLButtonElement>('[data-part="shot-editor-tool"][data-tool="arrow"]')!;
      const rectBtn = container.querySelector<HTMLButtonElement>('[data-part="shot-editor-tool"][data-tool="rect"]')!;
      const penBtn = container.querySelector<HTMLButtonElement>('[data-part="shot-editor-tool"][data-tool="pen"]')!;
      const cropBtn = container.querySelector<HTMLButtonElement>('[data-part="shot-editor-tool"][data-tool="crop"]')!;
      const undoBtn = container.querySelector<HTMLButtonElement>('[data-part="shot-editor-undo"]')!;

      const dispatchPointer = (
        type: 'pointerdown' | 'pointermove' | 'pointerup',
        clientX: number,
        clientY: number,
        pointerId: number,
      ): void => {
        const ev = new MouseEvent(type, {
          bubbles: true,
          cancelable: true,
          clientX,
          clientY,
        });
        Object.defineProperty(ev, 'pointerId', { value: pointerId });
        canvas.dispatchEvent(ev);
      };

      // Pick Arrow, drag and release: tool must stay Arrow and Undo must enable.
      fireEvent.click(arrowBtn);
      expect(arrowBtn.getAttribute('aria-pressed')).toBe('true');
      dispatchPointer('pointerdown', 20, 20, 1);
      dispatchPointer('pointermove', 120, 80, 1);
      dispatchPointer('pointerup', 120, 80, 1);

      expect(arrowBtn.getAttribute('aria-pressed')).toBe('true');
      expect(rectBtn.getAttribute('aria-pressed')).toBe('false');
      expect(undoBtn.disabled).toBe(false);

      // Draw a second stroke with Pen: tool stays Pen.
      fireEvent.click(penBtn);
      dispatchPointer('pointerdown', 30, 30, 2);
      dispatchPointer('pointermove', 60, 50, 2);
      dispatchPointer('pointerup', 60, 50, 2);
      expect(penBtn.getAttribute('aria-pressed')).toBe('true');

      // Drag a Crop rectangle: tool stays Crop.
      fireEvent.click(cropBtn);
      dispatchPointer('pointerdown', 10, 10, 3);
      dispatchPointer('pointermove', 200, 150, 3);
      dispatchPointer('pointerup', 200, 150, 3);
      expect(cropBtn.getAttribute('aria-pressed')).toBe('true');

      // Keep and verify all marks plus the crop survived into renderEdit.
      fireEvent.click(container.querySelector('[data-part="shot-editor-keep"]')!);
      await waitFor(() => {
        expect(renderEdit).toHaveBeenCalledTimes(1);
      });
      expect(keptEdit).not.toBeNull();
      expect(keptEdit!.crop).toEqual({ x: 10, y: 10, w: 190, h: 140 });
      expect(keptEdit!.marks.length).toBe(2);

      // Reopen ShotEditor: the last chosen tool (Crop) stays sticky.
      fireEvent.click(container.querySelector('[data-part="shot-edit"]')!);
      expect(cropBtn.getAttribute('aria-pressed')).toBe('true');
      expect(rectBtn.getAttribute('aria-pressed')).toBe('false');
    } finally {
      getContextSpy.mockRestore();
    }
  });
});
