// The page: the three panes and the bar, controls that stay put.
//
//   - the source: multi-module CodeMirror 6 ADL editor, seeded with
//     the bundled samples plus user-created modules, compiled in the
//     tab by `@uireg/adl-ui/compiler`, with a declaration picker
//     whenever at least one renderable declaration exists.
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
import {
  createCustomModule,
  deleteCustomModule,
  initialModules,
  isModifiedSample,
  isValidModuleName,
  nextModuleName,
  resetBuiltInModule,
  updateModuleDecl,
  updateModuleSource,
  type SourceModule,
} from './modules';
import { configuredRegistry, registryBase } from './registry';
import { FormPane } from './FormPane';
import { RegistryBar } from './RegistryBar';
import { SourceEditor } from './SourceEditor';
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
  const seeded = initialModules();
  const initialFirst = seeded[0];
  const initialCompiled = runCompile(initialFirst.source);
  const initialDecl =
    initialCompiled.kind === 'compiled'
      ? pickDecl(
          renderableDecls(initialCompiled.modules, initialCompiled.requested),
          initialFirst.decl,
        )
      : initialFirst.decl;
  const initialList =
    initialDecl !== initialFirst.decl
      ? updateModuleDecl(seeded, initialFirst.id, initialDecl)
      : seeded;
  const initialTarget: ResolveTarget =
    initialCompiled.kind === 'compiled'
      ? targetOf(initialCompiled.modules, initialCompiled.requested)
      : { types: [], rendererKeys: [], signature: '|' };

  const [modules, setModules] = createSignal<SourceModule[]>(initialList);
  const [activeId, setActiveId] = createSignal<string>(initialFirst.id);
  const [compileState, setCompileState] = createSignal<CompileState>(initialCompiled);
  const [resolveTarget, setResolveTarget] = createSignal<ResolveTarget>(initialTarget);
  const [emitted, setEmitted] = createSignal<TaggedValue | null>(null);

  const [showNewForm, setShowNewForm] = createSignal(false);
  const [newModuleName, setNewModuleName] = createSignal('');
  const [newModuleError, setNewModuleError] = createSignal<string | null>(null);

  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(timer));

  const activeModule = createMemo<SourceModule>(() => {
    const list = modules();
    const id = activeId();
    return list.find((m) => m.id === id) ?? list[0];
  });

  const liveIds = createMemo<string[]>(() => modules().map((m) => m.id));

  const compileError = createMemo<string | null>(() => {
    const c = compileState();
    return c.kind === 'failed' ? c.message : null;
  });

  const updateResolveTarget = (compiledModules: ModuleMap, requested: string[]): void => {
    const next = targetOf(compiledModules, requested);
    if (next.signature !== untrack(resolveTarget).signature) {
      setResolveTarget(next);
    }
  };

  // Switch active module atomically and compile immediately with no debounce.
  const activateModule = (
    nextList: SourceModule[],
    targetId: string,
    extra?: () => void,
  ): void => {
    clearTimeout(timer);
    timer = undefined;
    const target = nextList.find((m) => m.id === targetId);
    if (target === undefined) return;
    const compiled = runCompile(target.source);
    let finalList = nextList;
    if (compiled.kind === 'compiled') {
      const nextChoices = renderableDecls(compiled.modules, compiled.requested);
      const chosen = pickDecl(nextChoices, target.decl);
      if (chosen !== target.decl) {
        finalList = updateModuleDecl(nextList, target.id, chosen);
      }
    }
    batch(() => {
      setModules(finalList);
      setActiveId(target.id);
      setCompileState(compiled);
      if (compiled.kind === 'compiled') {
        updateResolveTarget(compiled.modules, compiled.requested);
      }
      extra?.();
    });
  };

  const onSelectModule = (id: string): void => {
    activateModule(untrack(modules), id);
  };

  // Source editor: enter `waiting` immediately and debounce the compile.
  const onSourceInput = (nextText: string): void => {
    clearTimeout(timer);
    const editedId = untrack(activeId);
    batch(() => {
      setModules((prev) => updateModuleSource(prev, editedId, nextText));
      setCompileState({ kind: 'waiting' });
    });
    const delay = props.quietMs ?? QUIET_MS;
    timer = setTimeout(() => {
      timer = undefined;
      if (untrack(activeId) !== editedId) return;
      const compiled = runCompile(nextText);
      batch(() => {
        setCompileState(compiled);
        if (compiled.kind === 'compiled') {
          const nextChoices = renderableDecls(compiled.modules, compiled.requested);
          const currentDecl = untrack(activeModule).decl;
          const chosen = pickDecl(nextChoices, currentDecl);
          if (chosen !== currentDecl) {
            setModules((prev) => updateModuleDecl(prev, editedId, chosen));
          }
          updateResolveTarget(compiled.modules, compiled.requested);
        }
      });
    }, delay);
  };

  const onSelectDecl = (decl: string | null): void => {
    const id = untrack(activeId);
    setModules((prev) => updateModuleDecl(prev, id, decl));
  };

  const onToggleNewForm = (): void => {
    batch(() => {
      setShowNewForm((open) => !open);
      setNewModuleName('');
      setNewModuleError(null);
    });
  };

  const onCancelNewModule = (): void => {
    batch(() => {
      setShowNewForm(false);
      setNewModuleName('');
      setNewModuleError(null);
    });
  };

  const onCreateModule = (ev: Event): void => {
    ev.preventDefault();
    const list = untrack(modules);
    const candidate = nextModuleName(list, untrack(newModuleName));
    if (!isValidModuleName(candidate)) {
      setNewModuleError(`"${candidate}" is not a valid ADL module name`);
      return;
    }
    const { modules: nextList, created } = createCustomModule(list, candidate);
    activateModule(nextList, created.id, () => {
      setShowNewForm(false);
      setNewModuleName('');
      setNewModuleError(null);
    });
  };

  const onResetModule = (): void => {
    const id = untrack(activeId);
    const nextList = resetBuiltInModule(untrack(modules), id);
    activateModule(nextList, id);
  };

  const onDeleteModule = (): void => {
    const id = untrack(activeId);
    const { modules: nextList, nextActiveId } = deleteCustomModule(untrack(modules), id);
    if (nextActiveId === null) return;
    activateModule(nextList, nextActiveId);
  };

  const choices = createMemo<DeclChoice[]>(() => {
    const c = compileState();
    return c.kind === 'compiled' ? renderableDecls(c.modules, c.requested) : [];
  });

  const activeDecl = createMemo<string | null>(() => {
    const c = compileState();
    const current = activeModule().decl;
    if (c.kind !== 'compiled') return current;
    return pickDecl(renderableDecls(c.modules, c.requested), current);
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
    const decl = pickDecl(available, activeModule().decl);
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
            <span>the module</span>
            <select
              class={styles.picker}
              data-part="picker"
              ref={(el) => {
                // Keep the selected option synced after module list changes.
                createEffect(() => {
                  modules();
                  el.value = activeId();
                });
              }}
              onChange={(e) => onSelectModule(e.currentTarget.value)}
            >
              <For each={modules()}>
                {(m) => <option value={m.id}>{m.title}</option>}
              </For>
            </select>
          </label>
          <div class={styles.sourceActions}>
            <button
              type="button"
              class={styles.actionBtn}
              data-part="new-module"
              onClick={onToggleNewForm}
            >
              New module
            </button>
            <Show when={isModifiedSample(activeModule())}>
              <button
                type="button"
                class={styles.actionBtn}
                data-part="reset-module"
                onClick={onResetModule}
              >
                Reset
              </button>
            </Show>
            <Show when={!activeModule().builtIn}>
              <button
                type="button"
                class={styles.actionBtn}
                data-part="delete-module"
                onClick={onDeleteModule}
              >
                Delete
              </button>
            </Show>
          </div>
          <Show when={showNewForm()}>
            <form
              class={styles.newModuleForm}
              data-part="new-module-form"
              onSubmit={onCreateModule}
            >
              <div class={styles.newModuleRow}>
                <input
                  class={styles.newModuleInput}
                  data-part="new-module-name"
                  type="text"
                  aria-label="new module name"
                  placeholder="custom"
                  value={newModuleName()}
                  onInput={(e) => {
                    setNewModuleName(e.currentTarget.value);
                    setNewModuleError(null);
                  }}
                />
                <button
                  type="submit"
                  class={styles.actionBtn}
                  data-part="new-module-create"
                >
                  Create
                </button>
                <button
                  type="button"
                  class={styles.actionBtn}
                  data-part="new-module-cancel"
                  onClick={onCancelNewModule}
                >
                  Cancel
                </button>
              </div>
              <Show when={newModuleError() !== null}>
                <p class={styles.newModuleError} data-part="new-module-error">
                  {newModuleError()}
                </p>
              </Show>
            </form>
          </Show>
          <Show when={choices().length >= 1}>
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
                    el.value = activeDecl() ?? '';
                  });
                }}
                onChange={(e) => onSelectDecl(e.currentTarget.value || null)}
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
          <SourceEditor
            moduleId={activeModule().id}
            value={activeModule().source}
            error={compileError()}
            onChange={onSourceInput}
            liveIds={liveIds()}
            class={styles.sourceEditor}
            ariaLabel="the ADL source"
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
