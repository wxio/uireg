// The page, in jsdom.
//
// Proves the in-tab compiler loop and multi-module CodeMirror 6 editor:
// samples compile directly from raw `.adl` source; the source pane
// mounts CodeMirror 6 with ADL highlighting and inline lint squiggles;
// typing hits `waiting`, then `failed` or live `form`; the value pane
// stays bound to the active form across swaps and edits; users can
// create custom modules, switch modules without losing edits or
// declaration choices, reset modified samples, and delete custom
// modules; and live registry resolution loads components for bound
// types and `@CustomRenderer` annotations without re-fetching on
// field-only edits.

import { describe, expect, it } from 'vitest';
import { fireEvent, render, waitFor } from '@solidjs/testing-library';
import { EditorView } from '@codemirror/view';
import type { JSX } from 'solid-js';
import { compileAdl } from '@uireg/adl-ui/compiler';
import type { ModuleMap, RemoteComponent } from '@uireg/adl-ui/model';
import { App } from '../src/App';
import { FormPane } from '../src/FormPane';
import { ValuePane } from '../src/ValuePane';
import {
  customRendererKeys,
  formStateOf,
  moduleTypes,
  renderableDecls,
  statusText,
  type FormState,
} from '../src/form';
import {
  sha256Hex,
  type LoadedComponent,
  type LoaderDeps,
  type WireAnswer,
  type WireManifest,
} from '../src/loader';
import { samples } from '../src/samples';

function compileOrThrow(source: string): { modules: ModuleMap; requested: string[] } {
  const result = compileAdl(source);
  if (!result.ok) throw new Error(`sample failed to compile: ${result.error}`);
  return { modules: result.modules, requested: result.requested };
}

function editorViewOf(container: HTMLElement): EditorView {
  const cm = container.querySelector('[data-part="source"] .cm-editor');
  if (cm === null) {
    throw new Error('CodeMirror .cm-editor element not found');
  }
  const view = EditorView.findFromDOM(cm as HTMLElement);
  if (view === null) {
    throw new Error('EditorView instance not found on .cm-editor');
  }
  return view;
}

function editSource(container: HTMLElement, nextText: string): void {
  const view = editorViewOf(container);
  view.dispatch({
    changes: {
      from: 0,
      to: view.state.doc.length,
      insert: nextText,
    },
  });
}

function sourceText(container: HTMLElement): string {
  return editorViewOf(container).state.doc.toString();
}

function makeGeolocComponent(tag = 'geoloc'): RemoteComponent<JSX.Element> {
  return {
    api: '1',
    renders: [
      { moduleName: 'ui_cust_comp', name: 'Geoloc' },
      { moduleName: 'demo', name: 'Geoloc' },
    ],
    keys: ['geoloc'],
    veditor: () => ({
      initialState: { lat: '0', long: '0' },
      stateFromValue: (v: unknown) => {
        const g = v as { lat: number; long: number };
        return { lat: String(g.lat), long: String(g.long) };
      },
      valueFromState: (s: unknown) => {
        const g = s as { lat: string; long: string };
        return { isValid: true, value: { lat: Number(g.lat), long: Number(g.long) } };
      },
      update: (s) => s,
      render: () => <div data-remote-component={tag}>loaded geoloc</div>,
    }),
  };
}

async function makeMockGeolocRegistry(tag = 'geoloc'): Promise<{
  deps: LoaderDeps;
  resolveCalls: string[];
}> {
  const componentText = 'export default {};';
  const digest = await sha256Hex(new TextEncoder().encode(componentText));
  const geolocComponent = makeGeolocComponent(tag);
  const manifest: WireManifest = {
    name: 'ui_cust_comp.Geoloc',
    version: '1.1.0',
    summary: '',
    api: '1',
    renders: [
      { moduleName: 'ui_cust_comp', name: 'Geoloc' },
      { moduleName: 'demo', name: 'Geoloc' },
    ],
    keys: ['geoloc'],
    peers: ['solid-js'],
    jsModule: {
      path: 'component.js',
      sha256: digest,
      size: componentText.length,
    },
    styles: { nothing: null },
    adl: [],
  };

  const resolveCalls: string[] = [];
  const deps: LoaderDeps = {
    fetch: async (input) => {
      const url = String(input);
      if (url.includes('/v1/resolve?')) {
        resolveCalls.push(url);
        const base = url.split('/v1/resolve')[0];
        const params = new URL(url).searchParams.getAll('type');
        const hits = [];
        for (const t of params) {
          if (t === 'ui_cust_comp.Geoloc' || t === 'demo.Geoloc') {
            const dot = t.lastIndexOf('.');
            hits.push({
              typeName: { moduleName: t.slice(0, dot), name: t.slice(dot + 1) },
              key: t,
              component: 'ui_cust_comp.Geoloc',
              version: '1.1.0',
              manifest,
            });
          }
        }
        const answer: WireAnswer = { base: `${base}/v1/c/`, hits };
        return new Response(JSON.stringify(answer), { status: 200 });
      }
      if (url.endsWith('/v1/index.json')) {
        return new Response(
          JSON.stringify({
            components: [
              { name: 'ui_cust_comp.Geoloc', versions: ['1.1.0'], stores: ['disk'] },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/ui_cust_comp.Geoloc/1.1.0/manifest.json')) {
        return new Response(JSON.stringify(manifest), { status: 200 });
      }
      if (url.endsWith('/component.js')) {
        return new Response(componentText, { status: 200 });
      }
      return new Response('not found', { status: 404 });
    },
    importModule: async () => ({ default: geolocComponent }),
  };
  return { deps, resolveCalls };
}

describe('the samples', () => {
  for (const sample of samples) {
    it(`compiles and draws ${sample.decl} from raw ADL source`, () => {
      const { modules } = compileOrThrow(sample.source);
      const state = formStateOf(modules, sample.decl);
      expect(state.kind).toBe('form');
      const { container } = render(() => <FormPane state={state} />);
      expect(container.querySelector('[data-part="form-status"]')?.textContent).toBe(
        'drawn from the ADL source',
      );
      expect(container.querySelectorAll('input, select').length).toBeGreaterThan(0);
    });
  }

  it('labels the geoloc form from its fields', () => {
    const { modules } = compileOrThrow(samples[0].source);
    const { container } = render(() => (
      <FormPane state={formStateOf(modules, samples[0].decl)} />
    ));
    const labels = [...container.querySelectorAll('label')].map((l) => l.textContent);
    expect(labels).toEqual(['Lat', 'Long']);
  });

  it('a declaration the AST does not hold fails rather than drawing', () => {
    const { modules } = compileOrThrow(samples[0].source);
    const state = formStateOf(modules, 'ui_cust_comp.Missing');
    expect(state).toEqual({
      kind: 'failed',
      message: 'ui_cust_comp.Missing is not in the compiled AST',
    });
  });

  it('filters generic declarations out of renderableDecls', () => {
    const { modules, requested } = compileOrThrow(`
      module m {
        struct Box<T> { T item; };
        struct Plain { String name; };
      };
    `);
    expect(renderableDecls(modules, requested).map((c) => c.key)).toEqual(['m.Plain']);
  });
});

describe('a loaded component draws its type', () => {
  const fake: RemoteComponent<JSX.Element> = {
    api: '1',
    renders: [{ moduleName: 'ui_cust_comp', name: 'Geoloc' }],
    keys: ['geoloc'],
    veditor: () => ({
      initialState: null,
      stateFromValue: () => null,
      valueFromState: () => ({ isValid: true, value: { lat: 0, long: 0 } }),
      update: (s) => s,
      render: () => <div data-remote-component="fake">drawn by the component</div>,
    }),
  };
  const loaded: LoadedComponent<JSX.Element>[] = [
    {
      typeName: 'ui_cust_comp.Geoloc',
      component: 'ui_cust_comp.Geoloc',
      version: '1.1.0',
      store: '',
      module: fake,
    },
  ];

  it('replaces the built-in widgets for the type it renders', () => {
    const { modules } = compileOrThrow(samples[0].source);
    const state = formStateOf(modules, samples[0].decl, loaded);
    expect(state.kind).toBe('form');
    const { container } = render(() => <FormPane state={state} />);
    expect(container.querySelector('[data-remote-component="fake"]')).not.toBeNull();
    expect(container.querySelector('[data-field="lat"]')).toBeNull();
  });

  it('matches @CustomRenderer on a user struct by key', () => {
    const { modules, requested } = compileOrThrow(`
      module custom {
        import common.ui.CustomRenderer;
        @CustomRenderer "geoloc"
        struct Pin {
          Double lat;
          Double long;
        };
      };
    `);
    expect(customRendererKeys(modules, requested)).toEqual(['geoloc']);
    const state = formStateOf(modules, 'custom.Pin', loaded);
    expect(state.kind).toBe('form');
    const { container } = render(() => <FormPane state={state} />);
    expect(container.querySelector('[data-remote-component="fake"]')).not.toBeNull();
  });

  it('leaves a sample that lacks the type to the built-in widgets', () => {
    const { modules } = compileOrThrow(samples[2].source);
    const { container } = render(() => (
      <FormPane state={formStateOf(modules, samples[2].decl, loaded)} />
    ));
    expect(container.querySelector('[data-remote-component="fake"]')).toBeNull();
    expect(container.querySelector('[data-field="reference"]')).not.toBeNull();
  });

  it('asks the registry for the compiled module’s own types and not the runtime’s', () => {
    const { modules } = compileOrThrow(samples[2].source);
    const types = moduleTypes(modules);
    expect(types).toContain('demo.Order');
    expect(types).toContain('demo.Address');
    expect(types.some((t) => t.startsWith('sys.'))).toBe(false);
  });
});

describe('the value pane follows the form', () => {
  it('shows the reasons while the form does not hold a value', () => {
    const { container } = render(() => <App />);
    const pre = container.querySelector('[data-part="value"]');
    // The geoloc sample opens first: two empty number boxes.
    expect(pre?.getAttribute('data-state')).toBe('invalid');
  });

  it('shows the ADL JSON as it is typed', () => {
    const { container } = render(() => <App />);
    const lat = container.querySelector<HTMLInputElement>('[data-field="lat"] input');
    const long = container.querySelector<HTMLInputElement>('[data-field="long"] input');
    expect(lat).not.toBeNull();
    expect(long).not.toBeNull();

    fireEvent.input(lat as HTMLInputElement, { target: { value: '12.5' } });
    fireEvent.input(long as HTMLInputElement, { target: { value: '99' } });

    const pre = container.querySelector('[data-part="value"]');
    expect(pre?.getAttribute('data-state')).toBe('value');
    expect(JSON.parse(pre?.textContent ?? '')).toEqual({ lat: 12.5, long: 99 });
  });

  it('is empty while there is no form', () => {
    const state: FormState = { kind: 'failed', message: 'nope' };
    const { container } = render(() => (
      <ValuePane state={state} value={{ isValid: true, value: 1 }} />
    ));
    const pre = container.querySelector('[data-part="value"]');
    expect(pre?.getAttribute('data-state')).toBe('empty');
    expect(pre?.textContent).toBe('');
  });

  it('catches a throwing toJson and reports invalid instead of aborting render', () => {
    const { modules } = compileOrThrow(samples[0].source);
    const base = formStateOf(modules, samples[0].decl);
    expect(base.kind).toBe('form');
    if (base.kind !== 'form') return;
    const state: FormState = {
      ...base,
      toJson: () => {
        throw new TypeError('unexpected value shape');
      },
    };
    const { container } = render(() => (
      <ValuePane state={state} value={{ isValid: true, value: { bad: true } }} />
    ));
    const pre = container.querySelector('[data-part="value"]');
    expect(pre?.getAttribute('data-state')).toBe('invalid');
    expect(pre?.textContent).toBe('unexpected value shape');
  });

  it('updates live when switching from a valid typed Geoloc to demo.Order and back', () => {
    const { container } = render(() => <App />);
    const picker = container.querySelector<HTMLSelectElement>('[data-part="picker"]');
    const pre = (): Element | null => container.querySelector('[data-part="value"]');
    expect(picker).not.toBeNull();

    // Make Geoloc valid via typed inputs first.
    fireEvent.input(container.querySelector('[data-field="lat"] input') as HTMLInputElement, {
      target: { value: '12.5' },
    });
    fireEvent.input(container.querySelector('[data-field="long"] input') as HTMLInputElement, {
      target: { value: '99' },
    });
    expect(pre()?.getAttribute('data-state')).toBe('value');
    expect(JSON.parse(pre()?.textContent ?? '')).toEqual({ lat: 12.5, long: 99 });

    // Switch to demo.Order: ValuePane must immediately show Order's errors.
    fireEvent.change(picker as HTMLSelectElement, { target: { value: 'sample:2' } });
    expect(pre()?.getAttribute('data-state')).toBe('invalid');
    expect(pre()?.textContent).toContain('choose a branch');

    // Edit reference, lines, dispatch (pickup), dispatch (courier), and note.
    fireEvent.input(container.querySelector('[data-field="reference"] input') as HTMLInputElement, {
      target: { value: 'ORD-42' },
    });
    fireEvent.click(container.querySelector('[data-field="lines"] button') as HTMLButtonElement);
    fireEvent.input(container.querySelector('[data-field="sku"] input') as HTMLInputElement, {
      target: { value: 'BOLT' },
    });
    fireEvent.input(container.querySelector('[data-field="count"] input') as HTMLInputElement, {
      target: { value: '4' },
    });

    const dispatch = container.querySelector('[data-field="dispatch"] select') as HTMLSelectElement;
    fireEvent.change(dispatch, { target: { value: 'pickup' } });
    expect(pre()?.getAttribute('data-state')).toBe('value');
    expect(JSON.parse(pre()?.textContent ?? '')).toEqual({
      reference: 'ORD-42',
      lines: [{ sku: 'BOLT', count: 4 }],
      dispatch: 'pickup',
      note: 'nothing',
    });

    fireEvent.change(dispatch, { target: { value: 'courier' } });
    fireEvent.input(container.querySelector('[data-field="street"] input') as HTMLInputElement, {
      target: { value: '10 Swanston St' },
    });
    fireEvent.input(container.querySelector('[data-field="city"] input') as HTMLInputElement, {
      target: { value: 'Melbourne' },
    });
    expect(pre()?.getAttribute('data-state')).toBe('value');
    expect(JSON.parse(pre()?.textContent ?? '')).toEqual({
      reference: 'ORD-42',
      lines: [{ sku: 'BOLT', count: 4 }],
      dispatch: {
        courier: { street: '10 Swanston St', city: 'Melbourne', postcode: '3000' },
      },
      note: 'nothing',
    });

    const noteToggle = container.querySelector(
      '[data-field="note"] input[type="checkbox"]',
    ) as HTMLInputElement;
    fireEvent.change(noteToggle, { target: { checked: true } });
    const noteText = container.querySelector(
      '[data-field="note"] input[type="text"]',
    ) as HTMLInputElement;
    fireEvent.input(noteText, { target: { value: 'ring bell' } });
    expect(pre()?.getAttribute('data-state')).toBe('value');
    expect(JSON.parse(pre()?.textContent ?? '')).toEqual({
      reference: 'ORD-42',
      lines: [{ sku: 'BOLT', count: 4 }],
      dispatch: {
        courier: { street: '10 Swanston St', city: 'Melbourne', postcode: '3000' },
      },
      note: { just: 'ring bell' },
    });

    // Switch back to Geoloc and verify it updates cleanly.
    fireEvent.change(picker as HTMLSelectElement, { target: { value: 'sample:0' } });
    expect(pre()?.getAttribute('data-state')).toBe('invalid');
    fireEvent.input(container.querySelector('[data-field="lat"] input') as HTMLInputElement, {
      target: { value: '-37.8' },
    });
    fireEvent.input(container.querySelector('[data-field="long"] input') as HTMLInputElement, {
      target: { value: '144.9' },
    });
    expect(pre()?.getAttribute('data-state')).toBe('value');
    expect(JSON.parse(pre()?.textContent ?? '')).toEqual({ lat: -37.8, long: 144.9 });

    // Switch to Date and verify it updates cleanly.
    fireEvent.change(picker as HTMLSelectElement, { target: { value: 'sample:1' } });
    expect(pre()?.getAttribute('data-state')).toBe('invalid');
    fireEvent.input(container.querySelector('[data-field="year"] input') as HTMLInputElement, {
      target: { value: '2026' },
    });
    fireEvent.input(container.querySelector('[data-field="month"] input') as HTMLInputElement, {
      target: { value: '11' },
    });
    fireEvent.input(container.querySelector('[data-field="day"] input') as HTMLInputElement, {
      target: { value: '29' },
    });
    expect(pre()?.getAttribute('data-state')).toBe('value');
    expect(JSON.parse(pre()?.textContent ?? '')).toEqual({ year: 2026, month: 11, day: 29 });
  });

  it('updates live when switching from a loaded valid Geoloc component to demo.Order', async () => {
    const { deps } = await makeMockGeolocRegistry('geoloc');

    const { container } = render(() => <App loaderDeps={deps} />);
    const picker = container.querySelector<HTMLSelectElement>('[data-part="picker"]');
    const pre = (): Element | null => container.querySelector('[data-part="value"]');

    // Wait for the loaded Geoloc component to open valid with { lat: 0, long: 0 }.
    await waitFor(() => {
      expect(container.querySelector('[data-remote-component="geoloc"]')).not.toBeNull();
      expect(pre()?.getAttribute('data-state')).toBe('value');
      expect(JSON.parse(pre()?.textContent ?? '')).toEqual({ lat: 0, long: 0 });
    });

    // Switch to demo.Order and verify ValuePane updates immediately and on every edit.
    fireEvent.change(picker as HTMLSelectElement, { target: { value: 'sample:2' } });
    expect(pre()?.getAttribute('data-state')).toBe('invalid');
    expect(pre()?.textContent).toContain('choose a branch');

    fireEvent.input(container.querySelector('[data-field="reference"] input') as HTMLInputElement, {
      target: { value: 'ORD-99' },
    });
    fireEvent.click(container.querySelector('[data-field="lines"] button') as HTMLButtonElement);
    fireEvent.input(container.querySelector('[data-field="sku"] input') as HTMLInputElement, {
      target: { value: 'NUT' },
    });
    const dispatch = container.querySelector('[data-field="dispatch"] select') as HTMLSelectElement;
    fireEvent.change(dispatch, { target: { value: 'pickup' } });
    expect(pre()?.getAttribute('data-state')).toBe('value');
    expect(JSON.parse(pre()?.textContent ?? '')).toEqual({
      reference: 'ORD-99',
      lines: [{ sku: 'NUT', count: 1 }],
      dispatch: 'pickup',
      note: 'nothing',
    });

    fireEvent.change(dispatch, { target: { value: 'courier' } });
    fireEvent.input(container.querySelector('[data-field="street"] input') as HTMLInputElement, {
      target: { value: '1 Collins St' },
    });
    fireEvent.input(container.querySelector('[data-field="city"] input') as HTMLInputElement, {
      target: { value: 'Melbourne' },
    });
    const noteToggle = container.querySelector(
      '[data-field="note"] input[type="checkbox"]',
    ) as HTMLInputElement;
    fireEvent.change(noteToggle, { target: { checked: true } });
    fireEvent.input(
      container.querySelector('[data-field="note"] input[type="text"]') as HTMLInputElement,
      { target: { value: 'fragile' } },
    );
    expect(pre()?.getAttribute('data-state')).toBe('value');
    expect(JSON.parse(pre()?.textContent ?? '')).toEqual({
      reference: 'ORD-99',
      lines: [{ sku: 'NUT', count: 1 }],
      dispatch: {
        courier: { street: '1 Collins St', city: 'Melbourne', postcode: '3000' },
      },
      note: { just: 'fragile' },
    });

    // Switch back to Geoloc and Date and confirm both update cleanly.
    fireEvent.change(picker as HTMLSelectElement, { target: { value: 'sample:0' } });
    await waitFor(() => {
      expect(container.querySelector('[data-remote-component="geoloc"]')).not.toBeNull();
      expect(pre()?.getAttribute('data-state')).toBe('value');
      expect(JSON.parse(pre()?.textContent ?? '')).toEqual({ lat: 0, long: 0 });
    });

    fireEvent.change(picker as HTMLSelectElement, { target: { value: 'sample:1' } });
    expect(pre()?.getAttribute('data-state')).toBe('invalid');
    fireEvent.input(container.querySelector('[data-field="year"] input') as HTMLInputElement, {
      target: { value: '2026' },
    });
    fireEvent.input(container.querySelector('[data-field="month"] input') as HTMLInputElement, {
      target: { value: '1' },
    });
    fireEvent.input(container.querySelector('[data-field="day"] input') as HTMLInputElement, {
      target: { value: '15' },
    });
    expect(pre()?.getAttribute('data-state')).toBe('value');
    expect(JSON.parse(pre()?.textContent ?? '')).toEqual({ year: 2026, month: 1, day: 15 });
  });
});

describe('the face of the page', () => {
  it('states the not-a-sandbox warning', () => {
    const { container } = render(() => <App />);
    const warning = container.querySelector('[data-part="warning"]');
    expect(warning?.textContent).toContain('This is not a sandbox');
    expect(warning?.textContent).toContain("the page's full authority");
  });

  it('names the registry base it asks', () => {
    const { container } = render(() => <App />);
    const line = container.querySelector('[data-part="registry-base"]');
    // jsdom serves no /config.json and the URL carries no ?registry=,
    // so the fallback stands.
    expect(line?.textContent).toContain('http://127.0.0.1:8099');
    expect(line?.textContent).toContain('?registry=');
  });

  it('renders an editable CodeMirror source editor with ADL highlighting and no read-only notice', () => {
    const { container } = render(() => <App />);
    const source = container.querySelector('[data-part="source"]');
    const content = container.querySelector('[data-part="source"] .cm-content');
    expect(source).not.toBeNull();
    expect(content).not.toBeNull();
    expect(content?.getAttribute('aria-label')).toBe('the ADL source');
    expect(content?.getAttribute('spellcheck')).toBe('false');
    expect(content?.getAttribute('data-language')).toBe('adl');
    expect(container.querySelectorAll('.cm-line span[class]').length).toBeGreaterThan(2);
    expect(container.querySelector('[data-part="source-note"]')).toBeNull();
    expect(container.textContent).not.toMatch(/read-only/i);
  });
});

describe('the picker', () => {
  it('changes the source editor and compiles the form immediately', () => {
    const { container } = render(() => <App />);
    const picker = container.querySelector<HTMLSelectElement>('[data-part="picker"]');
    expect(picker).not.toBeNull();

    fireEvent.change(picker as HTMLSelectElement, { target: { value: 'sample:2' } });

    expect(sourceText(container)).toContain('module demo');
    expect(container.querySelector('[data-part="form-status"]')?.textContent).toBe(
      'drawn from the ADL source',
    );
    expect(container.querySelector('[data-field="reference"]')).not.toBeNull();
  });
});

describe('live editing in the source pane', () => {
  it('enters waiting on keystroke, draws edited fields, reports syntax errors with lint squiggles, and recovers', async () => {
    const { container } = render(() => <App quietMs={15} />);
    const status = (): Element | null => container.querySelector('[data-part="form-status"]');
    const val = (): Element | null => container.querySelector('[data-part="value"]');

    const edited = `
module notes {
  struct Note {
    String title;
    Int32 priority = 1;
  };
};
`;
    editSource(container, edited);

    // Immediately enters `waiting` and clears ValuePane.
    expect(status()?.getAttribute('data-state')).toBe('waiting');
    expect(status()?.textContent).toBe('waiting for the compiler…');
    expect(val()?.getAttribute('data-state')).toBe('empty');

    // After quiet period, form draws the new fields and ValuePane updates live.
    await waitFor(() => {
      expect(status()?.getAttribute('data-state')).toBe('form');
      expect(container.querySelector('[data-field="title"]')).not.toBeNull();
      expect(container.querySelector('[data-field="priority"]')).not.toBeNull();
    });
    fireEvent.input(container.querySelector('[data-field="title"] input') as HTMLInputElement, {
      target: { value: 'hello' },
    });
    expect(val()?.getAttribute('data-state')).toBe('value');
    expect(JSON.parse(val()?.textContent ?? '')).toEqual({ title: 'hello', priority: 1 });

    // Break syntax: enters `waiting`, then `failed` with line:col message and inline lint squiggle.
    editSource(container, 'module notes { struct Broken { String }; };');
    expect(status()?.getAttribute('data-state')).toBe('waiting');

    await waitFor(() => {
      expect(status()?.getAttribute('data-state')).toBe('failed');
      expect(status()?.textContent).toBe('the source does not compile');
      expect(container.querySelector('[data-part="form-line"]')?.textContent).toMatch(/^\d+:\d+:/);
      expect(container.querySelector('[data-part="source"] .cm-lintRange-error')).not.toBeNull();
      expect(val()?.getAttribute('data-state')).toBe('empty');
      expect(val()?.textContent).toBe('');
    });

    // Fix syntax: restores `form`, clears lint squiggle, and restores live ValuePane.
    editSource(container, edited);
    await waitFor(() => {
      expect(status()?.getAttribute('data-state')).toBe('form');
      expect(container.querySelector('[data-part="source"] .cm-lintRange-error')).toBeNull();
      expect(container.querySelector('[data-field="title"]')).not.toBeNull();
    });
    expect(val()?.getAttribute('data-state')).toBe('value');
    expect(JSON.parse(val()?.textContent ?? '')).toEqual({ title: '', priority: 1 });
  });

  it('enters failed with a clear message when there are zero renderable declarations', async () => {
    const { container } = render(() => <App quietMs={15} />);
    const status = (): Element | null => container.querySelector('[data-part="form-status"]');
    const line = (): Element | null => container.querySelector('[data-part="form-line"]');
    const val = (): Element | null => container.querySelector('[data-part="value"]');

    // Empty module.
    editSource(container, 'module empty {};');
    await waitFor(() => {
      expect(status()?.getAttribute('data-state')).toBe('failed');
      expect(line()?.textContent).toContain('no type');
      expect(val()?.getAttribute('data-state')).toBe('empty');
      expect(container.querySelector('[data-part="decl-picker"]')).toBeNull();
    });

    // Generic-only module.
    editSource(container, 'module gen { struct Box<T> { T value; }; };');
    await waitFor(() => {
      expect(status()?.getAttribute('data-state')).toBe('failed');
      expect(line()?.textContent).toContain('type parameters');
      expect(val()?.getAttribute('data-state')).toBe('empty');
      expect(container.querySelector('[data-part="decl-picker"]')).toBeNull();
    });
  });

  it('switches sample immediately even while a debounce timer is pending', () => {
    const { container } = render(() => <App quietMs={200} />);
    const picker = container.querySelector<HTMLSelectElement>('[data-part="picker"]')!;

    editSource(container, 'module broken {');
    expect(container.querySelector('[data-part="form-status"]')?.getAttribute('data-state')).toBe(
      'waiting',
    );

    // Switching modules cancels the timer and compiles `demo.Order` synchronously.
    fireEvent.change(picker, { target: { value: 'sample:2' } });
    expect(container.querySelector('[data-part="form-status"]')?.getAttribute('data-state')).toBe(
      'form',
    );
    expect(container.querySelector('[data-field="reference"]')).not.toBeNull();
  });
});

describe('the declaration picker', () => {
  it('shows whenever at least one renderable declaration exists and switches between demo declarations', () => {
    const { container } = render(() => <App />);
    const samplePicker = container.querySelector<HTMLSelectElement>('[data-part="picker"]')!;

    // Single-declaration sample shows decl-picker with its one renderable type.
    const initialDeclPicker = container.querySelector<HTMLSelectElement>('[data-part="decl-picker"]');
    expect(initialDeclPicker).not.toBeNull();
    expect([...(initialDeclPicker?.querySelectorAll('option') ?? [])].map((o) => o.value)).toEqual([
      'ui_cust_comp.Geoloc',
    ]);
    expect(initialDeclPicker?.value).toBe('ui_cust_comp.Geoloc');

    // Switch to demo.Order: decl-picker lists Address, Dispatch, Line, Order.
    fireEvent.change(samplePicker, { target: { value: 'sample:2' } });
    const declPicker = container.querySelector<HTMLSelectElement>('[data-part="decl-picker"]');
    expect(declPicker).not.toBeNull();
    const values = [...(declPicker?.querySelectorAll('option') ?? [])].map((o) => o.value);
    expect(values).toEqual(['demo.Address', 'demo.Dispatch', 'demo.Line', 'demo.Order']);
    expect(declPicker?.value).toBe('demo.Order');

    // Switch to demo.Address.
    fireEvent.change(declPicker as HTMLSelectElement, { target: { value: 'demo.Address' } });
    expect(container.querySelector('[data-field="street"]')).not.toBeNull();
    expect(container.querySelector('[data-field="reference"]')).toBeNull();
    expect(JSON.parse(container.querySelector('[data-part="value"]')?.textContent ?? '')).toEqual({
      street: '',
      city: '',
      postcode: '3000',
    });

    // Switch to demo.Line.
    fireEvent.change(declPicker as HTMLSelectElement, { target: { value: 'demo.Line' } });
    expect(container.querySelector('[data-field="sku"]')).not.toBeNull();
    expect(JSON.parse(container.querySelector('[data-part="value"]')?.textContent ?? '')).toEqual({
      sku: '',
      count: 1,
    });

    // Switch to demo.Dispatch.
    fireEvent.change(declPicker as HTMLSelectElement, { target: { value: 'demo.Dispatch' } });
    const select = container.querySelector<HTMLSelectElement>('[data-part="form-box"] select');
    expect(select).not.toBeNull();
    fireEvent.change(select as HTMLSelectElement, { target: { value: 'pickup' } });
    expect(JSON.parse(container.querySelector('[data-part="value"]')?.textContent ?? '')).toBe(
      'pickup',
    );
  });

  it('preserves the chosen declaration across edits and falls back when renamed', async () => {
    const { container } = render(() => <App quietMs={15} />);
    const samplePicker = container.querySelector<HTMLSelectElement>('[data-part="picker"]')!;

    fireEvent.change(samplePicker, { target: { value: 'sample:2' } });
    const declPicker = (): HTMLSelectElement | null =>
      container.querySelector<HTMLSelectElement>('[data-part="decl-picker"]');

    // Pick demo.Line, then add a field to Line: stays on demo.Line.
    fireEvent.change(declPicker()!, { target: { value: 'demo.Line' } });
    const withUnit = samples[2].source.replace(
      'Word32 count = 1;',
      'Word32 count = 1;\n  String unit = "each";',
    );
    editSource(container, withUnit);

    await waitFor(() => {
      expect(declPicker()?.value).toBe('demo.Line');
      expect(container.querySelector('[data-field="unit"]')).not.toBeNull();
    });

    // Rename struct Line to ItemLine: falls back to the first renderable decl.
    const renamed = `
module custom {
  struct ItemLine {
    String sku;
  };
  struct Summary {
    String label;
  };
};
`;
    editSource(container, renamed);
    await waitFor(() => {
      expect(declPicker()?.value).toBe('custom.ItemLine');
      expect(container.querySelector('[data-field="sku"]')).not.toBeNull();
    });
  });
});

describe('custom modules, reset, and delete', () => {
  it('creates custom modules with default and typed names, rejecting invalid names', () => {
    const { container } = render(() => <App />);
    const picker = container.querySelector<HTMLSelectElement>('[data-part="picker"]')!;

    // Open creation form and create with blank input -> defaults to `custom`.
    fireEvent.click(container.querySelector('[data-part="new-module"]')!);
    expect(container.querySelector('[data-part="new-module-form"]')).not.toBeNull();
    fireEvent.click(container.querySelector('[data-part="new-module-create"]')!);

    expect(container.querySelector('[data-part="new-module-form"]')).toBeNull();
    expect(picker.value).toBe('custom:custom');
    expect(sourceText(container)).toContain('module custom');
    expect(container.querySelector<HTMLSelectElement>('[data-part="decl-picker"]')?.value).toBe(
      'custom.Item',
    );
    expect(container.querySelector('[data-field="name"]')).not.toBeNull();
    expect(container.querySelector('[data-field="count"]')).not.toBeNull();
    expect(JSON.parse(container.querySelector('[data-part="value"]')?.textContent ?? '')).toEqual({
      name: '',
      count: 0,
    });

    // Cancel closes form without adding a module.
    fireEvent.click(container.querySelector('[data-part="new-module"]')!);
    fireEvent.click(container.querySelector('[data-part="new-module-cancel"]')!);
    expect(container.querySelector('[data-part="new-module-form"]')).toBeNull();
    expect(picker.options.length).toBe(samples.length + 1);

    // Invalid names display inline error and keep the form open.
    fireEvent.click(container.querySelector('[data-part="new-module"]')!);
    const nameInput = container.querySelector<HTMLInputElement>('[data-part="new-module-name"]')!;
    fireEvent.input(nameInput, { target: { value: 'bad-name' } });
    fireEvent.click(container.querySelector('[data-part="new-module-create"]')!);
    expect(container.querySelector('[data-part="new-module-error"]')?.textContent).toContain(
      'bad-name',
    );
    expect(picker.options.length).toBe(samples.length + 1);

    // Keyword segment is also rejected.
    fireEvent.input(nameInput, { target: { value: 'acme.struct' } });
    fireEvent.click(container.querySelector('[data-part="new-module-create"]')!);
    expect(container.querySelector('[data-part="new-module-error"]')?.textContent).toContain(
      'acme.struct',
    );

    // Valid scoped name creates the module and compiles immediately.
    fireEvent.input(nameInput, { target: { value: 'acme.orders' } });
    fireEvent.click(container.querySelector('[data-part="new-module-create"]')!);
    expect(container.querySelector('[data-part="new-module-form"]')).toBeNull();
    expect(picker.value).toBe('custom:acme.orders');
    expect(sourceText(container)).toContain('module acme.orders');
    expect(container.querySelector<HTMLSelectElement>('[data-part="decl-picker"]')?.value).toBe(
      'acme.orders.Item',
    );
  });

  it('adds a second declaration in a custom module, switches away and back preserving edits and decl', async () => {
    const { container } = render(() => <App quietMs={15} />);
    const picker = container.querySelector<HTMLSelectElement>('[data-part="picker"]')!;

    fireEvent.click(container.querySelector('[data-part="new-module"]')!);
    const nameInput = container.querySelector<HTMLInputElement>('[data-part="new-module-name"]')!;
    fireEvent.input(nameInput, { target: { value: 'notes' } });
    fireEvent.click(container.querySelector('[data-part="new-module-create"]')!);

    const twoDecls = `module notes {
  struct Note {
    String title;
  };
  struct Tag {
    String label = "general";
  };
};
`;
    editSource(container, twoDecls);

    await waitFor(() => {
      const declPicker = container.querySelector<HTMLSelectElement>('[data-part="decl-picker"]');
      const opts = [...(declPicker?.querySelectorAll('option') ?? [])].map((o) => o.value);
      expect(opts).toEqual(['notes.Note', 'notes.Tag']);
    });

    // Pick notes.Tag and verify its form renders.
    const declPicker = container.querySelector<HTMLSelectElement>('[data-part="decl-picker"]')!;
    fireEvent.change(declPicker, { target: { value: 'notes.Tag' } });
    expect(container.querySelector('[data-field="label"]')).not.toBeNull();
    expect(JSON.parse(container.querySelector('[data-part="value"]')?.textContent ?? '')).toEqual({
      label: 'general',
    });

    // Switch away to a built-in sample.
    fireEvent.change(picker, { target: { value: 'sample:0' } });
    expect(sourceText(container)).toContain('module ui_cust_comp');
    expect(container.querySelector('[data-field="lat"]')).not.toBeNull();

    // Switch back to the custom module: edits and chosen declaration persist.
    fireEvent.change(picker, { target: { value: 'custom:notes' } });
    expect(sourceText(container)).toBe(twoDecls);
    expect(container.querySelector<HTMLSelectElement>('[data-part="decl-picker"]')?.value).toBe(
      'notes.Tag',
    );
    expect(container.querySelector('[data-field="label"]')).not.toBeNull();
    expect(JSON.parse(container.querySelector('[data-part="value"]')?.textContent ?? '')).toEqual({
      label: 'general',
    });
  });

  it('resets a modified built-in sample back to its seeded source and declaration', async () => {
    const { container } = render(() => <App quietMs={15} />);

    // Reset button is hidden while unmodified.
    expect(container.querySelector('[data-part="reset-module"]')).toBeNull();

    const edited = samples[0].source.replace('Double long;', 'Double long;\n  String label = "hq";');
    editSource(container, edited);

    // Reset button appears as soon as the sample differs from original.
    expect(container.querySelector('[data-part="reset-module"]')).not.toBeNull();

    await waitFor(() => {
      expect(container.querySelector('[data-field="label"]')).not.toBeNull();
    });

    // Clicking Reset restores the seeded source immediately and hides Reset.
    fireEvent.click(container.querySelector('[data-part="reset-module"]')!);
    expect(sourceText(container)).toBe(samples[0].source);
    expect(container.querySelector('[data-field="label"]')).toBeNull();
    expect(container.querySelector('[data-field="lat"]')).not.toBeNull();
    expect(container.querySelector('[data-part="reset-module"]')).toBeNull();
  });

  it('deletes a custom module and switches to an adjacent module immediately', () => {
    const { container } = render(() => <App />);
    const picker = container.querySelector<HTMLSelectElement>('[data-part="picker"]')!;

    // Delete button is absent on built-in samples.
    expect(container.querySelector('[data-part="delete-module"]')).toBeNull();

    // Create a custom module: Delete button appears.
    fireEvent.click(container.querySelector('[data-part="new-module"]')!);
    fireEvent.input(container.querySelector<HTMLInputElement>('[data-part="new-module-name"]')!, {
      target: { value: 'temp_mod' },
    });
    fireEvent.click(container.querySelector('[data-part="new-module-create"]')!);
    expect(picker.value).toBe('custom:temp_mod');
    expect(container.querySelector('[data-part="delete-module"]')).not.toBeNull();

    // Delete removes the module and switches to adjacent demo.Order immediately.
    fireEvent.click(container.querySelector('[data-part="delete-module"]')!);
    expect([...picker.options].map((o) => o.value)).not.toContain('custom:temp_mod');
    expect(picker.value).toBe('sample:2');
    expect(container.querySelector('[data-part="delete-module"]')).toBeNull();
    expect(container.querySelector('[data-field="reference"]')).not.toBeNull();
  });
});

describe('live registry resolution on edit', () => {
  it('does not re-fetch /v1/resolve when only fields inside an existing struct change', async () => {
    const { deps, resolveCalls } = await makeMockGeolocRegistry('geoloc');
    const { container } = render(() => <App loaderDeps={deps} quietMs={15} />);

    await waitFor(() => {
      expect(container.querySelector('[data-remote-component="geoloc"]')).not.toBeNull();
    });
    const callsAfterMount = resolveCalls.length;
    expect(callsAfterMount).toBeGreaterThan(0);

    // Edit fields of ui_cust_comp.Geoloc without changing type names or @CustomRenderer keys.
    const edited = samples[0].source.replace('Double long;', 'Double long;\n  String label;');
    editSource(container, edited);

    await waitFor(() => {
      expect(container.querySelector('[data-part="form-status"]')?.getAttribute('data-state')).toBe(
        'form',
      );
      expect(container.querySelector('[data-remote-component="geoloc"]')).not.toBeNull();
    });
    expect(resolveCalls.length).toBe(callsAfterMount);
  });

  it('resolves and loads a bound component live when user-edited ADL introduces a bound type', async () => {
    const { deps } = await makeMockGeolocRegistry('geoloc');
    const { container } = render(() => <App loaderDeps={deps} quietMs={15} />);
    const samplePicker = container.querySelector<HTMLSelectElement>('[data-part="picker"]')!;

    // Start on demo.Order: no component bound.
    fireEvent.change(samplePicker, { target: { value: 'sample:2' } });
    await waitFor(() => {
      expect(container.querySelector('[data-part="no-loaded"]')).not.toBeNull();
      expect(container.querySelector('[data-remote-component="geoloc"]')).toBeNull();
    });

    // Add a bound `demo.Geoloc` struct and field on `demo.Order`.
    const withGeoloc = samples[2].source
      .replace(
        'struct Order {',
        'struct Geoloc {\n  Double lat;\n  Double long;\n};\n\nstruct Order {',
      )
      .replace('Maybe<String> note;', 'Maybe<String> note;\n  Geoloc dropoff;');

    editSource(container, withGeoloc);

    await waitFor(() => {
      expect(container.querySelector('[data-remote-component="geoloc"]')).not.toBeNull();
      expect(
        container.querySelector('[data-part="loaded-line"][data-type="demo.Geoloc"]'),
      ).not.toBeNull();
    });
  });

  it('resolves and loads a component live when user-edited ADL adds @CustomRenderer "geoloc"', async () => {
    const { deps } = await makeMockGeolocRegistry('geoloc');
    const { container } = render(() => <App loaderDeps={deps} quietMs={15} />);
    const samplePicker = container.querySelector<HTMLSelectElement>('[data-part="picker"]')!;

    // Start on demo.Order: no component bound.
    fireEvent.change(samplePicker, { target: { value: 'sample:2' } });
    await waitFor(() => {
      expect(container.querySelector('[data-part="no-loaded"]')).not.toBeNull();
    });

    // Replace with a custom struct annotated with @CustomRenderer "geoloc".
    const annotated = `
module custom {
  import common.ui.CustomRenderer;

  @CustomRenderer "geoloc"
  struct Place {
    Double lat;
    Double long;
  };
};
`;
    editSource(container, annotated);

    await waitFor(() => {
      expect(container.querySelector('[data-remote-component="geoloc"]')).not.toBeNull();
      const line = container.querySelector('[data-part="loaded-line"]');
      expect(line?.textContent).toContain('ui_cust_comp.Geoloc');
    });
  });
});

describe('the three states', () => {
  it('the does-not-compile state renders its line', () => {
    const state: FormState = { kind: 'failed', message: 'demo.adl:7:3: a syntax error' };
    const { container } = render(() => <FormPane state={state} />);
    expect(container.querySelector('[data-part="form-status"]')?.textContent).toBe(
      'the source does not compile',
    );
    expect(container.querySelector('[data-part="form-line"]')?.textContent).toBe(
      'demo.adl:7:3: a syntax error',
    );
    expect(container.querySelectorAll('input').length).toBe(0);
  });

  it('the waiting state holds its line', () => {
    const state: FormState = { kind: 'waiting' };
    const { container } = render(() => <FormPane state={state} />);
    expect(container.querySelector('[data-part="form-status"]')?.textContent).toBe(
      'waiting for the compiler…',
    );
    expect(container.querySelectorAll('input').length).toBe(0);
  });

  it('one status line per state', () => {
    expect(statusText('waiting')).toBe('waiting for the compiler…');
    expect(statusText('failed')).toBe('the source does not compile');
    expect(statusText('form')).toBe('drawn from the ADL source');
  });
});
