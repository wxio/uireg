// The type picker: the types the preview could draw, as one choice.
//
// The list is the draft's own renders first — the manifest pane's
// types, what the person is building — then the binding table's
// (src/registry.ts), so the page also offers what a published
// component could answer. The preview draws the picked one.

import { createMemo, For, Match, Show, Switch, type JSX } from 'solid-js';
import { boundTypes, type BindingsState } from './registry';
import styles from './ide.module.css';

export interface TypePickerProps {
  /** The last bindings read, or undefined while it runs. */
  state?: BindingsState;
  /** The draft's own types, listed before the bound ones. */
  extras?: string[];
  /** The picked type's label, or null before the first pick. */
  picked: string | null;
  onPick: (label: string) => void;
}

/** The choices, each type once: the extras first, then the bound. */
export function pickerChoices(extras: string[], state?: BindingsState): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const bound = state?.kind === 'ok' ? boundTypes(state.bindings) : [];
  for (const label of [...extras, ...bound]) {
    if (label === '' || seen.has(label)) continue;
    seen.add(label);
    out.push(label);
  }
  return out;
}

export function TypePicker(props: TypePickerProps): JSX.Element {
  const types = createMemo(() => pickerChoices(props.extras ?? [], props.state));
  const failure = (): string | null =>
    props.state?.kind === 'failed' ? props.state.message : null;

  return (
    <div class={styles.picker} data-part="type-picker">
      <Show when={failure()}>
        {(message) => (
          <p class={styles.refusal} data-part="picker-refusal">
            the binding table did not answer: {message()}
          </p>
        )}
      </Show>
      <Switch fallback={<p class={styles.note}>reading the binding table…</p>}>
        <Match when={types().length > 0}>
          <label class={styles.pickerRow}>
            <span>the type</span>
            <select
              class={styles.pickerSelect}
              data-part="picker-select"
              onChange={(e) => props.onPick(e.currentTarget.value)}
            >
              <For each={types()}>
                {(label) => (
                  <option value={label} selected={label === props.picked}>
                    {label}
                  </option>
                )}
              </For>
            </select>
          </label>
        </Match>
        <Match when={props.state !== undefined}>
          <p class={styles.note} data-part="no-bindings">
            nothing to draw yet: the registry binds nothing, and the manifest renders nothing.
          </p>
        </Match>
      </Switch>
    </div>
  );
}
