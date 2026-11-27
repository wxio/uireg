// The VEditor contract over this component, and the view it draws.
//
// The editor is five members. Four are pure, so a test drives them
// directly: a value becomes a state, the state becomes the value again,
// and text that is not a number is invalid.
//
// **`render` is the fifth, and this file calls it too.** It needs a
// Solid owner and one copy of Solid, and the directory has both:
// `createRoot` gives the owner, and `node_modules` holds the dev copy
// the build marks external. So a case mounts the editor into an element
// in the document and reads the DOM.
//
// What jsdom cannot do is lay anything out: every
// `getBoundingClientRect` there answers zero. **Leaflet draws nothing
// from a box of no size**, so no case here asserts a tile, a pane's
// position or a drag. The arithmetic between the boxes and the marker is
// `pinOf`, which is pure, and the test gives it the states a browser
// would have produced. The marker, the tiles and the drag are checked by
// hand, in a browser, which is this phase's own **Done when**.

import { createRoot, createSignal } from 'solid-js';
import { render } from 'solid-js/web';
import type { JSX } from 'solid-js';
import { afterEach, describe, expect, it } from 'vitest';
import type { CustomContext, FieldFns, Host } from '@host/adl-ui/model';

import component, { BOUNDS, note, pinOf, round2 } from '../src/index';

/**
 * The parts of the host this component reads. The page passes a whole
 * `Host`; a test passes the one member and says so.
 *
 * `numberField` honours its bounds, as the host's own does, so a
 * component that asks for a bounded box is tested against that bound and
 * not against a looser rule of the test's own.
 */
function testHost(): Host<JSX.Element> {
  const numberField = (min: number | null, max: number | null): FieldFns<number> => ({
    toText: (v) => `${v}`,
    validate: (t) => {
      if (!/^\s*[+-]?(\d+(\.\d+)?|\.\d+)([eE][+-]?\d+)?\s*$/.test(t)) return 'must be a number';
      const v = Number.parseFloat(t);
      if (min !== null && v < min) return `must be ${min} or more`;
      if (max !== null && v > max) return `must be ${max} or less`;
      return null;
    },
    fromText: (t) => Number.parseFloat(t),
    equals: (a, b) => a === b,
  });
  return {
    api: component.api,
    numberField,
  } as unknown as Host<JSX.Element>;
}

/** The walk's context. This component reads none of it. */
const ctx = {} as CustomContext;

/**
 * The editing state, as this test drives it. The walk hands the host an
 * `OVEditor`, whose state and event the host does not know, so a test
 * that drives the editor names the two itself.
 */
type State = { lat: string; long: string };

/** The editor under test, with the test's host. */
function newEditor() {
  const editor = component.veditor(ctx, testHost());
  expect(editor).not.toBeNull();
  return editor!;
}

describe('ui_cust_comp.Geoloc.leaflet, the contract', () => {
  it('answers with an editor, and names the type and the key it answers to', () => {
    expect(newEditor()).not.toBeNull();
    expect(component.api).toBe('1');
    // Version 1.0.0's own two types, so a binding chooses between the
    // two components for either of them, prd sections 12.3 and 22.
    expect(component.renders).toEqual([
      { moduleName: 'ui_cust_comp', name: 'Geoloc' },
      { moduleName: 'demo', name: 'Geoloc' },
    ]);
    expect(component.keys).toEqual(['geoloc']);
  });

  it('round-trips a pair of coordinates', () => {
    const editor = newEditor();
    const state = editor.stateFromValue({ lat: -37.81, long: 144.96 });
    expect(state).toEqual({ lat: '-37.81', long: '144.96' });
    expect(editor.valueFromState(state)).toEqual({
      isValid: true,
      value: { lat: -37.81, long: 144.96 },
    });
  });

  it('refuses text that is not a number, and names the box', () => {
    const editor = newEditor();
    const state = editor.update(editor.stateFromValue({ lat: 0, long: 0 }), {
      kind: 'box',
      field: 'lat',
      text: 'north',
    });
    const got = editor.valueFromState(state);
    expect(got.isValid).toBe(false);
    if (!got.isValid) expect(got.errors[0]).toContain('lat');
  });

  it('refuses a latitude past its bound, and names the bound', () => {
    const editor = newEditor();
    const got = editor.valueFromState(
      editor.update(editor.stateFromValue({ lat: 0, long: 0 }), {
        kind: 'box',
        field: 'lat',
        text: '100',
      }),
    );
    expect(got.isValid).toBe(false);
    if (!got.isValid) expect(got.errors[0]).toBe(`lat: must be ${BOUNDS.lat.max} or less`);
  });

  it('writes both numbers from one drag, so the boxes and the marker agree', () => {
    const editor = newEditor();
    const state = editor.update(editor.stateFromValue({ lat: 0, long: 0 }), {
      kind: 'pin',
      lat: -37.81,
      long: 144.96,
    });
    expect(state).toEqual({ lat: '-37.81', long: '144.96' });
  });

  it('leaves the state it was given alone', () => {
    const editor = newEditor();
    const state = editor.stateFromValue({ lat: 1, long: 2 });
    editor.update(state, { kind: 'box', field: 'lat', text: '9' });
    expect(editor.valueFromState(state)).toEqual({
      isValid: true,
      value: { lat: 1, long: 2 },
    });
  });
});

describe('the arithmetic between the boxes and the marker', () => {
  it('reads a pair of numbers out of the two boxes', () => {
    expect(pinOf({ lat: '-37.81', long: '144.96' })).toEqual({
      lat: -37.81,
      long: 144.96,
      known: true,
      off: false,
    });
  });

  it('calls a number past its bound off, so the marker does not move', () => {
    expect(pinOf({ lat: '100', long: '0' }).off).toBe(true);
    expect(pinOf({ lat: '0', long: '181' }).off).toBe(true);
  });

  it('calls a half-typed number unknown, and off with it', () => {
    const pin = pinOf({ lat: '-', long: '0' });
    expect(pin.known).toBe(false);
    expect(pin.off).toBe(true);
  });

  it('rounds a dragged coordinate to two places, which is about a kilometre', () => {
    expect(round2(-37.814563)).toBe(-37.81);
    expect(round2(144.96332)).toBe(144.96);
  });

  it('says why the map is grey, and says out of range first', () => {
    const on = pinOf({ lat: '0', long: '0' });
    expect(note(on, 'drawn')).toBe('degrees');
    expect(note(on, 'waiting')).toBe('degrees');
    expect(note(on, 'none')).toBe('no tiles');
    expect(note(pinOf({ lat: '100', long: '0' }), 'none')).toBe('out of range');
  });
});

/** Every mount this file made, so each is taken down again. */
const mounted: (() => void)[] = [];

afterEach(() => {
  while (mounted.length > 0) mounted.pop()!();
});

/**
 * Draw the editor into an element of the document, with the state in a
 * signal of the test's own. It is what the host does: the host owns the
 * state, and `render` reads a thunk of it.
 *
 * The element is **in** the document, not detached: Leaflet reads the
 * computed style of its container as it starts.
 */
function draw(start: State) {
  const editor = newEditor();
  const [state, setState] = createSignal<State>(start);
  const host = document.createElement('div');
  document.body.append(host);
  const dispose = createRoot((disposeRoot) => {
    const stop = render(
      () => editor.render(state, (e) => setState((s) => editor.update(s, e) as State)),
      host,
    );
    return () => {
      stop();
      disposeRoot();
      host.remove();
    };
  });
  mounted.push(dispose);
  return { host, state };
}

describe('ui_cust_comp.Geoloc.leaflet, the view it draws', () => {
  it('draws one box per field, with the value it was given', () => {
    const { host } = draw({ lat: '-37.81', long: '144.96' });
    expect(host.querySelectorAll('input[data-field]')).toHaveLength(2);
    expect(host.querySelector<HTMLInputElement>('input[data-field="lat"]')!.value).toBe('-37.81');
    expect(host.querySelector<HTMLInputElement>('input[data-field="long"]')!.value).toBe('144.96');
  });

  it('sends a keystroke back as an event, and keeps the other box', () => {
    const { host, state } = draw({ lat: '0', long: '0' });
    const lat = host.querySelector<HTMLInputElement>('input[data-field="lat"]')!;
    lat.value = '45';
    lat.dispatchEvent(new Event('input', { bubbles: true }));
    expect(state()).toEqual({ lat: '45', long: '0' });
    expect(host.querySelector<HTMLInputElement>('input[data-field="long"]')!.value).toBe('0');
  });

  it('gives Leaflet the map element, and Leaflet takes it', () => {
    const { host } = draw({ lat: '0', long: '0' });
    const canvas = host.querySelector('[data-canvas]');
    expect(canvas).not.toBeNull();
    // Leaflet writes this class on a container it has started, so the
    // class is the witness that the map was built.
    expect(canvas!.classList.contains('leaflet-container')).toBe(true);
    expect(canvas!.querySelector('.leaflet-marker-pane')).not.toBeNull();
  });

  it('says out of range beside the boxes while a number is past its bound', () => {
    const { host } = draw({ lat: '100', long: '0' });
    const span = host.querySelector('[data-note]')!;
    expect(span.textContent).toBe('out of range');
    expect(span.getAttribute('data-off')).toBe('yes');
  });

  it('writes its own name on the root, so the page can style what it loaded', () => {
    const { host } = draw({ lat: '0', long: '0' });
    expect(
      host.querySelector('[data-remote-component]')?.getAttribute('data-remote-component'),
    ).toBe('ui_cust_comp.Geoloc.leaflet');
  });
});
