import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildSvgSnapshot,
  drawnProperties,
  isScreenshotKey,
} from '../src/feedback/screenshot';
import {
  canvasToImage,
  clampPoint,
  drawMark,
  emptyEdit,
  hasEdit,
  normalizeRect,
  renderEditedShot,
  textsOf,
  type ShotEdit,
} from '../src/feedback/shotEdit';
import {
  CAPTURE_MODES,
  CAPTURE_WORDS,
  MODE_WORDS,
  canCapture,
  closeStream,
  frameScale,
  heldStream,
  isWindowMode,
  onceStream,
  openStream,
  stopStream,
  wasRefused,
} from '../src/feedback/windowShot';

interface MockTrack {
  readyState: 'live' | 'ended';
  stop: ReturnType<typeof vi.fn>;
  addEventListener: ReturnType<typeof vi.fn>;
  triggerEnded: () => void;
}

function makeMockStream(): { stream: MediaStream; track: MockTrack } {
  const listeners: Array<() => void> = [];
  const track: MockTrack = {
    readyState: 'live',
    stop: vi.fn(() => {
      track.readyState = 'ended';
    }),
    addEventListener: vi.fn((event: string, fn: () => void) => {
      if (event === 'ended') {
        listeners.push(fn);
      }
    }),
    triggerEnded: () => {
      track.readyState = 'ended';
      for (const fn of listeners.splice(0)) {
        fn();
      }
    },
  };
  const stream = {
    getTracks: () => [track],
    getVideoTracks: () => [track],
  } as unknown as MediaStream;
  return { stream, track };
}

afterEach(() => {
  closeStream();
  document.body.innerHTML = '';
});

describe('feedback/screenshot', () => {
  it('matches Alt+Shift+S and rejects other modifier combinations', () => {
    expect(
      isScreenshotKey({ code: 'KeyS', altKey: true, shiftKey: true, ctrlKey: false, metaKey: false }),
    ).toBe(true);
    expect(
      isScreenshotKey({ code: 'KeyS', altKey: true, shiftKey: false, ctrlKey: false, metaKey: false }),
    ).toBe(false);
    expect(
      isScreenshotKey({ code: 'KeyS', altKey: true, shiftKey: true, ctrlKey: true, metaKey: false }),
    ).toBe(false);
    expect(
      isScreenshotKey({ code: 'KeyS', altKey: true, shiftKey: true, ctrlKey: false, metaKey: true }),
    ).toBe(false);
    expect(
      isScreenshotKey({ code: 'KeyA', altKey: true, shiftKey: true, ctrlKey: false, metaKey: false }),
    ).toBe(false);
  });

  it('excludes CSS custom properties from drawnProperties', () => {
    document.documentElement.style.setProperty('--custom-accent', '#ff0000');
    const props = drawnProperties(document);
    expect(props.every((p) => !p.startsWith('--'))).toBe(true);
    document.documentElement.style.removeProperty('--custom-accent');
  });

  it('builds an SVG snapshot stripping scripts, closed dialogs, and --* custom vars while keeping form values and open dialogs', () => {
    document.body.innerHTML = `
      <div id="root" style="--secret-var: 42px; color: rgb(10, 20, 30);">
        <script>window.__shouldNotExist = true;</script>
        <input id="text-in" type="text" value="initial" />
        <input id="check-in" type="checkbox" />
        <textarea id="ta-in">initial text</textarea>
        <select id="sel-in">
          <option value="a" selected>Alpha</option>
          <option value="b">Beta</option>
        </select>
        <dialog id="closed-dlg">hidden dialog content</dialog>
        <dialog id="open-dlg" open>visible dialog content</dialog>
      </div>
    `;

    const textIn = document.getElementById('text-in') as HTMLInputElement;
    textIn.value = 'updated input value';

    const checkIn = document.getElementById('check-in') as HTMLInputElement;
    checkIn.checked = true;

    const taIn = document.getElementById('ta-in') as HTMLTextAreaElement;
    taIn.value = 'live textarea text';

    const selIn = document.getElementById('sel-in') as HTMLSelectElement;
    selIn.value = 'b';

    const svg = buildSvgSnapshot(document.body, 800, 600, '#ffffff', document);

    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"');
    expect(svg).toContain('<foreignObject x="0" y="0" width="800" height="600">');
    expect(svg).not.toContain('<script');
    expect(svg).not.toContain('__shouldNotExist');
    expect(svg).not.toContain('hidden dialog content');
    expect(svg).not.toContain('--secret-var');

    expect(svg).toContain('value="updated input value"');
    expect(svg).toContain('checked="checked"');
    expect(svg).toContain('live textarea text');
    expect(svg).toMatch(/<option[^>]*value="b"[^>]*selected="selected"/);
    expect(svg).toContain('visible dialog content');
    expect(svg).toContain('z-index: 2147483647');
  });
});

describe('feedback/windowShot', () => {
  it('exposes mode helpers and labels', () => {
    expect(CAPTURE_MODES).toEqual(['dom', 'window', 'window-sticky']);
    expect(isWindowMode('dom')).toBe(false);
    expect(isWindowMode('window')).toBe(true);
    expect(isWindowMode('window-sticky')).toBe(true);
    for (const mode of CAPTURE_MODES) {
      expect(CAPTURE_WORDS[mode].length).toBeGreaterThan(0);
      expect(MODE_WORDS[mode].length).toBeGreaterThan(0);
    }
  });

  it('checks secure context and getDisplayMedia availability', () => {
    expect(canCapture({ isSecureContext: false, mediaDevices: { getDisplayMedia: vi.fn() } }).ok).toBe(
      false,
    );
    expect(canCapture({ isSecureContext: true, mediaDevices: {} }).ok).toBe(false);
    expect(
      canCapture({ isSecureContext: true, mediaDevices: { getDisplayMedia: vi.fn() } }),
    ).toEqual({ ok: true });
  });

  it('manages onceStream and sticky openStream / closeStream lifecycle', async () => {
    const first = makeMockStream();
    const second = makeMockStream();
    const getDisplayMedia = vi
      .fn<() => Promise<MediaStream>>()
      .mockResolvedValueOnce(first.stream)
      .mockResolvedValueOnce(second.stream);
    const env = { isSecureContext: true, mediaDevices: { getDisplayMedia } };

    // Single-shot stream requests video-only with audio: false.
    const single = await onceStream(env);
    expect(single).toBe(first.stream);
    expect(getDisplayMedia).toHaveBeenCalledWith({
      video: { displaySurface: 'window' },
      audio: false,
    });
    stopStream(single);
    expect(first.track.stop).toHaveBeenCalledTimes(1);

    // Sticky stream holds and reuses the live stream until ended or closed.
    const onEnded = vi.fn();
    const sticky1 = await openStream(env, onEnded);
    expect(sticky1).toBe(second.stream);
    expect(heldStream()).toBe(second.stream);

    const sticky2 = await openStream(env, onEnded);
    expect(sticky2).toBe(second.stream);
    expect(getDisplayMedia).toHaveBeenCalledTimes(2);

    // Browser "Stop sharing" clears held stream and notifies callback.
    second.track.triggerEnded();
    expect(heldStream()).toBeNull();
    expect(onEnded).toHaveBeenCalledTimes(1);

    // Closing a live held stream stops its tracks.
    const third = makeMockStream();
    getDisplayMedia.mockResolvedValueOnce(third.stream);
    await openStream(env);
    expect(heldStream()).toBe(third.stream);
    closeStream();
    expect(heldStream()).toBeNull();
    expect(third.track.stop).toHaveBeenCalledTimes(1);
  });

  it('computes frameScale and detects refusal errors', () => {
    expect(frameScale(2560, 1280)).toBe(2);
    expect(frameScale(1920, 1280)).toBe(1.5);
    expect(frameScale(0, 1280)).toBe(1);
    expect(frameScale(1280, 0)).toBe(1);
    expect(frameScale(Number.NaN, 1280)).toBe(1);

    const refused = new Error('User cancelled');
    refused.name = 'NotAllowedError';
    const aborted = new Error('Aborted');
    aborted.name = 'AbortError';
    const other = new Error('Failed');

    expect(wasRefused(refused)).toBe(true);
    expect(wasRefused(aborted)).toBe(true);
    expect(wasRefused(other)).toBe(false);
    expect(wasRefused(null)).toBe(false);
  });
});

describe('feedback/shotEdit', () => {
  it('handles edit predicates, text extraction, rect normalization, and coordinate mapping', () => {
    expect(hasEdit(undefined)).toBe(false);
    expect(hasEdit(emptyEdit())).toBe(false);
    expect(hasEdit({ crop: { x: 0, y: 0, w: 10, h: 10 }, marks: [] })).toBe(true);

    const edit: ShotEdit = {
      marks: [
        { kind: 'rect', rect: { x: 1, y: 2, w: 3, h: 4 } },
        { kind: 'text', at: { x: 5, y: 6 }, text: '  First note  ' },
        { kind: 'text', at: { x: 7, y: 8 }, text: '   ' },
        { kind: 'text', at: { x: 9, y: 10 }, text: 'Second note' },
      ],
    };
    expect(hasEdit(edit)).toBe(true);
    expect(textsOf(edit)).toEqual(['First note', 'Second note']);
    expect(textsOf(undefined)).toEqual([]);

    expect(normalizeRect({ x: 80, y: 90 }, { x: 20, y: 30 })).toEqual({
      x: 20,
      y: 30,
      w: 60,
      h: 60,
    });
    expect(clampPoint({ x: -10, y: 500 }, 200, 100)).toEqual({ x: 0, y: 100 });
    expect(canvasToImage({ x: 100, y: 50 }, 400, 200, 800, 400)).toEqual({ x: 200, y: 100 });
    expect(canvasToImage({ x: 500, y: -10 }, 400, 200, 800, 400)).toEqual({ x: 800, y: 0 });
    expect(canvasToImage({ x: 10, y: 10 }, 0, 200, 800, 400)).toEqual({ x: 0, y: 0 });
  });

  it('draws rect, arrow, pen, and text marks onto a 2D context', () => {
    const ctx = {
      save: vi.fn(),
      restore: vi.fn(),
      strokeRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      closePath: vi.fn(),
      stroke: vi.fn(),
      fill: vi.fn(),
      arc: vi.fn(),
      strokeText: vi.fn(),
      fillText: vi.fn(),
      strokeStyle: '',
      fillStyle: '',
      lineWidth: 0,
      lineCap: 'butt',
      lineJoin: 'miter',
      font: '',
      textBaseline: 'alphabetic',
    };
    const mockCtx = ctx as unknown as CanvasRenderingContext2D;

    drawMark(mockCtx, { kind: 'rect', rect: { x: 10, y: 20, w: 30, h: 40 } }, 2);
    expect(ctx.strokeRect).toHaveBeenCalledWith(10, 20, 30, 40);

    drawMark(mockCtx, { kind: 'arrow', from: { x: 0, y: 0 }, to: { x: 100, y: 0 } }, 1);
    expect(ctx.moveTo).toHaveBeenCalledWith(0, 0);
    expect(ctx.lineTo).toHaveBeenCalledWith(100, 0);
    expect(ctx.fill).toHaveBeenCalled();

    drawMark(mockCtx, { kind: 'pen', points: [{ x: 5, y: 5 }] }, 1);
    expect(ctx.arc).toHaveBeenCalledTimes(1);

    drawMark(
      mockCtx,
      {
        kind: 'pen',
        points: [
          { x: 1, y: 1 },
          { x: 2, y: 3 },
          { x: 4, y: 5 },
        ],
      },
      1,
    );
    expect(ctx.lineTo).toHaveBeenCalledWith(4, 5);

    drawMark(mockCtx, { kind: 'text', at: { x: 12, y: 34 }, text: 'Bug here' }, 1);
    expect(ctx.strokeText).toHaveBeenCalledWith('Bug here', 12, 34);
    expect(ctx.fillText).toHaveBeenCalledWith('Bug here', 12, 34);

    // Blank text is skipped.
    ctx.fillText.mockClear();
    drawMark(mockCtx, { kind: 'text', at: { x: 12, y: 34 }, text: '   ' }, 1);
    expect(ctx.fillText).not.toHaveBeenCalled();

    expect(ctx.save).toHaveBeenCalledTimes(ctx.restore.mock.calls.length);
  });

  it('renders a cropped and annotated PNG Blob through renderEditedShot', async () => {
    const fakeBlob = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' });
    const ctx = {
      save: vi.fn(),
      restore: vi.fn(),
      drawImage: vi.fn(),
      translate: vi.fn(),
      strokeRect: vi.fn(),
      strokeStyle: '',
      fillStyle: '',
      lineWidth: 0,
      lineCap: 'butt',
      lineJoin: 'miter',
    };
    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ctx),
      toBlob: vi.fn((cb: BlobCallback) => cb(fakeBlob)),
    };
    const fakeDoc = {
      createElement: vi.fn(() => fakeCanvas),
    } as unknown as Document;

    const source = {} as CanvasImageSource;
    const blob = await renderEditedShot(
      source,
      800,
      600,
      {
        crop: { x: 100, y: 50, w: 300, h: 200 },
        marks: [{ kind: 'rect', rect: { x: 120, y: 70, w: 40, h: 30 } }],
      },
      1,
      fakeDoc,
    );

    expect(blob).toBe(fakeBlob);
    expect(fakeCanvas.width).toBe(300);
    expect(fakeCanvas.height).toBe(200);
    expect(ctx.drawImage).toHaveBeenCalledWith(source, 100, 50, 300, 200, 0, 0, 300, 200);
    expect(ctx.translate).toHaveBeenCalledWith(-100, -50);
    expect(ctx.strokeRect).toHaveBeenCalledWith(120, 70, 40, 30);
  });
});
