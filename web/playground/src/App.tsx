// The page: the three panes and the bar, controls that stay put.
//
//   - the source: editable ADL text, seeded by the sample picker and
//     compiled in the tab by `@uireg/adl-ui/compiler`, with a
//     declaration picker when the source declares more than one
//     renderable type.
//   - the form: what adl-ui's walk builds from the compiled AST,
//     with each type or `@CustomRenderer` key a registry binds drawn
//     by that registry's component (src/loader.ts).
//   - the value: the form's value, as ADL JSON, live.
//   - the bar: the registry base, and one line per loaded component
//     (src/RegistryBar.tsx).

import {
  For,
  Show,
  batch,
  createEffect,
  createMemo,
  createResource,
  createSignal,
  onCleanup,
  untrack,
  type JSX,
} from 'solid-js';
import type { OVEditor, SolidElement, Validated } from '@uireg/adl-ui';
import { compileAdl } from '@uireg/adl-ui/compiler';
import { declChoices, type DeclChoice, type ModuleMap } from '@uireg/adl-ui/model';
import {
  customRendererKeys,
  formStateOf,
  moduleTypes,
  pickDecl,
  renderableDecls,
  type FormState,
} from './form';
import { loadComponents, type LoaderDeps } from './loader';
import { configuredRegistry, registryBase } from './registry';
import { samples } from './samples';
import { FormPane } from './FormPane';
import { RegistryBar } from './RegistryBar';
import { ValuePane } from './ValuePane';
import styles from './playground.module.css';

/** Milliseconds after the last keystroke before the in-tab compiler runs. */
export const QUIET_MS = 250;

export interface AppProps {
  /** Optional loader dependencies, injected by tests. */
  loaderDeps?: LoaderDeps;
  /** Debounce delay in milliseconds after a keystroke. Defaults to QUIET_MS (250). */
  quietMs?: number;
}

interface TaggedValue {
  veditor: OVEditor<unknown, SolidElement>;
  value: Validated<unknown>;
}

type CompileState =
  | { kind: 'waiting' }
  | { kind: 'failed'; message: string }
  | { kind: 'compiled'; modules: ModuleMap; requested: string[] };

interface ResolveTarget {
  types: string[];
  rendererKeys: string[];
  signature: string;
}

function runCompile(text: string): CompileState {
  const result = compileAdl(text);
  if (!result.ok) {
    return { kind: 'failed', message: result.error };
  }
  return { kind: 'compiled', modules: result.modules, requested: result.requested };
}

function targetOf(modules: ModuleMap, requested: string[]): ResolveTarget {
  const types = moduleTypes(modules);
  const rendererKeys = customRendererKeys(modules, requested);
  return {
    types,
    rendererKeys,
    signature: `${types.join(',')}|${rendererKeys.join(',')}`,
  };
}

export function App(props: AppProps): JSX.Element {
  const initialSample = samples[0];
  const initialCompiled = runCompile(initialSample.source);
  const initialDecl =
    initialCompiled.kind === 'compiled'
      ? pickDecl(
          renderableDecls(initialCompiled.modules, initialCompiled.requested),
          initialSample.decl,
        )
      : null;
  const initialTarget: ResolveTarget =
    initialCompiled.kind === 'compiled'
      ? targetOf(initialCompiled.modules, initialCompiled.requested)
      : { types: [], rendererKeys: [], signature: '|' };

  const [pickedSample, setPickedSample] = createSignal(0);
  const [source, setSource] = createSignal(initialSample.source);
  const [compileState, setCompileState] = createSignal<CompileState>(initialCompiled);
  const [pickedDecl, setPickedDecl] = createSignal<string | null>(initialDecl);
  const [resolveTarget, setResolveTarget] = createSignal<ResolveTarget>(initialTarget);
  const [emitted, setEmitted] = createSignal<TaggedValue | null>(null);

  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(timer));

  const updateResolveTarget = (modules: ModuleMap, requested: string[]): void => {
    const next = targetOf(modules, requested);
    if (next.signature !== untrack(resolveTarget).signature) {
      setResolveTarget(next);
    }
  };

  // Sample picker: replace source text and compile immediately with no debounce.
  const onSelectSample = (index: number): void => {
    clearTimeout(timer);
    timer = undefined;
    const next = samples[index];
    if (next === undefined) return;
    const compiled = runCompile(next.source);
    batch(() => {
      setPickedSample(index);
      setSource(next.source);
      setCompileState(compiled);
      if (compiled.kind === 'compiled') {
        const nextChoices = renderableDecls(compiled.modules, compiled.requested);
        setPickedDecl(pickDecl(nextChoices, next.decl));
        updateResolveTarget(compiled.modules, compiled.requested);
      } else {
        setPickedDecl(null);
      }
    });
  };

  // Source textarea: enter `waiting` immediately and debounce the compile.
  const onSourceInput = (nextText: string): void => {
    clearTimeout(timer);
    batch(() => {
      setSource(nextText);
      setCompileState({ kind: 'waiting' });
    });
    const delay = props.quietMs ?? QUIET_MS;
    timer = setTimeout(() => {
      timer = undefined;
      const compiled = runCompile(nextText);
      batch(() => {
        setCompileState(compiled);
        if (compiled.kind === 'compiled') {
          const nextChoices = renderableDecls(compiled.modules, compiled.requested);
          setPickedDecl(pickDecl(nextChoices, untrack(pickedDecl)));
          updateResolveTarget(compiled.modules, compiled.requested);
        }
      });
    }, delay);
  };

  const choices = createMemo<DeclChoice[]>(() => {
    const c = compileState();
    return c.kind === 'compiled' ? renderableDecls(c.modules, c.requested) : [];
  });

  // The registry base: `?registry=` in the page's URL first, then the
  // service's /config.json, then the fallback. The bar names it, and
  // the loader asks it.
  const [configured] = createResource(configuredRegistry);
  const registry = createMemo(() =>
    registryBase(window.location.search, configured() ?? null),
  );

  // Key the loader on `(registry, sortedTypeNames, sortedRendererKeys)`
  // as a string so field-only edits and transient `waiting` states keep
  // the same key and do not re-fetch `/v1/resolve` or flicker loaded
  // components.
  const loaderKey = createMemo(() => `${registry()}\0${resolveTarget().signature}`);
  const [load] = createResource(loaderKey, () => {
    const target = untrack(resolveTarget);
    return loadComponents<JSX.Element>(
      untrack(registry),
      target.types,
      props.loaderDeps,
      target.rendererKeys,
    );
  });

  const state = createMemo<FormState>(() => {
    const c = compileState();
    if (c.kind === 'waiting') return { kind: 'waiting' };
    if (c.kind === 'failed') return { kind: 'failed', message: c.message };
    const available = renderableDecls(c.modules, c.requested);
    if (available.length === 0) {
      const all = declChoices(c.modules, c.requested);
      return {
        kind: 'failed',
        message:
          all.length === 0
            ? 'the source declares no type to draw a form for'
            : 'no renderable declaration: every declared type takes type parameters',
      };
    }
    const decl = pickDecl(available, pickedDecl());
    if (decl === null) {
      return { kind: 'failed', message: 'the source declares no type to draw a form for' };
    }
    return formStateOf(c.modules, decl, load()?.loaded ?? []);
  });

  // Derive the active value synchronously from the active editor so a
  // form swap never hands an older form's value to the new serializer.
  const value = createMemo<Validated<unknown> | null>(() => {
    const s = state();
    const entry = emitted();
    if (s.kind !== 'form' || entry === null || entry.veditor !== s.veditor) {
      return null;
    }
    return entry.value;
  });

  // Ignore events from an editor that is no longer active.
  const onFormChange = (
    veditor: OVEditor<unknown, SolidElement>,
    next: Validated<unknown>,
  ): void => {
    const s = untrack(state);
    if (s.kind !== 'form' || s.veditor !== veditor) return;
    setEmitted({ veditor, value: next });
  };

  return (
    <main class={styles.page}>
      <header class={styles.head}>
        <h1 class={styles.title}>the playground</h1>
        <p class={styles.sub}>
          edit ADL in the tab, see the form drawn live, and read the value it holds
        </p>
        <p class={styles.warning} data-part="warning">
          <strong>This is not a sandbox.</strong> A component the registry binds runs on
          this origin with the page's full authority, and it may call the registry this
          page points at.
        </p>
      </header>
      <div class={styles.panes}>
        <section class={styles.pane} data-pane="source">
          <h2 class={styles.paneHead}>the source</h2>
          <label class={styles.pickerRow}>
            <span>the sample</span>
            <select
              class={styles.picker}
              data-part="picker"
              value={pickedSample()}
              onChange={(e) => onSelectSample(Number(e.currentTarget.value))}
            >
              <For each={samples}>
                {(s, i) => <option value={i()}>{s.title}</option>}
              </For>
            </select>
          </label>
          <Show when={choices().length > 1}>
            <label class={styles.pickerRow}>
              <span>the declaration</span>
              <select
                class={styles.picker}
                data-part="decl-picker"
                ref={(el) => {
                  // Options are replaced on every compile, and a browser
                  // clears a select whose options went, so write the
                  // value back after each change.
                  createEffect(() => {
                    choices();
                    el.value = pickedDecl() ?? '';
                  });
                }}
                onChange={(e) => setPickedDecl(e.currentTarget.value || null)}
              >
                <For each={choices()}>
                  {(c) => (
                    <option value={c.key}>
                      {c.form} {c.key}
                    </option>
                  )}
                </For>
              </select>
            </label>
          </Show>
          <textarea
            class={styles.source}
            data-part="source"
            aria-label="the ADL source"
            spellcheck={false}
            rows={14}
            value={source()}
            onInput={(e) => onSourceInput(e.currentTarget.value)}
          />
        </section>
        <section class={styles.pane} data-pane="form">
          <h2 class={styles.paneHead}>the form</h2>
          <FormPane state={state()} onChange={onFormChange} />
        </section>
        <section class={styles.pane} data-pane="value">
          <h2 class={styles.paneHead}>the value</h2>
          <ValuePane state={state()} value={value()} />
        </section>
      </div>
      <RegistryBar base={registry()} result={load()} />
    </main>
  );
}
