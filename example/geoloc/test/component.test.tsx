// The VEditor contract over this component, and the map it draws.
//
// The editor is five members. Four are pure, so a test drives them
// directly: a value becomes a state, the state becomes the value again,
// a drag moves both numbers, and a latitude out of range is invalid.
//
// `render` is the fifth, and this file **does** call it, inside
// `createRoot` and with the module's own copy of Solid. jsdom draws SVG
// elements, so the graticule, the pin and the two boxes are read from
// the DOM. What jsdom cannot do is lay anything out: every
// `getBoundingClientRect` there is zero. So the drag's own arithmetic is
// `coordsAt`, a pure function the component exports, and the test gives
// it the box the browser would have measured.

import { createRoot, createSignal } from 'solid-js';
import { render } from 'solid-js/web';
import type { JSX } from 'solid-js';
import { afterEach, describe, expect, it } from 'vitest';
import type { CustomContext, FieldFns, Host, IVEditor } from '@host/adl-ui/model';

import component, { BOUNDS, coordsAt, graticule, pinAt } from '../src/index';
import type { Box, Change, State, Value } from '../src/index';

/**
 * The parts of the host this component reads. The page passes a whole
 * `Host`; a test passes the one member and says so.
 *
 * `numberField` is the host's own, copied here: the bounds the component
 * asks for are what the test checks, so the test must not invent its own
 * rule about them.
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
 * The editor under test, with the test's host.
 *
 * The walk hands the host an `OVEditor`, whose state and event the host
 * does not know. A test knows both, because it has the source beside it,
 * so it narrows once here and every case below is typed.
 */
function newEditor(): IVEditor<Value, State, Change, JSX.Element> {
  const editor = component.veditor(ctx, testHost());
  expect(editor).not.toBeNull();
  return editor as unknown as IVEditor<Value, State, Change, JSX.Element>;
}

/** The box a browser would have measured: 400 by 200, at the origin. */
const BOX: Box = { left: 0, top: 0, width: 400, height: 200 };

describe('ui_cust_comp.Geoloc, the contract', () => {
  it('answers with an editor, and names the type and the key it answers to', () => {
    expect(newEditor()).not.toBeNull();
    expect(component.api).toBe('1');
    // Its own type, and the spike page's own declaration of the same
    // two fields, prd section 22.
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

  it('leaves the state it was given alone', () => {
    const editor = newEditor();
    const state = editor.stateFromValue({ lat: 1, long: 2 });
    editor.update(state, { kind: 'box', field: 'lat', text: '9' });
    expect(state).toEqual({ lat: '1', long: '2' });
  });

  it('refuses a latitude out of range, and names the box and the bound', () => {
    const editor = newEditor();
    const state = editor.update(editor.stateFromValue({ lat: 0, long: 0 }), {
      kind: 'box',
      field: 'lat',
      text: '100',
    });
    const got = editor.valueFromState(state);
    expect(got.isValid).toBe(false);
    if (!got.isValid) {
      expect(got.errors).toEqual([`lat: must be ${BOUNDS.lat.max} or less`]);
    }
    // The same number is a longitude a person may hold.
    const sideways = editor.update(editor.stateFromValue({ lat: 0, long: 0 }), {
      kind: 'box',
      field: 'long',
      text: '100',
    });
    expect(editor.valueFromState(sideways).isValid).toBe(true);
  });

  it('refuses a latitude under the lower bound too, and text that is no number', () => {
    const editor = newEditor();
    const under = editor.update(editor.initialState, {
      kind: 'box',
      field: 'lat',
      text: '-91',
    });
    expect(editor.valueFromState(under)).toEqual({
      isValid: false,
      errors: [`lat: must be ${BOUNDS.lat.min} or more`],
    });
    const words = editor.update(editor.initialState, {
      kind: 'box',
      field: 'lat',
      text: 'north',
    });
    expect(editor.valueFromState(words)).toEqual({
      isValid: false,
      errors: ['lat: must be a number'],
    });
  });
});

describe('ui_cust_comp.Geoloc, the drag', () => {
  it('reads the middle of the box as the origin, and each corner as its bound', () => {
    expect(coordsAt(BOX, 200, 100)).toEqual({ lat: 0, long: 0 });
    expect(coordsAt(BOX, 0, 0)).toEqual({ lat: BOUNDS.lat.max, long: BOUNDS.long.min });
    expect(coordsAt(BOX, 400, 200)).toEqual({ lat: BOUNDS.lat.min, long: BOUNDS.long.max });
  });

  it('stays inside the bounds when the pointer leaves the box', () => {
    expect(coordsAt(BOX, -500, -500)).toEqual({ lat: BOUNDS.lat.max, long: BOUNDS.long.min });
    expect(coordsAt(BOX, 5000, 5000)).toEqual({ lat: BOUNDS.lat.min, long: BOUNDS.long.max });
  });

  it('answers the origin for a box with no area, and writes no NaN', () => {
    expect(coordsAt({ left: 0, top: 0, width: 0, height: 0 }, 10, 10)).toEqual({
      lat: 0,
      long: 0,
    });
  });

  it('updates both numbers of the state, from one event', () => {
    const editor = newEditor();
    const start = editor.stateFromValue({ lat: 0, long: 0 });
    // The pointer a third of the way across and a quarter of the way
    // down: 45 degrees north, 60 degrees west.
    const dragged = editor.update(start, { kind: 'pin', ...coordsAt(BOX, 400 / 3, 50) });
    expect(dragged).toEqual({ lat: '45', long: '-60' });
    expect(editor.valueFromState(dragged)).toEqual({
      isValid: true,
      value: { lat: 45, long: -60 },
    });
  });

  it('cannot drag the state out of range', () => {
    const editor = newEditor();
    const dragged = editor.update(editor.initialState, {
      kind: 'pin',
      ...coordsAt(BOX, 100000, 100000),
    });
    expect(editor.valueFromState(dragged).isValid).toBe(true);
  });

  it('draws the pin where the coordinates say, in the map s own units', () => {
    expect(pinAt(0, 0)).toEqual({ x: 180, y: 90 });
    expect(pinAt(BOUNDS.lat.max, BOUNDS.long.min)).toEqual({ x: 0, y: 0 });
    expect(pinAt(BOUNDS.lat.min, BOUNDS.long.max)).toEqual({ x: 360, y: 180 });
    // A number out of range is drawn at the edge it ran past.
    expect(pinAt(100, 0)).toEqual({ x: 180, y: 0 });
  });

  it('draws a graticule line every 30 degrees, both ways', () => {
    expect(graticule(BOUNDS.long.min, BOUNDS.long.max)).toHaveLength(13);
    expect(graticule(BOUNDS.lat.min, BOUNDS.lat.max)).toHaveLength(7);
  });
});

/** Every mount this file made, so each is taken down again. */
const mounted: (() => void)[] = [];

afterEach(() => {
  while (mounted.length > 0) mounted.pop()!();
});

/**
 * Draw the editor into a detached element, with the state in a signal of
 * the test's own. It is what the host does: the host owns the state, and
 * `render` reads a thunk of it.
 */
function draw(start: State) {
  const editor = newEditor();
  const [state, setState] = createSignal<State>(start);
  const host = document.createElement('div');
  document.body.append(host);
  const dispose = createRoot((disposeRoot) => {
    const stop = render(
      () => editor.render(state, (e: Change) => setState((s) => editor.update(s, e))),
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

describe('ui_cust_comp.Geoloc, the map it draws', () => {
  it('draws the graticule, the pin and the two boxes', () => {
    const { host } = draw({ lat: '0', long: '0' });
    expect(host.querySelector('svg')).not.toBeNull();
    expect(host.querySelectorAll('svg line[data-meridian]')).toHaveLength(13);
    expect(host.querySelectorAll('svg line[data-parallel]')).toHaveLength(7);
    expect(host.querySelector('[data-axis="equator"]')).not.toBeNull();
    expect(host.querySelector('[data-axis="prime-meridian"]')).not.toBeNull();
    expect(host.querySelectorAll('input[data-field]')).toHaveLength(2);
    expect(host.querySelector('[data-pin]')?.getAttribute('transform')).toBe('translate(180 90)');
  });

  it('moves the pin when a box is typed in, and keeps the boxes in step', () => {
    const { host, state } = draw({ lat: '0', long: '0' });
    const lat = host.querySelector<HTMLInputElement>('input[data-field="lat"]')!;
    lat.value = '45';
    lat.dispatchEvent(new Event('input', { bubbles: true }));
    expect(state()).toEqual({ lat: '45', long: '0' });
    expect(host.querySelector('[data-pin]')?.getAttribute('transform')).toBe('translate(180 45)');
    expect(host.querySelector<HTMLInputElement>('input[data-field="long"]')!.value).toBe('0');
  });

  it('marks the pin off the map while a number is out of range', () => {
    const { host } = draw({ lat: '0', long: '0' });
    const pin = () => host.querySelector('[data-pin]')!;
    expect(pin().getAttribute('data-off')).toBe('no');
    expect(host.querySelector('[data-note]')?.textContent).toBe('degrees');

    const lat = host.querySelector<HTMLInputElement>('input[data-field="lat"]')!;
    lat.value = '100';
    lat.dispatchEvent(new Event('input', { bubbles: true }));
    expect(pin().getAttribute('data-off')).toBe('yes');
    expect(pin().getAttribute('transform')).toBe('translate(180 0)');
    expect(host.querySelector('[data-note]')?.textContent).toBe('out of range');
  });

  it('writes its own name on the root, so the page can style what it loaded', () => {
    const { host } = draw({ lat: '0', long: '0' });
    expect(host.querySelector('[data-remote-component]')?.getAttribute('data-remote-component')).toBe(
      'ui_cust_comp.Geoloc',
    );
  });
});
