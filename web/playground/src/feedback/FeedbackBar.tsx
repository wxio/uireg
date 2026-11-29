// Header toolbar controls for playground feedback recording and screenshots.
//
// Shows Record Feedback when idle, and Finish (with live timer and state-change
// count), Screenshot, and capture-mode selector while recording. Contains zero
// voice or audio controls.

import { For, Show, createEffect, createMemo, createSignal, onCleanup, type JSX } from 'solid-js';
import styles from '../playground.module.css';
import {
  CAPTURE_MODES,
  CAPTURE_WORDS,
  canCapture,
  isWindowMode,
  type CaptureEnv,
  type CaptureMode,
} from './windowShot';

/** Props for FeedbackBar. */
export interface FeedbackBarProps {
  recording: boolean;
  paused: boolean;
  stepCount: number;
  capturing: boolean;
  captureMode: CaptureMode;
  captureEnv?: CaptureEnv;
  notice: string;
  getElapsedMs: () => number;
  onStart: () => void;
  onFinish: () => void;
  onScreenshot: () => void;
  onModeChange: (mode: CaptureMode) => void;
}

function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function FeedbackBar(props: FeedbackBarProps): JSX.Element {
  const [elapsedMs, setElapsedMs] = createSignal(0);

  createEffect(() => {
    if (!props.recording) {
      setElapsedMs(0);
      return;
    }
    setElapsedMs(props.getElapsedMs());
    if (props.paused) return;
    const id = setInterval(() => {
      setElapsedMs(props.getElapsedMs());
    }, 1000);
    onCleanup(() => clearInterval(id));
  });

  const windowCheck = createMemo(() => canCapture(props.captureEnv));
  const durationText = createMemo(() => formatDuration(elapsedMs()));

  return (
    <div class={styles.feedbackBar} data-part="feedback-bar">
      <Show
        when={props.recording}
        fallback={
          <button
            type="button"
            class={`${styles.actionBtn} ${styles.recordBtn}`}
            data-part="feedback-record"
            onClick={() => props.onStart()}
          >
            Record Feedback
          </button>
        }
      >
        <button
          type="button"
          class={`${styles.actionBtn} ${styles.finishBtn}`}
          data-part="feedback-finish"
          onClick={() => props.onFinish()}
        >
          <span class={styles.recordDot} aria-hidden="true">
            ●
          </span>{' '}
          {durationText()} · {props.stepCount} changes · Finish
        </button>

        <button
          type="button"
          class={styles.actionBtn}
          data-part="feedback-shot"
          disabled={props.capturing}
          title="Capture screenshot (Alt+Shift+S)"
          onClick={() => props.onScreenshot()}
        >
          {props.capturing ? 'Capturing…' : 'Screenshot'}
        </button>

        <select
          class={styles.shotModeSelect}
          data-part="feedback-shot-mode"
          aria-label="screenshot capture mode"
          title={windowCheck().ok ? 'Screenshot capture mode' : windowCheck().reason}
          value={props.captureMode}
          onChange={(ev) => props.onModeChange(ev.currentTarget.value as CaptureMode)}
        >
          <For each={CAPTURE_MODES}>
            {(mode) => {
              const disabled = (): boolean => isWindowMode(mode) && !windowCheck().ok;
              return (
                <option
                  value={mode}
                  disabled={disabled()}
                  title={disabled() ? windowCheck().reason : undefined}
                >
                  {CAPTURE_WORDS[mode]}
                </option>
              );
            }}
          </For>
        </select>
      </Show>

      <Show when={props.notice.length > 0}>
        <span class={styles.feedbackNotice} data-part="feedback-notice" role="status" aria-live="polite">
          {props.notice}
        </span>
      </Show>
    </div>
  );
}
