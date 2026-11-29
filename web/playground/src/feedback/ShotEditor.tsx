// Native <dialog> canvas editor for cropping and annotating a screenshot.
//
// Supports crop, rectangle, arrow, freehand pen, text stamp, Ctrl+Z undo,
// clear, and caption editing. Keeps the original PNG intact and renders
// an edited PNG only when the user clicks Keep with active edits.

import { For, Show, createEffect, createSignal, on, onCleanup, type JSX } from 'solid-js';
import styles from '../playground.module.css';
import type { CapturedShot } from './reportSink';
import {
  DEFAULT_MARK_COLOR,
  canvasToImage,
  drawMark,
  emptyEdit,
  hasEdit,
  normalizeRect,
  renderEditedShot,
  type Mark,
  type MarkTool,
  type Point,
  type Rect,
  type ShotEdit,
} from './shotEdit';

/** Renderer function that turns a screenshot and its edit into an edited PNG Blob. */
export type RenderEditFn = (shot: CapturedShot, edit: ShotEdit) => Promise<Blob>;

/** Props for ShotEditor. */
export interface ShotEditorProps {
  shot: CapturedShot | null;
  onKeep: (edit: ShotEdit, editedPng: Blob | undefined, caption: string) => void;
  onCancel: () => void;
  renderEdit?: RenderEditFn;
}

const TOOLS: readonly { readonly id: MarkTool; readonly label: string }[] = [
  { id: 'crop', label: 'Crop' },
  { id: 'rect', label: 'Box' },
  { id: 'arrow', label: 'Arrow' },
  { id: 'pen', label: 'Pen' },
  { id: 'text', label: 'Text' },
];

type ActiveGesture =
  | { readonly kind: 'crop'; readonly start: Point; readonly current: Point }
  | { readonly kind: 'rect'; readonly start: Point; readonly current: Point }
  | { readonly kind: 'arrow'; readonly start: Point; readonly current: Point }
  | { readonly kind: 'pen'; readonly points: Point[] };

function openDialog(el: HTMLDialogElement): void {
  if (typeof el.showModal === 'function') {
    if (!el.open) el.showModal();
  } else {
    el.setAttribute('open', '');
  }
}

function closeDialog(el: HTMLDialogElement): void {
  if (typeof el.close === 'function') {
    if (el.open) el.close();
  } else {
    el.removeAttribute('open');
  }
}

function cloneEdit(edit: ShotEdit | undefined): ShotEdit {
  if (edit === undefined) return emptyEdit();
  return {
    ...(edit.crop !== undefined ? { crop: { ...edit.crop } } : {}),
    marks: edit.marks.map((m) =>
      m.kind === 'pen' ? { ...m, points: m.points.map((p) => ({ ...p })) } : { ...m },
    ),
  };
}

function drawCropOverlay(
  ctx: CanvasRenderingContext2D,
  crop: Rect,
  width: number,
  height: number,
  scale: number,
): void {
  const s = Number.isFinite(scale) && scale > 0 ? scale : 1;
  ctx.save();
  try {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(0, 0, width, crop.y);
    ctx.fillRect(0, crop.y + crop.h, width, Math.max(0, height - (crop.y + crop.h)));
    ctx.fillRect(0, crop.y, crop.x, crop.h);
    ctx.fillRect(crop.x + crop.w, crop.y, Math.max(0, width - (crop.x + crop.w)), crop.h);

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2 * s;
    ctx.setLineDash([6 * s, 4 * s]);
    ctx.strokeRect(crop.x, crop.y, crop.w, crop.h);
  } finally {
    ctx.restore();
  }
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
}

export function ShotEditor(props: ShotEditorProps): JSX.Element {
  let dialogEl: HTMLDialogElement | undefined;
  let canvasEl: HTMLCanvasElement | undefined;
  let loadedImg: HTMLImageElement | null = null;
  let gesture: ActiveGesture | null = null;

  const [tool, setTool] = createSignal<MarkTool>('rect');
  const [draft, setDraft] = createSignal<ShotEdit>(emptyEdit());
  const [history, setHistory] = createSignal<ShotEdit[]>([]);
  const [stampText, setStampText] = createSignal('');
  const [caption, setCaption] = createSignal('');
  const [saving, setSaving] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  const redraw = (): void => {
    const shot = props.shot;
    const canvas = canvasEl;
    if (shot === null || canvas === undefined) return;
    if (canvas.width !== shot.width) canvas.width = shot.width;
    if (canvas.height !== shot.height) canvas.height = shot.height;
    const ctx = canvas.getContext('2d');
    if (ctx === null) return;

    ctx.clearRect(0, 0, shot.width, shot.height);
    if (loadedImg !== null) {
      ctx.drawImage(loadedImg, 0, 0, shot.width, shot.height);
    }

    const current = draft();
    for (const mark of current.marks) {
      drawMark(ctx, mark, shot.scale);
    }

    if (gesture !== null) {
      if (gesture.kind === 'rect') {
        drawMark(
          ctx,
          { kind: 'rect', rect: normalizeRect(gesture.start, gesture.current), color: DEFAULT_MARK_COLOR },
          shot.scale,
        );
      } else if (gesture.kind === 'arrow') {
        drawMark(
          ctx,
          { kind: 'arrow', from: gesture.start, to: gesture.current, color: DEFAULT_MARK_COLOR },
          shot.scale,
        );
      } else if (gesture.kind === 'pen') {
        drawMark(ctx, { kind: 'pen', points: gesture.points, color: DEFAULT_MARK_COLOR }, shot.scale);
      }
    }

    const activeCrop =
      gesture !== null && gesture.kind === 'crop'
        ? normalizeRect(gesture.start, gesture.current)
        : current.crop;
    if (activeCrop !== undefined && activeCrop.w >= 1 && activeCrop.h >= 1) {
      drawCropOverlay(ctx, activeCrop, shot.width, shot.height, shot.scale);
    }
  };

  // Sync dialog open state, draft state, and image preview URL with props.shot alone.
  // Using `on` prevents `redraw()`'s read of `draft()` from subscribing this effect
  // to mark updates, and keeps the user's selected tool sticky across edits.
  createEffect(
    on(
      () => props.shot,
      (shot) => {
        gesture = null;
        loadedImg = null;
        setError(null);
        setSaving(false);

        if (shot === null) {
          if (dialogEl !== undefined) {
            closeDialog(dialogEl);
          }
          return;
        }

        setDraft(cloneEdit(shot.edit));
        setHistory([]);
        setStampText('');
        setCaption(shot.caption);

        if (dialogEl !== undefined) {
          openDialog(dialogEl);
        }

        if (typeof URL.createObjectURL === 'function') {
          const url = URL.createObjectURL(shot.png);
          let cancelled = false;
          const img = new Image();
          img.onload = () => {
            if (cancelled) return;
            loadedImg = img;
            redraw();
          };
          img.onerror = () => {
            if (cancelled) return;
            loadedImg = null;
          };
          img.src = url;
          onCleanup(() => {
            cancelled = true;
            loadedImg = null;
            if (typeof URL.revokeObjectURL === 'function') {
              URL.revokeObjectURL(url);
            }
          });
        }
        redraw();
      },
    ),
  );

  // Redraw whenever the committed draft changes.
  createEffect(() => {
    draft();
    redraw();
  });

  const pushEdit = (next: ShotEdit): void => {
    setHistory((prev) => [...prev, draft()]);
    setDraft(next);
  };

  const onUndo = (): void => {
    const prev = history();
    if (prev.length === 0) return;
    const restored = prev[prev.length - 1];
    setHistory(prev.slice(0, -1));
    setDraft(restored);
  };

  const onClear = (): void => {
    if (!hasEdit(draft())) return;
    pushEdit(emptyEdit());
  };

  // Capture Ctrl+Z / Cmd+Z while the editor is open.
  createEffect(() => {
    if (props.shot === null) return;
    const onKeyDown = (ev: KeyboardEvent): void => {
      if (!(ev.ctrlKey || ev.metaKey) || ev.shiftKey || ev.altKey) return;
      if (ev.key.toLowerCase() !== 'z') return;
      if (isEditableTarget(ev.target)) return;
      ev.preventDefault();
      onUndo();
    };
    window.addEventListener('keydown', onKeyDown, true);
    onCleanup(() => window.removeEventListener('keydown', onKeyDown, true));
  });

  const pointFromPointer = (ev: PointerEvent): Point | null => {
    const shot = props.shot;
    const canvas = canvasEl;
    if (shot === null || canvas === undefined) return null;
    const rect = canvas.getBoundingClientRect();
    const displayW = rect.width > 0 ? rect.width : canvas.width || shot.width;
    const displayH = rect.height > 0 ? rect.height : canvas.height || shot.height;
    return canvasToImage(
      { x: ev.clientX - rect.left, y: ev.clientY - rect.top },
      displayW,
      displayH,
      shot.width,
      shot.height,
    );
  };

  const onPointerDown = (ev: PointerEvent): void => {
    const pt = pointFromPointer(ev);
    if (pt === null) return;
    const currentTool = tool();

    if (currentTool === 'text') {
      const trimmed = stampText().trim();
      if (trimmed.length === 0) {
        setError('Enter label text before clicking the screenshot.');
        return;
      }
      setError(null);
      const nextMark: Mark = { kind: 'text', at: pt, text: trimmed, color: DEFAULT_MARK_COLOR };
      pushEdit({ ...draft(), marks: [...draft().marks, nextMark] });
      return;
    }

    setError(null);
    const target = ev.currentTarget as HTMLCanvasElement;
    if (typeof target.setPointerCapture === 'function') {
      try {
        target.setPointerCapture(ev.pointerId);
      } catch {
        // Ignore synthetic pointer events without an active pointer id.
      }
    }

    if (currentTool === 'pen') {
      gesture = { kind: 'pen', points: [pt] };
    } else {
      gesture = { kind: currentTool, start: pt, current: pt };
    }
    redraw();
  };

  const onPointerMove = (ev: PointerEvent): void => {
    if (gesture === null) return;
    const pt = pointFromPointer(ev);
    if (pt === null) return;
    if (gesture.kind === 'pen') {
      gesture.points.push(pt);
    } else {
      gesture = { ...gesture, current: pt };
    }
    redraw();
  };

  const finishGesture = (ev: PointerEvent): void => {
    if (gesture === null) return;
    const pt = pointFromPointer(ev);
    const active = gesture;
    gesture = null;

    if (active.kind === 'pen') {
      const points = pt !== null ? [...active.points, pt] : [...active.points];
      if (points.length > 0) {
        const mark: Mark = { kind: 'pen', points, color: DEFAULT_MARK_COLOR };
        pushEdit({ ...draft(), marks: [...draft().marks, mark] });
      }
      redraw();
      return;
    }

    const end = pt ?? active.current;
    if (active.kind === 'crop') {
      const rect = normalizeRect(active.start, end);
      if (rect.w >= 2 && rect.h >= 2) {
        pushEdit({ ...draft(), crop: rect });
      }
    } else if (active.kind === 'rect') {
      const rect = normalizeRect(active.start, end);
      if (rect.w >= 2 && rect.h >= 2) {
        const mark: Mark = { kind: 'rect', rect, color: DEFAULT_MARK_COLOR };
        pushEdit({ ...draft(), marks: [...draft().marks, mark] });
      }
    } else if (active.kind === 'arrow') {
      const dist = Math.hypot(end.x - active.start.x, end.y - active.start.y);
      if (dist >= 2) {
        const mark: Mark = { kind: 'arrow', from: active.start, to: end, color: DEFAULT_MARK_COLOR };
        pushEdit({ ...draft(), marks: [...draft().marks, mark] });
      }
    }
    redraw();
  };

  const onPointerCancel = (): void => {
    gesture = null;
    redraw();
  };

  const onKeep = async (): Promise<void> => {
    const shot = props.shot;
    if (shot === null || saving()) return;
    const current = draft();
    if (!hasEdit(current)) {
      props.onKeep(emptyEdit(), undefined, caption());
      return;
    }

    setSaving(true);
    setError(null);
    try {
      let editedPng: Blob;
      if (props.renderEdit !== undefined) {
        editedPng = await props.renderEdit(shot, current);
      } else {
        if (loadedImg === null) {
          throw new Error('screenshot image has not finished loading');
        }
        editedPng = await renderEditedShot(loadedImg, shot.width, shot.height, current, shot.scale);
      }
      props.onKeep(current, editedPng, caption());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogEl}
      class={styles.shotEditorDialog}
      data-part="shot-editor"
      aria-label="Edit screenshot"
      onCancel={(ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        props.onCancel();
      }}
    >
      <div class={styles.dialogHeader}>
        <h3 class={styles.dialogTitle}>Edit screenshot</h3>
      </div>

      <div class={styles.shotEditorTools} data-part="shot-editor-tools">
        <For each={TOOLS}>
          {(item) => (
            <button
              type="button"
              class={tool() === item.id ? `${styles.toolBtn} ${styles.toolBtnActive}` : styles.toolBtn}
              data-part="shot-editor-tool"
              data-tool={item.id}
              aria-pressed={tool() === item.id}
              onClick={() => setTool(item.id)}
            >
              {item.label}
            </button>
          )}
        </For>

        <Show when={tool() === 'text'}>
          <input
            type="text"
            class={styles.shotEditorTextInput}
            data-part="shot-editor-text"
            aria-label="text stamp label"
            placeholder="Label text…"
            value={stampText()}
            onInput={(ev) => {
              setStampText(ev.currentTarget.value);
              setError(null);
            }}
          />
        </Show>

        <button
          type="button"
          class={styles.actionBtn}
          data-part="shot-editor-undo"
          disabled={history().length === 0}
          onClick={onUndo}
        >
          Undo
        </button>
        <button
          type="button"
          class={styles.actionBtn}
          data-part="shot-editor-clear"
          disabled={!hasEdit(draft())}
          onClick={onClear}
        >
          Clear
        </button>
      </div>

      <div class={styles.shotEditorStage}>
        <canvas
          ref={canvasEl}
          class={styles.shotEditorCanvas}
          data-part="shot-editor-canvas"
          width={props.shot?.width ?? 1}
          height={props.shot?.height ?? 1}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={finishGesture}
          onPointerCancel={onPointerCancel}
        />
      </div>

      <label class={styles.dialogField}>
        <span>Caption</span>
        <input
          type="text"
          class={styles.dialogInput}
          data-part="shot-editor-caption"
          placeholder="Describe what this screenshot shows"
          value={caption()}
          onInput={(ev) => setCaption(ev.currentTarget.value)}
        />
      </label>

      <Show when={error() !== null}>
        <p class={styles.newModuleError} data-part="shot-editor-error">
          {error()}
        </p>
      </Show>

      <div class={styles.dialogFooter}>
        <div class={styles.dialogFooterGroup}>
          <button
            type="button"
            class={styles.actionBtn}
            data-part="shot-editor-cancel"
            onClick={() => props.onCancel()}
          >
            Cancel
          </button>
        </div>
        <div class={styles.dialogFooterGroup}>
          <button
            type="button"
            class={`${styles.actionBtn} ${styles.primaryBtn}`}
            data-part="shot-editor-keep"
            disabled={saving()}
            onClick={() => void onKeep()}
          >
            {saving() ? 'Rendering…' : 'Keep'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
