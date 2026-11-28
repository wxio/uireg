// The shell: the regions the later phases fill, minimal but real —
// 010 plan phase 1.
//
//   - the editor pane: phase 2's CodeMirror lands here.
//   - the preview pane: phase 3's debounced build and loader land
//     here; today it names the picked type.
//   - the type picker: live now. It reads the binding table through
//     the service, so the page knows what a component could answer.
//   - the bar: the registry the service speaks to, from
//     ./config.json.

import { createMemo, createResource, createSignal, type JSX } from 'solid-js';
import { configuredRegistry, fetchBindings, boundTypes } from './registry';
import { TypePicker } from './TypePicker';
import styles from './ide.module.css';

export function App(): JSX.Element {
  // The registry the bar names: the service's flag, read once. null
  // while it loads, or where no service answers (the dev server).
  const [configured] = createResource(() => configuredRegistry());

  // The binding table, through the service. One read at open; a
  // later phase refreshes it when a publish lands.
  const [bindings] = createResource(() => fetchBindings());

  // The picked type: the first bound one until a pick. The preview
  // draws it from phase 3 on.
  const [pickedExplicitly, setPicked] = createSignal<string | null>(null);
  const picked = createMemo<string | null>(() => {
    const state = bindings();
    const first = state?.kind === 'ok' ? (boundTypes(state.bindings)[0] ?? null) : null;
    return pickedExplicitly() ?? first;
  });

  return (
    <main class={styles.page}>
      <header class={styles.head}>
        <h1 class={styles.title}>the ide</h1>
        <p class={styles.sub}>
          develop a component where the registry is: files, build, preview, publish
        </p>
        <p class={styles.warning} data-part="warning">
          <strong>This is not a sandbox.</strong> This service builds and runs what it is
          sent, on this origin, with the page's full authority — and its client can
          publish to the registry it names below.
        </p>
      </header>
      <div class={styles.panes}>
        <section class={styles.pane} data-pane="editor">
          <h2 class={styles.paneHead}>the editor</h2>
          <p class={styles.note} data-part="editor-note">
            the editor lands in phase 2: CodeMirror over the component's editable files,
            with the build's errors as squiggles.
          </p>
        </section>
        <section class={styles.pane} data-pane="preview">
          <h2 class={styles.paneHead}>the preview</h2>
          <TypePicker state={bindings()} picked={picked()} onPick={setPicked} />
          <p class={styles.note} data-part="preview-note">
            {picked() === null
              ? 'the preview lands in phase 3: the built component, drawn against the picked type.'
              : `the preview lands in phase 3: the built component, drawn against ${picked()}.`}
          </p>
        </section>
      </div>
      <footer class={styles.bar} data-part="bar">
        <p class={styles.registryLine} data-part="registry-base">
          the registry this service speaks to:{' '}
          <code>{configured() ?? 'unknown — no service answered /config.json'}</code>
        </p>
      </footer>
    </main>
  );
}
