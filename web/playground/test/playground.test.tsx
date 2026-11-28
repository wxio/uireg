// The page, in jsdom.
//
// Three claims, from the plan: the walk draws each sample; the value
// pane follows the form; the does-not-compile state renders its
// line. The waiting state cannot show while the samples compile at
// build time, so its test drives the pane directly -- the state
// stays in the code, and so does its proof.

import { describe, expect, it } from 'vitest';
import { fireEvent, render, waitFor } from '@solidjs/testing-library';
import type { JSX } from 'solid-js';
import type { RemoteComponent } from '@uireg/adl-ui/model';
import { App } from '../src/App';
import { FormPane } from '../src/FormPane';
import { ValuePane } from '../src/ValuePane';
import { formStateOf, sampleTypes, statusText, type FormState } from '../src/form';
import { sha256Hex, type LoadedComponent, type LoaderDeps, type WireAnswer } from '../src/loader';
import { samples } from '../src/samples';

describe('the samples', () => {
  for (const sample of samples) {
    it(`the walk draws ${sample.decl}`, () => {
      const state = formStateOf(sample);
      expect(state.kind).toBe('form');
      const { container } = render(() => <FormPane state={state} />);
      expect(container.querySelector('[data-part="form-status"]')?.textContent).toBe(
        'drawn from the ADL source',
      );
      expect(container.querySelectorAll('input, select').length).toBeGreaterThan(0);
    });
  }

  it('labels the geoloc form from its fields', () => {
    const { container } = render(() => <FormPane state={formStateOf(samples[0])} />);
    const labels = [...container.querySelectorAll('label')].map((l) => l.textContent);
    expect(labels).toEqual(['Lat', 'Long']);
  });

  it('a declaration the AST does not hold fails rather than drawing', () => {
    const state = formStateOf({ ...samples[0], decl: 'ui_cust_comp.Missing' });
    expect(state).toEqual({
      kind: 'failed',
      message: 'ui_cust_comp.Missing is not in the compiled AST',
    });
  });
});

describe('a loaded component draws its type', () => {
  const fake: RemoteComponent<JSX.Element> = {
    api: '1',
    renders: [{ moduleName: 'ui_cust_comp', name: 'Geoloc' }],
    keys: [],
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
    const state = formStateOf(samples[0], loaded);
    expect(state.kind).toBe('form');
    const { container } = render(() => <FormPane state={state} />);
    expect(container.querySelector('[data-remote-component="fake"]')).not.toBeNull();
    expect(container.querySelector('[data-field="lat"]')).toBeNull();
  });

  it('leaves a sample that lacks the type to the built-in widgets', () => {
    const { container } = render(() => <FormPane state={formStateOf(samples[2], loaded)} />);
    expect(container.querySelector('[data-remote-component="fake"]')).toBeNull();
    expect(container.querySelector('[data-field="reference"]')).not.toBeNull();
  });

  it('asks the registry for the sample’s own types and not the runtime’s', () => {
    const types = sampleTypes(samples[2]);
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
    const base = formStateOf(samples[0]);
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
    fireEvent.change(picker as HTMLSelectElement, { target: { value: '2' } });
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
    fireEvent.change(picker as HTMLSelectElement, { target: { value: '0' } });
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
    fireEvent.change(picker as HTMLSelectElement, { target: { value: '1' } });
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
    const componentText = 'export default {};';
    const digest = await sha256Hex(new TextEncoder().encode(componentText));
    const geolocComponent: RemoteComponent<JSX.Element> = {
      api: '1',
      renders: [{ moduleName: 'ui_cust_comp', name: 'Geoloc' }],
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
        render: () => <div data-remote-component="geoloc">loaded geoloc</div>,
      }),
    };

    const loaderDeps: LoaderDeps = {
      fetch: async (input) => {
        const url = String(input);
        if (url.includes('/v1/resolve?') && url.includes('ui_cust_comp.Geoloc')) {
          const base = url.split('/v1/resolve')[0];
          const answer: WireAnswer = {
            base: `${base}/v1/c/`,
            hits: [
              {
                typeName: { moduleName: 'ui_cust_comp', name: 'Geoloc' },
                key: 'ui_cust_comp.Geoloc',
                component: 'ui_cust_comp.Geoloc',
                version: '1.1.0',
                manifest: {
                  name: 'ui_cust_comp.Geoloc',
                  version: '1.1.0',
                  summary: '',
                  api: '1',
                  renders: [{ moduleName: 'ui_cust_comp', name: 'Geoloc' }],
                  keys: ['geoloc'],
                  peers: ['solid-js'],
                  jsModule: {
                    path: 'component.js',
                    sha256: digest,
                    size: componentText.length,
                  },
                  styles: { nothing: null },
                  adl: [],
                },
              },
            ],
          };
          return new Response(JSON.stringify(answer), { status: 200 });
        }
        if (url.includes('/v1/resolve?')) {
          const base = url.split('/v1/resolve')[0];
          return new Response(JSON.stringify({ base: `${base}/v1/c/`, hits: [] }), { status: 200 });
        }
        if (url.endsWith('/v1/index.json')) {
          return new Response(JSON.stringify({ components: [] }), { status: 200 });
        }
        if (url.endsWith('/component.js')) {
          return new Response(componentText, { status: 200 });
        }
        return new Response('not found', { status: 404 });
      },
      importModule: async () => ({ default: geolocComponent }),
    };

    const { container } = render(() => <App loaderDeps={loaderDeps} />);
    const picker = container.querySelector<HTMLSelectElement>('[data-part="picker"]');
    const pre = (): Element | null => container.querySelector('[data-part="value"]');

    // Wait for the loaded Geoloc component to open valid with { lat: 0, long: 0 }.
    await waitFor(() => {
      expect(container.querySelector('[data-remote-component="geoloc"]')).not.toBeNull();
      expect(pre()?.getAttribute('data-state')).toBe('value');
      expect(JSON.parse(pre()?.textContent ?? '')).toEqual({ lat: 0, long: 0 });
    });

    // Switch to demo.Order and verify ValuePane updates immediately and on every edit.
    fireEvent.change(picker as HTMLSelectElement, { target: { value: '2' } });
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
    fireEvent.change(picker as HTMLSelectElement, { target: { value: '0' } });
    await waitFor(() => {
      expect(container.querySelector('[data-remote-component="geoloc"]')).not.toBeNull();
      expect(pre()?.getAttribute('data-state')).toBe('value');
      expect(JSON.parse(pre()?.textContent ?? '')).toEqual({ lat: 0, long: 0 });
    });

    fireEvent.change(picker as HTMLSelectElement, { target: { value: '1' } });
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

describe('the face of the page, PRD section 3', () => {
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
});

describe('the picker', () => {
  it('changes the source pane and the form with it', () => {
    const { container } = render(() => <App />);
    const picker = container.querySelector<HTMLSelectElement>('[data-part="picker"]');
    expect(picker).not.toBeNull();

    fireEvent.change(picker as HTMLSelectElement, { target: { value: '2' } });

    expect(container.querySelector('[data-part="source"]')?.textContent).toContain(
      'module demo',
    );
    expect(container.querySelector('[data-part="form-status"]')?.textContent).toBe(
      'drawn from the ADL source',
    );
    expect(container.querySelector('[data-field="reference"]')).not.toBeNull();
  });
});

describe('the three states, PRD section 2', () => {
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

  it('the waiting state holds its line, though a build-time compile never shows it', () => {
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
