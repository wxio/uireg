// The editor pane: CodeMirror 6 over the virtual file set, 001
// sections 2 and 5. File tabs over the set; one file in the view at a
// time; the build's errors as squiggles, through src/squiggles.ts.
//
// The view keeps one EditorState per file, so a tab switch keeps each
// file's undo history and selection. An edit lands in the file set
// through onEdit, and the set is the one truth the build reads.

import { createEffect, onCleanup, onMount, untrack, For, type JSX } from 'solid-js';
import { EditorView } from '@codemirror/view';
import { EditorState, type Extension } from '@codemirror/state';
import { basicSetup } from 'codemirror';
import { javascript } from '@codemirror/lang-javascript';
import { css } from '@codemirror/lang-css';
import { json } from '@codemirror/lang-json';
import { lintGutter, setDiagnostics } from '@codemirror/lint';

import type { BuildError } from './build';
import type { FileSet } from './vfs';
import { diagnosticsFor } from './squiggles';
import styles from './ide.module.css';

interface EditorProps {
  files: FileSet;
  paths: string[];
  active: string;
  errors: BuildError[];
  onPick: (path: string) => void;
  onEdit: (path: string, text: string) => void;
}

/** The highlighting one path gets. An .adl file has no mode here; the
 * plain view is enough for the smallest member of the set. */
function languageFor(path: string): Extension[] {
  if (path.endsWith('.tsx') || path.endsWith('.jsx')) {
    return [javascript({ typescript: true, jsx: true })];
  }
  if (path.endsWith('.ts')) return [javascript({ typescript: true })];
  if (path.endsWith('.css')) return [css()];
  if (path.endsWith('.json')) return [json()];
  return [];
}

export function Editor(props: EditorProps): JSX.Element {
  let host!: HTMLDivElement;
  let view: EditorView | undefined;
  // The path the view holds right now; the update listener writes
  // edits against it, whatever props.active is about to become.
  let current = '';
  const states = new Map<string, EditorState>();

  const stateFor = (path: string, text: string): EditorState => {
    const held = states.get(path);
    if (held !== undefined) return held;
    const made = EditorState.create({
      doc: text,
      extensions: [
        basicSetup,
        lintGutter(),
        ...languageFor(path),
        EditorView.updateListener.of((update) => {
          states.set(current, update.state);
          if (update.docChanged) {
            props.onEdit(current, update.state.doc.toString());
          }
        }),
      ],
    });
    states.set(path, made);
    return made;
  };

  onMount(() => {
    view = new EditorView({ parent: host });
  });
  onCleanup(() => view?.destroy());

  // The tab switch, and the outside edit. The effect tracks the
  // active file's text as well as its path: a door that replaces the
  // file set, and the manifest pane writing uireg.json, must land in
  // the view. A keystroke does not loop — the update listener wrote
  // the same text to the set, so the comparison below finds nothing
  // to do and the caret stands.
  createEffect(() => {
    const path = props.active;
    const text = props.files[path] ?? '';
    if (view === undefined || path === '') return;
    if (path !== current) {
      current = path;
      view.setState(stateFor(path, untrack(() => props.files[path] ?? '')));
    }
    const held = view.state.doc.toString();
    if (held !== text) {
      view.dispatch({
        changes: {
          from: 0,
          to: held.length,
          insert: text,
        },
      });
    }
  });

  // The squiggles: the active file's errors, as lint diagnostics.
  createEffect(() => {
    const path = props.active;
    const errors = props.errors;
    if (view === undefined || path === '') return;
    view.dispatch(setDiagnostics(view.state, diagnosticsFor(view.state.doc, path, errors)));
  });

  return (
    <div class={styles.editor} data-part="editor">
      <nav class={styles.tabs} data-part="file-tabs">
        <For each={props.paths}>
          {(path) => (
            <button
              class={styles.tab}
              type="button"
              data-tab={path}
              data-active={path === props.active ? 'yes' : 'no'}
              onClick={() => props.onPick(path)}
            >
              {path}
            </button>
          )}
        </For>
      </nav>
      <div class={styles.editorHost} data-part="editor-host" ref={host} />
    </div>
  );
}
