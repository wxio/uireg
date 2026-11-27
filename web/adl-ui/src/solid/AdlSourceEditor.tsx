// The ADL source editor: the editor for `rules.ValueType`.
//
// It is **the whole value of the `type_` branch**, so a caller
// picks it by branch and no registry is involved. Four parts: the
// source field, the status line, the declaration picker and the
// preview form.
//
// # The compile is a prop
//
// This component talks to no worker and fetches no wasm. `compile`
// comes in, and what it does -- a worker, a server, a stub in a
// test -- is the caller's. That is what keeps the package's test
// run free of `adlc.wasm`, which is 18 MB, and it is what lets the
// host fetch the compiler lazily on the first open.
//
// # It opens on the source, and falls back to the printer
//
// `AdlType` stores three things: the source, the declaration, and
// the compiled AST. A type the modeller wrote has all three, and the
// editor opens on `source`. A type that arrived from an import, or
// from a hand-edited document, can have an AST and no source: then
// the editor opens on **the pretty printer's output** over the
// stored AST (`model/prettyPrint.ts`), so
// there is always text to edit.
//
// # What the preview is for
//
// The form under the source is the form a value of that type will
// be edited with. A modeller writes `struct Money { String ccy;
// Double amt; }` and sees the two boxes in the same dialog. It is
// the payoff of step 03, and it is read-only in the sense that
// matters: nothing typed in it is stored.

import {
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  on,
  onCleanup,
  type JSX,
} from 'solid-js';
import {
  createVEditorFor,
  declChoices,
  modulesFromJson,
  resolverFromModules,
  typeExprOf,
  type DeclChoice,
  type ModuleMap,
} from '../model/index';
import { printModules } from '../model/prettyPrint';
import { AdlForm } from './AdlForm';
import { solidFactory } from './SolidFactory';
import styles from './AdlSourceEditor.module.css';

// --- what crosses the edge -------------------------------------------

/** The members of `rules.AdlType`, as the generated TypeScript holds them. */
export interface AdlTypeValue {
  source: string;
  decl: string;
  ast: string;
}

/** `rules.ValueType`, as the generated TypeScript holds it. */
export type ValueTypeValue = { kind: 'none' } | { kind: 'adl'; value: AdlTypeValue };

/** What one good compile left behind. */
export interface Compiled {
  /** The combined AST as JSON. It is what `AdlType.ast` stores. */
  ast: string;
  /** That JSON, read into values. */
  modules: ModuleMap;
  /** The modules the source itself declared, which the picker lists. */
  requested: string[];
}

/** A compile's answer: the AST, or the compiler's message. */
export type CompileAnswer = { ok: true; compiled: Compiled } | { ok: false; error: string };

/** The compile, as a prop. The caller decides where it runs. */
export type CompileFn = (source: string) => Promise<CompileAnswer>;

/** The four states of the status line. */
export type EditorStatus =
  | { kind: 'loading' }
  | { kind: 'compiling' }
  | { kind: 'compiled'; declarations: number }
  | { kind: 'failed'; message: string };

/** The status line's words. The dialog's foot reads the same value. */
export function statusText(status: EditorStatus): string {
  switch (status.kind) {
    case 'loading':
      return 'the compiler is loading…';
    case 'compiling':
      return 'compiling…';
    case 'compiled':
      return `compiled · ${status.declarations} ${
        status.declarations === 1 ? 'declaration' : 'declarations'
      }`;
    case 'failed':
      return status.message;
  }
}

/** How long the editor waits after the last keystroke. */
export const QUIET_MS = 600;

export interface AdlSourceEditorProps {
  /** The stored value the editor opens on. */
  value: ValueTypeValue;
  /** The compile. See the file's header: it is a prop on purpose. */
  compile: CompileFn;
  /**
   * Whether the compiler is there. `false` holds the status line at
   * `the compiler is loading…` and compiles nothing, which is the
   * first open of a session while `adlc.wasm` is fetched.
   */
  compilerReady?: boolean;
  /** Milliseconds after the last keystroke. 600 by default. */
  quietMs?: number;
  /**
   * The value as it stands, or `null` while the source does not
   * compile. The dialog refuses `save` on `null`.
   */
  onChange?: (value: ValueTypeValue | null) => void;
  /** The status, for a foot that says why `save` is refused. */
  onStatus?: (status: EditorStatus) => void;
}

export function AdlSourceEditor(props: AdlSourceEditorProps): JSX.Element {
  const stored = (): AdlTypeValue | null =>
    props.value.kind === 'adl' ? props.value.value : null;

  const [text, setText] = createSignal(openingText(stored()));
  const [compiled, setCompiled] = createSignal<Compiled | null>(fromStore(stored()));
  const [failed, setFailed] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);
  const [picked, setPicked] = createSignal<string | null>(stored()?.decl ?? null);

  const choices = createMemo<DeclChoice[]>(() => {
    const c = compiled();
    return c === null ? [] : declChoices(c.modules, c.requested).filter(renderable);
  });

  const choice = createMemo(() => choices().find((c) => c.key === picked()) ?? null);

  const status = createMemo<EditorStatus>(() => {
    if (props.compilerReady === false) return { kind: 'loading' };
    if (busy()) return { kind: 'compiling' };
    const message = failed();
    if (message !== null) return { kind: 'failed', message };
    return { kind: 'compiled', declarations: choices().length };
  });

  // --- the compile, one per quiet period -----------------------------

  let timer: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;
  onCleanup(() => clearTimeout(timer));

  const run = async (source: string, mine: number): Promise<void> => {
    const answer = await props.compile(source);
    if (mine !== generation) return;
    setBusy(false);
    if (!answer.ok) {
      setFailed(answer.error);
      return;
    }
    setFailed(null);
    setCompiled(answer.compiled);
    // Keep the declaration on screen where the edit did not remove it.
    const next = declChoices(answer.compiled.modules, answer.compiled.requested).filter(renderable);
    const keep = next.find((c) => c.key === picked());
    setPicked((keep ?? next[0])?.key ?? null);
  };

  // `on` with the text alone: the effect must not re-run because the
  // compile wrote a signal it read.
  createEffect(
    on(
      text,
      (source, previous) => {
        if (previous === undefined) return; // the opening text is not a keystroke
        clearTimeout(timer);
        generation += 1;
        if (props.compilerReady === false) return;
        if (source.trim() === '') {
          setBusy(false);
          setFailed(null);
          setCompiled(null);
          setPicked(null);
          return;
        }
        setBusy(true);
        const mine = generation;
        timer = setTimeout(() => {
          void run(source, mine);
        }, props.quietMs ?? QUIET_MS);
      },
      { defer: false },
    ),
  );

  // --- what goes out --------------------------------------------------

  createEffect(() => props.onStatus?.(status()));

  createEffect(() => {
    const c = compiled();
    const ch = choice();
    if (c === null || ch === null || failed() !== null || busy()) {
      props.onChange?.(null);
      return;
    }
    props.onChange?.({
      kind: 'adl',
      value: { source: text(), decl: ch.key, ast: c.ast },
    });
  });

  // --- the preview ----------------------------------------------------

  const veditor = createMemo(() => {
    const c = compiled();
    const ch = choice();
    if (c === null || ch === null) return null;
    try {
      return createVEditorFor(typeExprOf(ch), resolverFromModules(c.modules), solidFactory());
    } catch {
      return null;
    }
  });

  return (
    <div class={styles.editor}>
      <textarea
        class={styles.source}
        data-part="source"
        aria-label="the ADL source"
        spellcheck={false}
        rows={10}
        value={text()}
        onInput={(e) => setText(e.currentTarget.value)}
      />
      <p class={styles.status} data-part="status" data-state={status().kind}>
        {statusText(status())}
      </p>
      <Show when={choices().length > 1}>
        <label class={styles.pickerRow}>
          <span class={styles.pickerLabel}>the declaration</span>
          <select
            class={styles.picker}
            data-part="picker"
            ref={(el) => {
              // The options are replaced on every compile, and a
              // browser clears a select whose options went, so the
              // value is written back after each change.
              createEffect(() => {
                choices();
                el.value = picked() ?? '';
              });
            }}
            onChange={(e) => setPicked(e.currentTarget.value || null)}
          >
            <For each={choices()}>
              {(c) => (
                <option value={c.key}>
                  {c.form} {c.name}
                </option>
              )}
            </For>
          </select>
        </label>
      </Show>
      <div class={styles.preview} data-part="preview">
        <p class={styles.previewHead}>the form a value of this type is edited with</p>
        <Show
          when={veditor()}
          fallback={<p class={styles.hint}>{hint(status())}</p>}
        >
          {(ve) => <AdlForm veditor={ve()} />}
        </Show>
      </div>
    </div>
  );
}

// --- the opening text -------------------------------------------------

/**
 * The text the editor opens on: the stored source, or the printed
 * AST when there is no source.
 */
export function openingText(stored: AdlTypeValue | null): string {
  if (stored === null) return '';
  if (stored.source.trim() !== '') return stored.source;
  const read = readStore(stored);
  if (read === null) return '';
  return printModules(read.modules, read.requested).trimEnd();
}

/** The stored AST as a compile's answer, so the editor opens drawn. */
function fromStore(stored: AdlTypeValue | null): Compiled | null {
  if (stored === null) return null;
  const read = readStore(stored);
  return read === null ? null : { ast: stored.ast, modules: read.modules, requested: read.requested };
}

/**
 * The stored AST, and which of its modules are the modeller's.
 *
 * A combined AST holds the standard library beside the modeller's
 * own modules, and nothing in it says which is which. The
 * declaration's own module name does: `money.Money` is `money`, and
 * the picker and the printer take that module alone.
 */
function readStore(stored: AdlTypeValue): { modules: ModuleMap; requested: string[] } | null {
  if (stored.ast === '') return null;
  try {
    const modules = modulesFromJson(JSON.parse(stored.ast));
    const dot = stored.decl.lastIndexOf('.');
    const own = dot > 0 ? stored.decl.slice(0, dot) : '';
    const requested = modules[own] !== undefined ? [own] : Object.keys(modules);
    return { modules, requested };
  } catch {
    return null;
  }
}

/** A generic has no form of its own until its parameters are given. */
function renderable(c: DeclChoice): boolean {
  return c.typeParams.length === 0;
}

function hint(status: EditorStatus): string {
  switch (status.kind) {
    case 'loading':
      return 'the compiler is loading…';
    case 'compiling':
      return 'compiling…';
    case 'failed':
      return 'the preview waits for a source that compiles.';
    case 'compiled':
      return 'write a declaration, and its form appears here.';
  }
}
