// The form: the one component an application mounts.
//
// It owns the editing state. The editor derived from the type is
// pure -- `update` takes a state and gives a state -- so the whole
// of the form's reactivity is one signal here, and every input
// below reads a thunk of a slice of it.

import { Show, createEffect, createSignal, on, type JSX } from 'solid-js';
import type { OVEditor, Validated } from '../model/veditor';
import type { SolidElement } from './SolidFactory';
import styles from './adlui.module.css';

export interface AdlFormProps<T> {
  /** The editor, from `createVEditor` or `createVEditorFor`. */
  veditor: OVEditor<T, SolidElement>;

  /** The value the form opens on. Absent means the empty form. */
  value?: T;

  /** Called whenever the state changes, with the value or the errors. */
  onChange?: (v: Validated<T>) => void;
}

/**
 * A form over one ADL type.
 *
 * Changing `veditor` rebuilds the form: a different type is a
 * different set of inputs, and nothing of the old state belongs to
 * the new type.
 */
export function AdlForm<T>(props: AdlFormProps<T>): JSX.Element {
  return (
    <Show when={props.veditor} keyed>
      {(veditor) => <FormBody veditor={veditor} value={props.value} onChange={props.onChange} />}
    </Show>
  );
}

function FormBody<T>(props: AdlFormProps<T>): JSX.Element {
  const start = (): unknown =>
    props.value === undefined ? props.veditor.initialState : props.veditor.stateFromValue(props.value);
  const [state, setState] = createSignal<unknown>(start());

  // `on` with the state alone: the callback must not subscribe to
  // whatever the consumer reads inside it.
  createEffect(
    on(state, (s) => {
      props.onChange?.(props.veditor.valueFromState(s) as Validated<T>);
    }),
  );

  return (
    <div class={styles.form}>
      {props.veditor.render(state, (event) =>
        setState((s) => props.veditor.update(s, event)),
      )}
    </div>
  );
}
