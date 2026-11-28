// The builder page: the four panes of 002 section 1, controls that
// stay put.
//
//   - the editor pane: file tabs over the virtual file set, CodeMirror
//     in the view, the doors of 002 section 2 above it — blank (the
//     scaffold's sample, rendered by the service), fork (a bundled
//     example's source), paste (a directory dropped onto the pane).
//   - the preview pane: 002 section 3. An edit runs the debounced
//     build; a success is hash-checked, imported from a blob URL
//     (the page's Solid through the import map), and drawn against
//     the picked type with the component plugged in. A failed build
//     keeps the last good preview, marked stale.
//   - the manifest pane: uireg.json as a form, not raw JSON.
//   - the build pane: the status, the errors in the one shape, the
//     sizes and the hashes.
//
// The bar names the registry the service speaks to, from ./config.json.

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
import { createStore, reconcile } from 'solid-js/store';

import { configuredRegistry, fetchBindings } from './registry';
import { TypePicker, pickerChoices } from './TypePicker';
import { Editor } from './Editor';
import { ManifestPane } from './ManifestPane';
import { PreviewPane } from './PreviewPane';
import { seedFiles, pathsOf, type FileSet } from './vfs';
import { buildFileSet, BUILD_DEBOUNCE_MS, type BuildState } from './build';
import { blankDoor, forks, entriesFromDataTransfer, fileSetFromEntries } from './doors';
import { publishFlow, publishStatusLine, type PublishState } from './drafts';
import { rendersOf } from './manifest';
import { previewStateOf, type BuiltModule, type PreviewDeps, type PreviewState } from './preview';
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

export interface AppProps {
  /** What a test injects under the preview: jsdom cannot import a
   * blob URL, so the import step is injectable through here. */
  previewDeps?: PreviewDeps;
}

export function App(props: AppProps): JSX.Element {
  // The registry the bar names: the service's flag, read once. null
  // while it loads, or where no service answers (the dev server).
  const [configured] = createResource(() => configuredRegistry());

  // The binding table, through the service: one read at open, and a
  // re-read when a publish lands, so the picker sees the new keys.
  const [bindings, { refetch: refetchBindings }] = createResource(() => fetchBindings());

  // The virtual file set, 001 section 5: the one truth the editor
  // edits, the doors replace, and the loop builds.
  const [files, setFiles] = createStore<FileSet>(seedFiles());
  const paths = createMemo(() => pathsOf({ ...files }));
  const [active, setActive] = createSignal<string>('src/index.tsx');
  const [build, setBuild] = createSignal<BuildState>({ kind: 'idle' });
  const [edits, setEdits] = createSignal(0);
  const [doorStatus, setDoorStatus] = createSignal<string | null>(null);

  // The picked type: the draft's own renders first, then the bound
  // types; the first choice until a pick. A door resets the pick, so
  // a fork opens on its own type.
  const manifestText = (): string => files['uireg.json'] ?? '';
  const extras = createMemo(() => rendersOf(manifestText()));
  const [pickedExplicitly, setPicked] = createSignal<string | null>(null);
  const picked = createMemo<string | null>(
    () => pickedExplicitly() ?? pickerChoices(extras(), bindings())[0] ?? null,
  );

  // The preview: the latest successful build, and whether the form on
  // screen is older than the last attempt.
  const [lastBuilt, setLastBuilt] = createSignal<BuiltModule | null>(null);
  const [preview, setPreview] = createSignal<PreviewState>({ kind: 'idle' });
  const [previewStale, setPreviewStale] = createSignal(false);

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

  // A success feeds the preview; a failure marks the last good form
  // stale and leaves it on screen — 002 section 3.
  createEffect(() => {
    const state = build();
    if (state.kind === 'built') {
      setLastBuilt({
        js: state.js,
        jsHash: state.jsHash,
        css: state.css,
        cssHash: state.cssHash,
      });
      setPreviewStale(false);
    }
    if (state.kind === 'failed' || state.kind === 'unreachable') {
      setPreviewStale(preview().kind === 'form');
    }
  });

  // The preview follows the latest successful build and the pick. The
  // form reloads per build — the module is re-imported and the value
  // state resets; 002 leaves the swap-in-place door open for a
  // dispose contract the host does not have yet.
  let previewGeneration = 0;
  createEffect(() => {
    const built = lastBuilt();
    const type = picked();
    if (built === null) return;
    const mine = ++previewGeneration;
    void previewStateOf(type, built, props.previewDeps).then((state) => {
      if (mine === previewGeneration) setPreview(state);
    });
  });

  const onEdit = (path: string, text: string): void => {
    setFiles(path, text);
    setEdits((n) => n + 1);
  };

  // One door opened: the set replaced whole, the tabs and the pick
  // reset, the loop armed.
  const openFiles = (next: FileSet, opened: string): void => {
    setFiles(reconcile({ ...next }));
    setActive(pathsOf(next)[0] ?? '');
    setPicked(null);
    setBuild({ kind: 'idle' });
    setLastBuilt(null);
    setPreview({ kind: 'idle' });
    setPreviewStale(false);
    setDoorStatus(opened);
    setEdits((n) => n + 1);
  };

  const openBlank = async (): Promise<void> => {
    const result = await blankDoor();
    if (result.kind === 'failed') {
      setDoorStatus(`the blank door failed: ${result.message}`);
      return;
    }
    openFiles(result.files, result.opened);
  };

  const onDrop = async (e: DragEvent): Promise<void> => {
    e.preventDefault();
    if (e.dataTransfer === null) return;
    const entries = await entriesFromDataTransfer(e.dataTransfer);
    const { files: dropped, skipped } = fileSetFromEntries(entries);
    if (Object.keys(dropped).length === 0) {
      setDoorStatus('the drop held nothing editable: src/ sources, adl/ and uireg.json are taken.');
      return;
    }
    openFiles(
      dropped,
      `pasted ${Object.keys(dropped).length} files` +
        (skipped.length > 0 ? `; ${skipped.length} skipped` : ''),
    );
  };

  // The publish door, 002 section 5: save the set as a draft on the
  // service, build it there, publish through the service's client —
  // one explicit operation, apart from the edit loop.
  const [publish, setPublish] = createSignal<PublishState>({ kind: 'idle' });
  const runPublish = async (): Promise<void> => {
    if (publish().kind === 'working') return;
    const state = await publishFlow({ ...files }, fetch, (step) =>
      setPublish({ kind: 'working', step }),
    );
    setPublish(state);
    if (state.kind === 'published') void refetchBindings();
  };

  const errors = createMemo(() => {
    const state = build();
    return state.kind === 'failed' ? state.errors : [];
  });

  const built = (): Extract<BuildState, { kind: 'built' }> | null => {
    const state = build();
    return state.kind === 'built' ? state : null;
  };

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
          publish to the registry it names below. The preview runs your unreviewed code.
        </p>
      </header>
      <div class={styles.panes}>
        <section
          class={styles.pane}
          data-pane="editor"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => void onDrop(e)}
        >
          <h2 class={styles.paneHead}>the editor</h2>
          <nav class={styles.doors} data-part="doors">
            <button
              class={styles.door}
              type="button"
              data-door="blank"
              onClick={() => void openBlank()}
            >
              blank
            </button>
            <For each={forks}>
              {(fork) => (
                <button
                  class={styles.door}
                  type="button"
                  data-door={`fork-${fork.name}`}
                  onClick={() =>
                    openFiles(
                      fork.files,
                      `forked ${fork.name} — the bundled example's source; a published package carries built members, not src/`,
                    )
                  }
                >
                  {fork.label}
                </button>
              )}
            </For>
            <span class={styles.note}>…or drop a component's directory on this pane</span>
          </nav>
          <Show when={doorStatus()}>
            {(status) => (
              <p class={styles.note} data-part="door-status">
                {status()}
              </p>
            )}
          </Show>
          <Editor
            files={files}
            paths={paths()}
            active={active()}
            errors={errors()}
            onPick={setActive}
            onEdit={onEdit}
          />
        </section>
        <section class={styles.pane} data-pane="preview">
          <h2 class={styles.paneHead}>the preview</h2>
          <TypePicker
            state={bindings()}
            extras={extras()}
            picked={picked()}
            onPick={setPicked}
          />
          <PreviewPane state={preview()} stale={previewStale()} />
        </section>
        <section class={styles.pane} data-pane="manifest">
          <h2 class={styles.paneHead}>the manifest</h2>
          <ManifestPane
            text={manifestText()}
            onText={(text) => onEdit('uireg.json', text)}
          />
        </section>
        <section class={styles.pane} data-pane="build">
          <h2 class={styles.paneHead}>the build</h2>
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
          <Show when={built()}>
            {(s) => (
              <ul class={styles.buildHashes} data-part="build-hashes">
                <li>
                  component.js <code>{s().jsHash.slice(0, 12)}</code>
                </li>
                <Show when={s().css !== ''}>
                  <li>
                    component.css <code>{s().cssHash.slice(0, 12)}</code>
                  </li>
                </Show>
              </ul>
            )}
          </Show>
          <div class={styles.publish} data-part="publish">
            <button
              class={styles.door}
              type="button"
              data-part="publish-button"
              disabled={publish().kind === 'working'}
              onClick={() => void runPublish()}
            >
              publish to the registry
            </button>
            <p
              class={styles.note}
              data-part="publish-status"
              data-kind={publish().kind}
            >
              {publishStatusLine(publish())}
            </p>
          </div>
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
