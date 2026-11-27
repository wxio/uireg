// The page: three panes, controls that stay put.
//
//   - the source: the sample's ADL, read-only, with the picker
//     above it. The pane unlocks the day the in-tab compiler lands
//     (PRD section 4): an edit that compiles nothing is a lie, so
//     today there is no edit.
//   - the form: what adl-ui's walk builds from the compiled AST.
//   - the value: the form's value, as ADL JSON, live.
//
// The registry bar is phase 3's, and is not here yet.

import { For, createEffect, createMemo, createSignal, on, type JSX } from 'solid-js';
import type { Validated } from '@uireg/adl-ui';
import { formStateOf, type FormState } from './form';
import { samples } from './samples';
import { FormPane } from './FormPane';
import { ValuePane } from './ValuePane';
import styles from './playground.module.css';

export function App(): JSX.Element {
  const [picked, setPicked] = createSignal(0);
  const sample = createMemo(() => samples[picked()]);
  const state = createMemo<FormState>(() => formStateOf(sample()));
  const [value, setValue] = createSignal<Validated<unknown> | null>(null);

  // A new sample is a new form, and nothing of the old value belongs
  // to it. The form's own onChange refills it after the swap.
  createEffect(on(state, () => setValue(null), { defer: true }));

  return (
    <main class={styles.page}>
      <header class={styles.head}>
        <h1 class={styles.title}>the playground</h1>
        <p class={styles.sub}>
          a sample's ADL, the form drawn from its compiled AST, and the value it holds
        </p>
      </header>
      <div class={styles.panes}>
        <section class={styles.pane} data-pane="source">
          <h2 class={styles.paneHead}>the source</h2>
          <label class={styles.pickerRow}>
            <span>the sample</span>
            <select
              class={styles.picker}
              data-part="picker"
              onChange={(e) => setPicked(Number(e.currentTarget.value))}
            >
              <For each={samples}>
                {(s, i) => <option value={i()}>{s.title}</option>}
              </For>
            </select>
          </label>
          <pre class={styles.source} data-part="source">
            {sample().source}
          </pre>
          <p class={styles.note} data-part="source-note">
            read-only until the in-tab compiler lands; the form is drawn from the AST
            `adlc` compiled from this text at build time.
          </p>
        </section>
        <section class={styles.pane} data-pane="form">
          <h2 class={styles.paneHead}>the form</h2>
          <FormPane state={state()} onChange={setValue} />
        </section>
        <section class={styles.pane} data-pane="value">
          <h2 class={styles.paneHead}>the value</h2>
          <ValuePane state={state()} value={value()} />
        </section>
      </div>
    </main>
  );
}
