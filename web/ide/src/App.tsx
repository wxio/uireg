// The shell: the regions the later phases fill — 010 plan phases 1
// and 2.
//
//   - the editor pane: live now (phase 2). CodeMirror over the virtual
//     file set; an edit runs the debounced loop — the Solid transform
//     here, esbuild behind POST /v1/build — and the build's errors
//     come back as squiggles and as the status region's list.
//   - the preview pane: phase 3's loader lands here; today it names
//     the picked type.
//   - the type picker: live. It reads the binding table through the
//     service, so the page knows what a component could answer.
//   - the bar: the registry the service speaks to, from ./config.json.

import {
  createEffect,
  createMemo,
  createResource,
  createSignal,
  onCleanup,
  For,
  Show,
  type JSX,
} from 'solid-js';
import { createStore } from 'solid-js/store';

import { configuredRegistry, fetchBindings, boundTypes } from './registry';
import { TypePicker } from './TypePicker';
import { Editor } from './Editor';
import { seedFiles, EDITABLE_PATHS, type FileSet } from './vfs';
import { buildFileSet, BUILD_DEBOUNCE_MS, type BuildState } from './build';
import styles from './ide.module.css';

/** The status region's one line, per state. */
export function buildStatusLine(state: BuildState): string {
  switch (state.kind) {
    case 'idle':
      return 'not built yet';
    case 'building':
      return 'building…';
    case 'built':
      return `built: component.js ${state.js.length} bytes, component.css ${state.css.length} bytes, ${state.ms} ms`;
    case 'failed':
      return state.errors.length === 1 ? '1 error' : `${state.errors.length} errors`;
    case 'unreachable':
      return `the build route did not answer: ${state.message}`;
  }
}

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

  // The virtual file set, 001 section 5: the one truth the editor
  // edits and the loop builds.
  const [files, setFiles] = createStore<FileSet>(seedFiles());
  const [active, setActive] = createSignal<string>(EDITABLE_PATHS[0]);
  const [build, setBuild] = createSignal<BuildState>({ kind: 'idle' });
  const [edits, setEdits] = createSignal(0);

  // The loop: an edit arms the timer; the pause runs the build; a
  // newer run wins over a slower older one.
  let timer: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;
  const runBuild = async (): Promise<void> => {
    const mine = ++generation;
    setBuild({ kind: 'building' });
    const result = await buildFileSet({ ...files });
    if (mine === generation) setBuild(result);
  };
  createEffect(() => {
    edits();
    clearTimeout(timer);
    timer = setTimeout(() => void runBuild(), BUILD_DEBOUNCE_MS);
  });
  onCleanup(() => clearTimeout(timer));

  const onEdit = (path: string, text: string): void => {
    setFiles(path, text);
    setEdits((n) => n + 1);
  };

  const errors = createMemo(() => {
    const state = build();
    return state.kind === 'failed' ? state.errors : [];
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
          <Editor
            files={files}
            paths={[...EDITABLE_PATHS]}
            active={active()}
            errors={errors()}
            onPick={setActive}
            onEdit={onEdit}
          />
          <p
            class={styles.buildStatus}
            data-part="build-status"
            data-kind={build().kind}
          >
            {buildStatusLine(build())}
          </p>
          <Show when={errors().length > 0}>
            <ul class={styles.buildErrors} data-part="build-errors">
              <For each={errors()}>
                {(e) => (
                  <li data-part="build-error">
                    {e.file}:{e.line}:{e.column} {e.message}
                  </li>
                )}
              </For>
            </ul>
          </Show>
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
