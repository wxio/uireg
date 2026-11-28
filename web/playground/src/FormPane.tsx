// The form pane: a status line, then the box.
//
// The box holds the form in the `form` state, and one line in the
// other two -- PRD section 2's table. The status line is always
// there, and `data-state` carries the state's name for a test and a
// stylesheet.

import { Show, type JSX } from 'solid-js';
import { AdlForm, type OVEditor, type SolidElement, type Validated } from '@uireg/adl-ui';
import { statusText, type FormState } from './form';
import styles from './playground.module.css';

export interface FormPaneProps {
  state: FormState;
  /** The form's value as it is edited, paired with the editor that emitted it. */
  onChange?: (veditor: OVEditor<unknown, SolidElement>, v: Validated<unknown>) => void;
}

export function FormPane(props: FormPaneProps): JSX.Element {
  const failed = (): Extract<FormState, { kind: 'failed' }> | null =>
    props.state.kind === 'failed' ? props.state : null;
  const form = (): Extract<FormState, { kind: 'form' }> | null =>
    props.state.kind === 'form' ? props.state : null;

  return (
    <>
      <p class={styles.status} data-part="form-status" data-state={props.state.kind}>
        {statusText(props.state.kind)}
      </p>
      <div class={styles.box} data-part="form-box">
        <Show when={props.state.kind === 'waiting'}>
          <p class={styles.line} data-part="form-line">
            no form yet: the compiler has not answered.
          </p>
        </Show>
        <Show when={failed()}>
          {(s) => (
            <p class={styles.line} data-part="form-line">
              {s().message}
            </p>
          )}
        </Show>
        <Show when={form()} keyed>
          {(s) => (
            <AdlForm
              veditor={s.veditor}
              onChange={(v) => props.onChange?.(s.veditor, v)}
            />
          )}
        </Show>
      </div>
    </>
  );
}
