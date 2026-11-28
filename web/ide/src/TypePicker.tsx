// The type picker: the types the registry binds, as one choice. The
// preview draws the picked type once phase 3 lands; today the pick
// stands in the preview pane's line.
//
// The list is the binding table's (src/registry.ts), so the page
// knows what a component could answer — 010 plan phase 1's second
// bullet.

import { For, Match, Switch, type JSX } from 'solid-js';
import { boundTypes, type BindingsState } from './registry';
import styles from './ide.module.css';

export interface TypePickerProps {
  /** The last bindings read, or undefined while it runs. */
  state?: BindingsState;
  /** The picked type's label, or null before the first pick. */
  picked: string | null;
  onPick: (label: string) => void;
}

export function TypePicker(props: TypePickerProps): JSX.Element {
  const types = (): string[] =>
    props.state?.kind === 'ok' ? boundTypes(props.state.bindings) : [];
  const failure = (): string | null =>
    props.state?.kind === 'failed' ? props.state.message : null;

  return (
    <div class={styles.picker} data-part="type-picker">
      <Switch fallback={<p class={styles.note}>reading the binding table…</p>}>
        <Match when={failure()}>
          {(message) => (
            <p class={styles.refusal} data-part="picker-refusal">
              the binding table did not answer: {message()}
            </p>
          )}
        </Match>
        <Match when={props.state?.kind === 'ok' && types().length === 0}>
          <p class={styles.note} data-part="no-bindings">
            the registry binds nothing yet: publish a component, and its types land here.
          </p>
        </Match>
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
      </Switch>
    </div>
  );
}
