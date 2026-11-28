// The virtual file set, 001 section 5: a named map of path to text,
// the unit the editor, the transform and the build route share. The
// set is the scaffold's editable four — the source, its styles, the
// ADL, and the manifest — and the build supplies everything else, so
// nothing a person edits here can undo the load-bearing files.

/** A clean slash path to its text. */
export type FileSet = Record<string, string>;

/**
 * The seed's editable four, in tab order. A door replaces the set and
 * the tabs follow it, through pathsOf; this list is the seed's own.
 */
export const EDITABLE_PATHS = [
  'src/index.tsx',
  'src/component.module.css',
  'adl/ui_hello.adl',
  'uireg.json',
] as const;

/**
 * The tab order of any file set: the source first, then its styles,
 * then the ADL, the manifest last — the seed's order, kept whatever a
 * door opened. Within a rank the names sort.
 */
export function pathsOf(files: FileSet): string[] {
  const rank = (p: string): number => {
    if (p === 'uireg.json') return 5;
    if (p === 'src/index.tsx') return 0;
    if (p.startsWith('src/') && /\.(tsx|jsx|ts)$/.test(p)) return 1;
    if (p.startsWith('src/')) return 2;
    if (p.startsWith('adl/')) return 3;
    return 4;
  };
  return Object.keys(files).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

/** What the build consumes: the source and the styles. The ADL and the
 * manifest are the registry's at publish time, not the bundle's. */
export function buildInputs(files: FileSet): FileSet {
  const out: FileSet = {};
  for (const [path, text] of Object.entries(files)) {
    if (path.endsWith('.adl') || path === 'uireg.json') continue;
    out[path] = text;
  }
  return out;
}

/**
 * The seed: a small component in the scaffold's own form, so the first
 * build has something true to chew on. It follows the host contract —
 * the default export, bare `solid-js`, values on `host` — in miniature.
 */
export function seedFiles(): FileSet {
  return {
    'src/index.tsx': SEED_INDEX,
    'src/component.module.css': SEED_CSS,
    'adl/ui_hello.adl': SEED_ADL,
    'uireg.json': SEED_MANIFEST,
  };
}

const SEED_INDEX = `// ui_hello.Hello: the seed component. Edit it; the build follows.
import { createSignal } from 'solid-js';
import styles from './component.module.css';

const component = {
  api: '1',
  renders: [{ moduleName: 'ui_hello', name: 'Hello' }],
  keys: ['hello'],

  veditor(ctx: unknown, host: { api: string }) {
    return {
      initialState: { greeting: 'hello' },
      stateFromValue: (value: { greeting: string }) => ({ greeting: value.greeting }),
      valueFromState: (state: { greeting: string }) =>
        state.greeting === ''
          ? { isValid: false, errors: ['greeting: say something'] }
          : { isValid: true, value: { greeting: state.greeting } },
      update: (state: { greeting: string }, text: string) => ({ greeting: text }),
      render: (state: () => { greeting: string }, onUpdate: (change: string) => void) => {
        const [presses, setPresses] = createSignal(0);
        return (
          <div class={styles.root} data-remote-component="ui_hello.Hello">
            <input
              class={styles.input}
              value={state().greeting}
              onInput={(e) => onUpdate(e.currentTarget.value)}
            />
            <button
              class={styles.button}
              type="button"
              onClick={() => setPresses((n) => n + 1)}
            >
              {state().greeting} ({presses()}) — api {host.api}
            </button>
          </div>
        );
      },
    };
  },
};

export default component;
`;

const SEED_CSS = `.root {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}

.input {
  padding: 0.3rem 0.5rem;
}

.button {
  padding: 0.3rem 0.8rem;
}
`;

const SEED_ADL = `// The type the seed component draws.
module ui_hello {

import common.ui.CustomRenderer;

/// One greeting. The generic form is one text box; the seed adds a
/// button that repeats it.
@CustomRenderer "hello"
struct Hello {
  String greeting;
};

};
`;

const SEED_MANIFEST = `{
  "name": "ui_hello.Hello",
  "version": "0.1.0",
  "summary": "The seed: one greeting, one button",
  "api": "1",
  "renders": [{ "moduleName": "ui_hello", "name": "Hello" }],
  "keys": ["hello"],
  "peers": ["solid-js", "solid-js/web", "solid-js/store"]
}
`;
