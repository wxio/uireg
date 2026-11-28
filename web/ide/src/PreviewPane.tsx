// The preview pane: the picked type's form, with the latest
// successful build plugged in — 002 section 3. The pane keeps the
// last good build while a build fails; the stale line says so, and
// the editor's squiggles say what failed.

import { Show, type JSX } from 'solid-js';
import { AdlForm } from '@uireg/adl-ui/solid';
import type { PreviewState } from './preview';
import styles from './ide.module.css';

export interface PreviewPaneProps {
  state: PreviewState;
  /** The last build failed; the form on screen is the previous one. */
  stale: boolean;
}

/** The status line's words, one per state. */
export function previewStatusLine(state: PreviewState): string {
  switch (state.kind) {
    case 'idle':
      return 'no preview yet: it follows the first successful build.';
    case 'no-type':
      return 'no type picked: the registry binds nothing, and the manifest renders nothing.';
    case 'no-ast':
      return `the page carries no compiled AST for ${state.type}, so there is no form to draw here.`;
    case 'refused':
      return `the module was refused: ${state.message}`;
    case 'form':
      return `drawn against ${state.type}, with the built component plugged in where it matches.`;
  }
}

export function PreviewPane(props: PreviewPaneProps): JSX.Element {
  const form = (): Extract<PreviewState, { kind: 'form' }> | null =>
    props.state.kind === 'form' ? props.state : null;
  return (
    <>
      <p
        class={styles.note}
        data-part="preview-status"
        data-state={props.state.kind}
        classList={{ [styles.refusal]: props.state.kind === 'refused' }}
      >
        {previewStatusLine(props.state)}
      </p>
      <Show when={props.stale}>
        <p class={styles.refusal} data-part="preview-stale">
          the last build failed; this is the previous successful build.
        </p>
      </Show>
      <Show when={form()} keyed>
        {(s) => (
          <div class={styles.previewBox} data-part="preview-box">
            <AdlForm veditor={s.veditor} />
          </div>
        )}
      </Show>
    </>
  );
}
