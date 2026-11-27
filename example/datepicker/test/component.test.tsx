// The VEditor contract over this component, and the view it draws.
//
// The editor is five members. Four are pure, so a test drives them
// directly: a value becomes a state, the state becomes the value again,
// and text that is not a number is invalid.
//
// **`render` is the fifth, and this file calls it too.** It needs a
// Solid owner and one copy of Solid, and the directory has both:
// `createRoot` gives the owner, and `node_modules` holds the dev copy
// the build marks external. So a case mounts the editor into a detached
// element and reads the DOM.
//
// What jsdom cannot do is lay anything out: every
// `getBoundingClientRect` there answers zero. This component needs no
// layout — a day is a button, and a click on it is a click — so every
// gesture below is the one a person makes. The calendar's own
// arithmetic is in four pure functions the component exports, and the
// first group drives those.

import { createRoot, createSignal } from 'solid-js';
import { render } from 'solid-js/web';
import type { JSX } from 'solid-js';
import { afterEach, describe, expect, it } from 'vitest';
import type { CustomContext, FieldFns, Host } from '@host/adl-ui/model';

import component, { daysInMonth, firstColumn, monthGrid, movedMonth } from '../src/index';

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
type State = { year: string; month: string; day: string };

/** The editor under test, with the test's host. */
function newEditor() {
  const editor = component.veditor(ctx, testHost());
  expect(editor).not.toBeNull();
  return editor!;
}

describe('the calendar, with no component around it', () => {
  it('reads a month length, leap years included', () => {
    expect(daysInMonth(2026, 1)).toBe(31);
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2024, 2)).toBe(29);
    // 1900 is not a leap year and 2000 is: the century rule, which
    // Date.UTC holds and this file does not repeat.
    expect(daysInMonth(1900, 2)).toBe(28);
    expect(daysInMonth(2000, 2)).toBe(29);
    expect(daysInMonth(2026, 11)).toBe(30);
  });

  it('puts the first of the month under its weekday, Monday first', () => {
    // 1 January 2026 is a Thursday, the fourth column.
    expect(firstColumn(2026, 1)).toBe(3);
    // 1 February 2026 is a Sunday, the last column.
    expect(firstColumn(2026, 2)).toBe(6);
  });

  it('answers whole weeks, with the days in the right cells', () => {
    const rows = monthGrid(2026, 1);
    expect(rows.every((r) => r.length === 7)).toBe(true);
    expect(rows[0]).toEqual([null, null, null, 1, 2, 3, 4]);
    expect(rows.flat().filter((d) => d !== null)).toHaveLength(31);
  });

  it('carries the year over a December and a January', () => {
    expect(movedMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(movedMonth(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
    expect(movedMonth(2026, 6, 1)).toEqual({ year: 2026, month: 7 });
  });
});

describe('ui_date.Date, the contract', () => {
  it('answers with an editor, and names the types and the key it answers to', () => {
    expect(newEditor()).not.toBeNull();
    expect(component.api).toBe('1');
    // Its own type, and the spike page's own declaration of the same
    // three fields, prd section 22.
    expect(component.renders).toEqual([
      { moduleName: 'ui_date', name: 'Date' },
      { moduleName: 'demo', name: 'Date' },
    ]);
    expect(component.keys).toEqual(['datepicker']);
  });

  it('round-trips a date', () => {
    const editor = newEditor();
    const state = editor.stateFromValue({ year: 2026, month: 11, day: 26 });
    expect(editor.valueFromState(state)).toEqual({
      isValid: true,
      value: { year: 2026, month: 11, day: 26 },
    });
  });

  it('refuses text that is not a number, and names the box', () => {
    const editor = newEditor();
    const state = editor.update(editor.stateFromValue({ year: 2026, month: 1, day: 1 }), {
      kind: 'box',
      field: 'month',
      text: 'November',
    });
    const got = editor.valueFromState(state);
    expect(got.isValid).toBe(false);
    if (!got.isValid) expect(got.errors[0]).toContain('month');
  });

  it('refuses a day the month does not hold, and names the length', () => {
    const editor = newEditor();
    // 31 November: it is refused, and does not become 1 December.
    const state = editor.update(editor.stateFromValue({ year: 2026, month: 11, day: 1 }), {
      kind: 'box',
      field: 'day',
      text: '31',
    });
    const got = editor.valueFromState(state);
    expect(got.isValid).toBe(false);
    if (!got.isValid) expect(got.errors[0]).toBe('day: November 2026 has 30 days');
    // The same day in a month that holds it is valid.
    const ok = editor.update(state, { kind: 'box', field: 'month', text: '12' });
    expect(editor.valueFromState(ok).isValid).toBe(true);
  });

  it('leaves the state it was given alone', () => {
    const editor = newEditor();
    const state = editor.stateFromValue({ year: 2026, month: 1, day: 1 });
    editor.update(state, { kind: 'box', field: 'day', text: '9' });
    expect(editor.valueFromState(state)).toEqual({
      isValid: true,
      value: { year: 2026, month: 1, day: 1 },
    });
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

describe('ui_date.Date, the view it draws', () => {
  it('draws one box per field, with the value it was given', () => {
    const { host } = draw({ year: '2026', month: '11', day: '26' });
    expect(host.querySelectorAll('input[data-field]')).toHaveLength(3);
    expect(host.querySelector<HTMLInputElement>('input[data-field="year"]')!.value).toBe('2026');
    expect(host.querySelector<HTMLInputElement>('input[data-field="month"]')!.value).toBe('11');
    expect(host.querySelector<HTMLInputElement>('input[data-field="day"]')!.value).toBe('26');
  });

  it('draws the month, its name and the day that is chosen', () => {
    const { host } = draw({ year: '2026', month: '11', day: '26' });
    expect(host.querySelector('[data-month-name]')!.textContent).toContain('November 2026');
    expect(host.querySelectorAll('[data-day]')).toHaveLength(30);
    const chosen = host.querySelectorAll('[data-chosen="yes"]');
    expect(chosen).toHaveLength(1);
    expect(chosen[0].textContent).toBe('26');
  });

  it('writes all three numbers when a day is pressed', () => {
    const { host, state } = draw({ year: '2026', month: '11', day: '26' });
    host.querySelector<HTMLButtonElement>('[data-day="7"]')!.click();
    expect(state()).toEqual({ year: '2026', month: '11', day: '7' });
    expect(host.querySelector<HTMLInputElement>('input[data-field="day"]')!.value).toBe('7');
  });

  it('moves the mark when a box is typed in', () => {
    const { host } = draw({ year: '2026', month: '11', day: '26' });
    const day = host.querySelector<HTMLInputElement>('input[data-field="day"]')!;
    day.value = '7';
    day.dispatchEvent(new Event('input', { bubbles: true }));
    const chosen = host.querySelectorAll('[data-chosen="yes"]');
    expect(chosen).toHaveLength(1);
    expect(chosen[0].textContent).toBe('7');
  });

  it('marks no day while the day is past the month, and says the length', () => {
    const { host } = draw({ year: '2026', month: '11', day: '31' });
    expect(host.querySelectorAll('[data-chosen="yes"]')).toHaveLength(0);
    expect(host.querySelector('[data-note]')!.textContent).toBe('November has 30 days');
  });

  it('carries the year over the end of one, and cuts the day to the month', () => {
    const { host, state } = draw({ year: '2026', month: '12', day: '31' });
    host.querySelector<HTMLButtonElement>('[data-step="1"]')!.click();
    expect(state()).toEqual({ year: '2027', month: '1', day: '31' });
    // January holds 31 days; February does not, so the arrow cuts it.
    host.querySelector<HTMLButtonElement>('[data-step="1"]')!.click();
    expect(state()).toEqual({ year: '2027', month: '2', day: '28' });
    expect(host.querySelector('[data-month-name]')!.textContent).toContain('February 2027');
  });

  it('writes its own name on the root, so the page can style what it loaded', () => {
    const { host } = draw({ year: '2026', month: '1', day: '1' });
    expect(
      host.querySelector('[data-remote-component]')?.getAttribute('data-remote-component'),
    ).toBe('ui_date.Date');
  });
});
