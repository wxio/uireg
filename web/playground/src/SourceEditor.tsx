// CodeMirror 6 ADL source editor component for the playground.
//
// Keeps one EditorState per module id so switching modules preserves
// undo history, cursor position, and selection. Syncs external document
// replacements without firing a feedback loop through onChange.

import { createEffect, onCleanup, onMount, untrack, type JSX } from 'solid-js';
import { EditorView } from '@codemirror/view';
import { EditorState } from '@codemirror/state';
import { basicSetup } from 'codemirror';
import { lintGutter, setDiagnostics } from '@codemirror/lint';

import { adlExtensions, diagnosticsFromCompileError } from './adlLang';

export interface SourceEditorProps {
  /** Identifier of the active module; keys the per-module EditorState map. */
  moduleId: string;
  /** Current ADL text of the active module. */
  value: string;
  /** Current compile error string, or null when the source compiles. */
  error: string | null;
  /** Fires on user edits with the updated full document text. */
  onChange: (text: string) => void;
  /** Optional class name applied to the editor host container. */
  class?: string;
  /** Accessible label for the editable content element. */
  ariaLabel?: string;
  /**
   * Live module ids in the workspace. When provided, cached states for
   * ids outside this list are deleted so removed modules do not leak.
   */
  liveIds?: readonly string[];
}

export function SourceEditor(props: SourceEditorProps): JSX.Element {
  let host!: HTMLDivElement;
  let view: EditorView | undefined;
  let current = '';
  let syncing = false;
  const states = new Map<string, EditorState>();

  const makeState = (id: string, text: string): EditorState => {
    const held = states.get(id);
    if (held !== undefined) {
      return held;
    }
    const label = untrack(() => props.ariaLabel ?? 'the ADL source');
    const created = EditorState.create({
      doc: text,
      extensions: [
        basicSetup,
        lintGutter(),
        ...adlExtensions(),
        EditorView.contentAttributes.of({
          'aria-label': label,
          spellcheck: 'false',
        }),
        EditorView.updateListener.of((update) => {
          if (current !== '') {
            states.set(current, update.state);
          }
          if (update.docChanged && !syncing) {
            props.onChange(update.state.doc.toString());
          }
        }),
      ],
    });
    states.set(id, created);
    return created;
  };

  onMount(() => {
    view = new EditorView({ parent: host });
  });

  onCleanup(() => {
    view?.destroy();
    view = undefined;
    states.clear();
  });

  // Switch active module state and apply external value replacements.
  createEffect(() => {
    const id = props.moduleId;
    const text = props.value;
    if (view === undefined || id === '') {
      return;
    }
    if (id !== current) {
      if (current !== '') {
        states.set(current, view.state);
      }
      current = id;
      view.setState(makeState(id, text));
    }
    const held = view.state.doc.toString();
    if (held !== text) {
      syncing = true;
      try {
        view.dispatch({
          changes: {
            from: 0,
            to: held.length,
            insert: text,
          },
        });
      } finally {
        syncing = false;
      }
    }
  });

  // Apply or clear inline lint squiggles for the active module.
  createEffect(() => {
    const id = props.moduleId;
    const error = props.error;
    if (view === undefined || id === '') {
      return;
    }
    view.dispatch(setDiagnostics(view.state, diagnosticsFromCompileError(view.state.doc, error)));
  });

  // Drop cached EditorStates for modules that have been removed.
  createEffect(() => {
    const ids = props.liveIds;
    if (ids === undefined) {
      return;
    }
    const keep = new Set(ids);
    for (const key of states.keys()) {
      if (key !== current && !keep.has(key)) {
        states.delete(key);
      }
    }
  });

  return (
    <div
      class={props.class}
      data-part="source"
      data-module={props.moduleId}
      ref={host}
    />
  );
}
