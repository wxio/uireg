// The manifest pane: uireg.json as a form, not raw JSON — 002
// section 1. Each box writes the whole text back through
// writeManifest, so the editor's uireg.json tab shows every edit made
// here, and an edit there lands in these boxes.

import { createEffect, Show, type JSX } from 'solid-js';
import { listOf, readManifest, writeManifest, type ManifestFields } from './manifest';
import styles from './ide.module.css';

export interface ManifestPaneProps {
  /** The current uireg.json text, from the file set. */
  text: string;
  /** Takes the whole new text; the owner writes the file set. */
  onText: (text: string) => void;
}

/**
 * One text box of the form. The box is uncontrolled while it is
 * focused: a list box's value normalises as it round-trips through
 * the JSON ("a," re-joins as "a"), and a controlled box would fight
 * the caret over it. An outside edit — the uireg.json tab — still
 * lands, because the box is not focused then.
 */
function Box(props: {
  label: string;
  field: string;
  value: string;
  onValue: (raw: string) => void;
}): JSX.Element {
  let input!: HTMLInputElement;
  createEffect(() => {
    const v = props.value;
    if (document.activeElement !== input) input.value = v;
  });
  return (
    <label class={styles.manifestRow}>
      <span class={styles.manifestLabel}>{props.label}</span>
      <input
        class={styles.manifestInput}
        data-manifest-field={props.field}
        ref={input}
        onInput={(e) => props.onValue(e.currentTarget.value)}
      />
    </label>
  );
}

export function ManifestPane(props: ManifestPaneProps): JSX.Element {
  const state = () => readManifest(props.text);
  const fields = (): ManifestFields | null => {
    const s = state();
    return s.kind === 'ok' ? s.fields : null;
  };
  const patch = (p: Partial<ManifestFields>): void => {
    const next = writeManifest(props.text, p);
    if (next !== null) props.onText(next);
  };
  return (
    <div data-part="manifest">
      <Show when={state().kind === 'bad'}>
        <p class={styles.refusal} data-part="manifest-refusal">
          uireg.json does not parse; fix it in the editor.{' '}
          {state().kind === 'bad' ? (state() as { message: string }).message : ''}
        </p>
      </Show>
      <Show when={fields()}>
        {(f) => (
          <div class={styles.manifestForm}>
            <Box label="name" field="name" value={f().name} onValue={(v) => patch({ name: v })} />
            <Box
              label="version"
              field="version"
              value={f().version}
              onValue={(v) => patch({ version: v })}
            />
            <Box
              label="summary"
              field="summary"
              value={f().summary}
              onValue={(v) => patch({ summary: v })}
            />
            <Box label="api" field="api" value={f().api} onValue={(v) => patch({ api: v })} />
            <Box
              label="renders"
              field="renders"
              value={f().renders.join(', ')}
              onValue={(v) => patch({ renders: listOf(v) })}
            />
            <Box
              label="keys"
              field="keys"
              value={f().keys.join(', ')}
              onValue={(v) => patch({ keys: listOf(v) })}
            />
            <Box
              label="peers"
              field="peers"
              value={f().peers.join(', ')}
              onValue={(v) => patch({ peers: listOf(v) })}
            />
          </div>
        )}
      </Show>
    </div>
  );
}
