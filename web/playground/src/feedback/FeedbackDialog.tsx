// Native <dialog> for reviewing, annotating, and submitting a feedback report.
//
// Lets the user choose kind, enter title and description, caption/edit/remove
// screenshots, resume recording, discard, download flat files, or submit to
// the playground backend. Contains zero voice or audio controls.

import { For, Index, Show, createEffect, createSignal, onCleanup, type JSX } from 'solid-js';
import styles from '../playground.module.css';
import type { FeedbackKind } from './recording';
import { promptLine } from './report';
import type { CapturedShot, Saved } from './reportSink';
import { CAPTURE_WORDS } from './windowShot';

/** Props for FeedbackDialog. */
export interface FeedbackDialogProps {
  open: boolean;
  stepCount: number;
  kind: FeedbackKind;
  title: string;
  description: string;
  shots: readonly CapturedShot[];
  submitting: boolean;
  result: Saved | null;
  error: string | null;
  onKindChange: (kind: FeedbackKind) => void;
  onTitleChange: (title: string) => void;
  onDescriptionChange: (description: string) => void;
  onShotCaption: (id: string, caption: string) => void;
  onEditShot: (id: string) => void;
  onRemoveShot: (id: string) => void;
  onKeepRecording: () => void;
  onDiscard: () => void;
  onDownload: () => void;
  onSubmit: () => void;
  onClose: () => void;
}

const KINDS: readonly { readonly value: FeedbackKind; readonly label: string }[] = [
  { value: 'bug', label: 'Bug' },
  { value: 'idea', label: 'Idea' },
  { value: 'question', label: 'Question' },
];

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

function ShotThumb(props: { blob: Blob; alt: string }): JSX.Element {
  const [src, setSrc] = createSignal<string>('');

  createEffect(() => {
    const blob = props.blob;
    if (typeof URL.createObjectURL !== 'function') {
      setSrc('');
      return;
    }
    const url = URL.createObjectURL(blob);
    setSrc(url);
    onCleanup(() => {
      if (typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(url);
      }
    });
  });

  return <img class={styles.shotThumb} src={src()} alt={props.alt} />;
}

export function FeedbackDialog(props: FeedbackDialogProps): JSX.Element {
  let dialogEl: HTMLDialogElement | undefined;
  const [copied, setCopied] = createSignal(false);

  createEffect(() => {
    const el = dialogEl;
    if (el === undefined) return;
    if (props.open) {
      openDialog(el);
    } else {
      closeDialog(el);
      setCopied(false);
    }
  });

  createEffect(() => {
    props.result;
    setCopied(false);
  });

  const isSavedOnServer = (): boolean => props.result?.where === 'server';

  const onCopyPrompt = async (): Promise<void> => {
    const res = props.result;
    if (res === null || res.where !== 'server') return;
    const line = promptLine(props.kind, res.path);
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(line);
      }
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <dialog
      ref={dialogEl}
      class={styles.feedbackDialog}
      data-part="feedback-dialog"
      aria-label="Send playground feedback"
      onCancel={(ev) => {
        ev.preventDefault();
        if (isSavedOnServer()) {
          props.onClose();
        } else {
          props.onKeepRecording();
        }
      }}
    >
      <div class={styles.dialogHeader}>
        <h3 class={styles.dialogTitle}>Feedback report</h3>
        <span class={styles.shotModeTag}>
          {props.stepCount} {props.stepCount === 1 ? 'change' : 'changes'} · {props.shots.length}{' '}
          {props.shots.length === 1 ? 'screenshot' : 'screenshots'}
        </span>
      </div>

      <div class={styles.dialogForm}>
        <div class={styles.dialogRow}>
          <label class={styles.dialogField}>
            <span>Kind</span>
            <select
              class={styles.dialogSelect}
              data-part="feedback-kind"
              disabled={isSavedOnServer()}
              value={props.kind}
              onChange={(ev) => props.onKindChange(ev.currentTarget.value as FeedbackKind)}
            >
              <For each={KINDS}>{(k) => <option value={k.value}>{k.label}</option>}</For>
            </select>
          </label>

          <label class={`${styles.dialogField} ${styles.dialogFieldGrow}`}>
            <span>Title</span>
            <input
              type="text"
              class={styles.dialogInput}
              data-part="feedback-title"
              placeholder="Short summary of what happened"
              disabled={isSavedOnServer()}
              value={props.title}
              onInput={(ev) => props.onTitleChange(ev.currentTarget.value)}
            />
          </label>
        </div>

        <label class={styles.dialogField}>
          <span>Description</span>
          <textarea
            class={styles.dialogTextarea}
            data-part="feedback-description"
            rows={4}
            placeholder="Describe what you expected and what happened instead"
            disabled={isSavedOnServer()}
            value={props.description}
            onInput={(ev) => props.onDescriptionChange(ev.currentTarget.value)}
          />
        </label>

        <div class={styles.dialogField}>
          <span>Screenshots ({props.shots.length})</span>
          <Show
            when={props.shots.length > 0}
            fallback={<p class={styles.note}>No screenshots captured yet. Press Alt+Shift+S to add one.</p>}
          >
            <ul class={styles.shotList} data-part="feedback-shots">
              <Index each={props.shots}>
                {(shot, index) => (
                  <li class={styles.shotRow} data-part="feedback-shot-row">
                    <ShotThumb
                      blob={shot().editedPng ?? shot().png}
                      alt={shot().caption.trim() || `Screenshot ${index + 1}`}
                    />
                    <div class={styles.shotMeta}>
                      <span class={styles.shotModeTag}>
                        #{index + 1} · {CAPTURE_WORDS[shot().mode]}
                        <Show when={shot().editedPng !== undefined}> (edited)</Show>
                      </span>
                      <input
                        type="text"
                        class={styles.dialogInput}
                        data-part="shot-caption"
                        aria-label={`Screenshot ${index + 1} caption`}
                        placeholder="Caption (optional)"
                        disabled={isSavedOnServer()}
                        value={shot().caption}
                        onInput={(ev) => props.onShotCaption(shot().id, ev.currentTarget.value)}
                      />
                    </div>
                    <div class={styles.shotActions}>
                      <button
                        type="button"
                        class={styles.actionBtn}
                        data-part="shot-edit"
                        disabled={isSavedOnServer()}
                        onClick={() => props.onEditShot(shot().id)}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        class={`${styles.actionBtn} ${styles.dangerBtn}`}
                        data-part="shot-remove"
                        disabled={isSavedOnServer()}
                        onClick={() => props.onRemoveShot(shot().id)}
                      >
                        Remove
                      </button>
                    </div>
                  </li>
                )}
              </Index>
            </ul>
          </Show>
        </div>

        <Show when={props.result !== null || props.error !== null}>
          <div
            class={
              props.error !== null
                ? `${styles.feedbackResult} ${styles.feedbackResultError}`
                : styles.feedbackResult
            }
            data-part="feedback-result"
            role="status"
          >
            <Show when={props.error !== null}>
              <p class={styles.line}>Could not save to server: {props.error}</p>
              <div class={styles.dialogFooterGroup}>
                <button
                  type="button"
                  class={`${styles.actionBtn} ${styles.primaryBtn}`}
                  data-part="feedback-fallback-download"
                  onClick={() => props.onDownload()}
                >
                  Download files
                </button>
              </div>
            </Show>

            <Show when={props.result?.where === 'server' ? props.result : null}>
              {(saved) => (
                <>
                  <p class={styles.line}>
                    Saved report to{' '}
                    <code class={styles.feedbackResultPath}>{saved().path}</code>
                  </p>
                  <Show when={(saved().notSent?.length ?? 0) > 0}>
                    <ul class={styles.feedbackNotSent}>
                      <For each={saved().notSent}>
                        {(item) => (
                          <li>
                            Not uploaded: {item.name} ({item.reason})
                          </li>
                        )}
                      </For>
                    </ul>
                  </Show>
                  <div class={styles.dialogFooterGroup}>
                    <button
                      type="button"
                      class={styles.actionBtn}
                      data-part="feedback-copy-prompt"
                      onClick={() => void onCopyPrompt()}
                    >
                      {copied() ? 'Copied prompt' : 'Copy prompt'}
                    </button>
                    <button
                      type="button"
                      class={`${styles.actionBtn} ${styles.primaryBtn}`}
                      data-part="feedback-close"
                      onClick={() => props.onClose()}
                    >
                      Close
                    </button>
                  </div>
                </>
              )}
            </Show>

            <Show when={props.result?.where === 'download' ? props.result : null}>
              {(dl) => (
                <>
                  <p class={styles.line}>
                    Downloaded <code class={styles.feedbackResultPath}>{dl().files[0]}</code>
                    <Show when={dl().files.length > 1}>
                      {' '}
                      and {dl().files.length - 1} more{' '}
                      {dl().files.length - 1 === 1 ? 'file' : 'files'}.
                    </Show>
                  </p>
                  <div class={styles.dialogFooterGroup}>
                    <button
                      type="button"
                      class={`${styles.actionBtn} ${styles.primaryBtn}`}
                      data-part="feedback-close"
                      onClick={() => props.onClose()}
                    >
                      Close
                    </button>
                  </div>
                </>
              )}
            </Show>
          </div>
        </Show>
      </div>

      <Show when={!isSavedOnServer()}>
        <div class={styles.dialogFooter}>
          <div class={styles.dialogFooterGroup}>
            <button
              type="button"
              class={styles.actionBtn}
              data-part="feedback-keep"
              disabled={props.submitting}
              onClick={() => props.onKeepRecording()}
            >
              Keep recording
            </button>
            <button
              type="button"
              class={`${styles.actionBtn} ${styles.dangerBtn}`}
              data-part="feedback-discard"
              disabled={props.submitting}
              onClick={() => props.onDiscard()}
            >
              Discard
            </button>
          </div>
          <div class={styles.dialogFooterGroup}>
            <button
              type="button"
              class={styles.actionBtn}
              data-part="feedback-download"
              disabled={props.submitting}
              onClick={() => props.onDownload()}
            >
              Download
            </button>
            <button
              type="button"
              class={`${styles.actionBtn} ${styles.primaryBtn}`}
              data-part="feedback-submit"
              disabled={props.submitting}
              onClick={() => props.onSubmit()}
            >
              {props.submitting ? 'Submitting…' : 'Submit'}
            </button>
          </div>
        </div>
      </Show>
    </dialog>
  );
}
