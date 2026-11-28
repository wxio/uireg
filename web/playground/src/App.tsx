// The page: the three panes and the bar, controls that stay put.
//
//   - the source: the sample's ADL, read-only, with the picker
//     above it. The pane unlocks the day the in-tab compiler lands
//     (PRD section 4): an edit that compiles nothing is a lie, so
//     today there is no edit.
//   - the form: what adl-ui's walk builds from the compiled AST,
//     with each type a registry binds drawn by that registry's
//     component (src/loader.ts).
//   - the value: the form's value, as ADL JSON, live.
//   - the bar: the registry base, and one line per loaded component
//     (src/RegistryBar.tsx).

import {
  For,
  createMemo,
  createResource,
  createSignal,
  untrack,
  type JSX,
} from 'solid-js';
import type { OVEditor, SolidElement, Validated } from '@uireg/adl-ui';
import { formStateOf, sampleTypes, type FormState } from './form';
import { loadComponents, type LoaderDeps } from './loader';
import { configuredRegistry, registryBase } from './registry';
import { samples } from './samples';
import { FormPane } from './FormPane';
import { RegistryBar } from './RegistryBar';
import { ValuePane } from './ValuePane';
import styles from './playground.module.css';

export interface AppProps {
  /** Optional loader dependencies, injected by tests. */
  loaderDeps?: LoaderDeps;
}

interface TaggedValue {
  veditor: OVEditor<unknown, SolidElement>;
  value: Validated<unknown>;
}

export function App(props: AppProps): JSX.Element {
  const [picked, setPicked] = createSignal(0);
  const sample = createMemo(() => samples[picked()]);
  const [emitted, setEmitted] = createSignal<TaggedValue | null>(null);

  // The registry base, PRD section 3: `?registry=` in the page's URL
  // first, then the service's /config.json, then the fallback. The
  // bar names it, and the loader asks it.
  const [configured] = createResource(configuredRegistry);
  const registry = createMemo(() =>
    registryBase(window.location.search, configured() ?? null),
  );

  // The loader, PRD section 5: one resolve per sample and base, then
  // fetch, digest, blob, import. It never throws; a refusal is a line
  // of the bar. While it runs — and when nothing answers — the form
  // draws with the built-in widgets.
  const [load] = createResource(
    () => ({ base: registry(), sample: sample() }),
    (src) => loadComponents<JSX.Element>(src.base, sampleTypes(src.sample), props.loaderDeps),
  );

  // While a new sample's load is in flight, `load()` still answers
  // the last one. A component is keyed by the types it renders, so a
  // stale one matches nothing of a sample that lacks them.
  const state = createMemo<FormState>(() => formStateOf(sample(), load()?.loaded ?? []));

  // Derive the active value synchronously from the active editor so a
  // form swap never hands an older form's value to the new serializer.
  const value = createMemo<Validated<unknown> | null>(() => {
    const s = state();
    const entry = emitted();
    if (s.kind !== 'form' || entry === null || entry.veditor !== s.veditor) {
      return null;
    }
    return entry.value;
  });

  // Ignore events from an editor that is no longer active.
  const onFormChange = (
    veditor: OVEditor<unknown, SolidElement>,
    next: Validated<unknown>,
  ): void => {
    const s = untrack(state);
    if (s.kind !== 'form' || s.veditor !== veditor) return;
    setEmitted({ veditor, value: next });
  };

  return (
    <main class={styles.page}>
      <header class={styles.head}>
        <h1 class={styles.title}>the playground</h1>
        <p class={styles.sub}>
          a sample's ADL, the form drawn from its compiled AST, and the value it holds
        </p>
        <p class={styles.warning} data-part="warning">
          <strong>This is not a sandbox.</strong> A component the registry binds runs on
          this origin with the page's full authority, and it may call the registry this
          page points at.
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
          <FormPane state={state()} onChange={onFormChange} />
        </section>
        <section class={styles.pane} data-pane="value">
          <h2 class={styles.paneHead}>the value</h2>
          <ValuePane state={state()} value={value()} />
        </section>
      </div>
      <RegistryBar base={registry()} result={load()} />
    </main>
  );
}
