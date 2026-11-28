// The value pane: the form's value, as ADL JSON, live.
//
// It follows the form. With no form on screen there is no value, so
// the pane is empty in the waiting and failed states; while the form
// does not hold a value, it shows the reasons instead.

import { type JSX } from 'solid-js';
import type { Validated } from '@uireg/adl-ui';
import type { FormState } from './form';
import styles from './playground.module.css';

export interface ValuePaneProps {
  state: FormState;
  value: Validated<unknown> | null;
}

type Shown = { state: 'empty' } | { state: 'invalid'; text: string } | { state: 'value'; text: string };

export function ValuePane(props: ValuePaneProps): JSX.Element {
  const shown = (): Shown => {
    const s = props.state;
    if (s.kind !== 'form' || props.value === null) return { state: 'empty' };
    if (!props.value.isValid) {
      return { state: 'invalid', text: props.value.errors.join('\n') };
    }
    try {
      return {
        state: 'value',
        text: JSON.stringify(s.toJson(props.value.value), null, 2),
      };
    } catch (e) {
      return {
        state: 'invalid',
        text: e instanceof Error ? e.message : String(e),
      };
    }
  };

  const text = (): string => {
    const s = shown();
    return s.state === 'empty' ? '' : s.text;
  };

  return (
    <pre class={styles.value} data-part="value" data-state={shown().state}>
      {text()}
    </pre>
  );
}
