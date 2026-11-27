// The registry bar, PRD section 5: the base the page asks, one line
// per loaded component — type, component, version, store — and one
// loud line per refusal.
//
// The store column joins the resolve to the index's store field.
// Against an index without the field the cell is blank, not wrong.

import { For, Show, type JSX } from 'solid-js';
import type { LoadResult } from './loader';
import styles from './playground.module.css';

export interface RegistryBarProps {
  /** The base the page asks; src/registry.ts decides it. */
  base: string;
  /** What the last load did, or undefined while it runs. */
  result?: LoadResult<JSX.Element>;
}

export function RegistryBar(props: RegistryBarProps): JSX.Element {
  const loaded = (): LoadResult<JSX.Element>['loaded'] => props.result?.loaded ?? [];
  const refusals = (): string[] => props.result?.refusals ?? [];

  return (
    <footer class={styles.bar} data-part="registry-bar">
      <p class={styles.registryLine} data-part="registry-base">
        the registry: <code>{props.base}</code> — <code>?registry=&lt;url&gt;</code> in
        this page's URL points it elsewhere
      </p>
      <Show
        when={loaded().length > 0}
        fallback={
          <p class={styles.note} data-part="no-loaded">
            no component loaded: the form draws with the built-in widgets.
          </p>
        }
      >
        <table class={styles.barTable} data-part="loaded">
          <thead>
            <tr>
              <th>type</th>
              <th>component</th>
              <th>version</th>
              <th>store</th>
            </tr>
          </thead>
          <tbody>
            <For each={loaded()}>
              {(l) => (
                <tr data-part="loaded-line" data-type={l.typeName}>
                  <td>{l.typeName}</td>
                  <td>{l.component}</td>
                  <td>{l.version}</td>
                  <td data-part="store">{l.store}</td>
                </tr>
              )}
            </For>
          </tbody>
        </table>
      </Show>
      <For each={refusals()}>
        {(r) => (
          <p class={styles.refusal} data-part="loader-refusal">
            refused: {r}
          </p>
        )}
      </For>
    </footer>
  );
}
