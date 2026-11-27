// ui_date.Date: one custom editor, loaded by the page at run time.
//
// The default export is the whole of the contract. The page fetches
// this module's bytes, checks them against the manifest, and imports a
// blob URL of them; then it asks `veditor` once per place in the walk
// that matches `renders` or `keys`.
//
// **Every import of `@host/adl-ui` is a type import.** The values a
// component needs arrive on the `host` argument: the resolver, the
// factory, the generic walk, and the field builders. A value import
// from that package puts a second copy of the ADL runtime in this
// bundle. AGENTS.md holds the rule.
//
// `solid-js` is imported for values, as a bare specifier. The page's
// import map answers it with the page's own copy, so a signal made here
// is read by the host and a signal the host made is read here.
//
// # What it draws
//
// A month, with the weeks in rows and the chosen day marked, and the
// three boxes beside it. The generic form of three Int32 fields is
// three number boxes, and nobody reads a month as `11`.
//
// It fetches nothing and depends on nothing but `solid-js`. A month's
// length comes from `Date.UTC`, which every browser holds, so there is
// no table of month lengths and no leap year rule in this file.
//
// **The grid and the three boxes are one state.** A click on a day
// writes all three numbers; a keystroke in a box moves the mark. There
// is no second copy of the date and no effect that copies one into the
// other.
//
// # A day past the month is invalid
//
// 31 November is **refused**, and the message names November's length;
// it does not quietly become 1 December. A click on the grid can only
// make a day the month holds, so a click never makes an invalid state.
// While the day is past the month, the grid marks no day and the note
// says how many days the month has.

import { createMemo, createSignal } from 'solid-js';
import type { JSX } from 'solid-js';
import type {
  CustomContext,
  FieldFns,
  Host,
  IVEditor,
  OVEditor,
  RemoteComponent,
} from '@host/adl-ui/model';

import styles from './component.module.css';

/** The value this editor holds: the type of adl/ui_date.adl. */
export interface Value {
  year: number;
  month: number;
  day: number;
}

/**
 * The editing state. It holds the **text** of each box, because a half
 * typed number is text and not a value. The grid reads the same three
 * strings, so the month and the boxes cannot disagree.
 */
export interface State {
  year: string;
  month: string;
  day: string;
}

/** Which box, and which part of the date. */
export type Field = 'year' | 'month' | 'day';

/**
 * What the view sends back. A box sends the text a person typed; the
 * grid and the two month arrows send a whole date, so one event is one
 * state.
 */
export type Change =
  | { kind: 'box'; field: Field; text: string }
  | { kind: 'pick'; year: number; month: number; day: number };

/** This component's name, which the host writes on the root element. */
const NAME = 'ui_date.Date';

/** The type the editor draws, for the line above the month. */
const TYPE = 'Date';

/**
 * The bounds of each box. The year's range is the one a form needs,
 * not the one a calendar allows: a year outside it is a typing mistake
 * far more often than a date.
 */
export const BOUNDS = {
  year: { min: 1, max: 9999 },
  month: { min: 1, max: 12 },
  day: { min: 1, max: 31 },
} as const;

/** The three boxes, in the order they are drawn. */
const FIELDS: { field: Field; label: string }[] = [
  { field: 'year', label: 'year' },
  { field: 'month', label: 'month' },
  { field: 'day', label: 'day' },
];

/** The month names, for the heading. A number is not a month. */
export const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

/** The weekday heads, Monday first, as a week is read here. */
const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] as const;

/**
 * The days in one month.
 *
 * Day 0 of the next month is the last day of this one, and `Date.UTC`
 * holds every leap year rule, so this is the whole of the calendar
 * this component needs. UTC, not the local zone: a month's length does
 * not depend on where a person is.
 */
export function daysInMonth(year: number, month: number): number {
  if (!Number.isFinite(year) || !Number.isFinite(month)) return 31;
  if (month < BOUNDS.month.min || month > BOUNDS.month.max) return 31;
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Which column the first of the month falls in, counting Monday as 0.
 * `getUTCDay` counts Sunday as 0, so Sunday moves to the end.
 */
export function firstColumn(year: number, month: number): number {
  const sundayFirst = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  return (sundayFirst + 6) % 7;
}

/**
 * One month as the rows a grid draws. A cell is a day of the month, or
 * null for the blanks before the first and after the last.
 *
 * The caller gets whole weeks, so every row has seven cells and the
 * columns line up under the weekday heads.
 */
export function monthGrid(year: number, month: number): (number | null)[][] {
  const length = daysInMonth(year, month);
  const lead = firstColumn(year, month);
  const cells: (number | null)[] = [];
  for (let i = 0; i < lead; i += 1) cells.push(null);
  for (let d = 1; d <= length; d += 1) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);
  const rows: (number | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  return rows;
}

/**
 * The month before or after one month, with the year carried.
 *
 * `step` is -1 or 1. It answers the year and the month alone: a day
 * that the next month does not hold is the caller's to decide.
 */
export function movedMonth(
  year: number,
  month: number,
  step: number,
): { year: number; month: number } {
  const zero = month - 1 + step;
  return {
    year: year + Math.floor(zero / 12),
    month: (((zero % 12) + 12) % 12) + 1,
  };
}

const component: RemoteComponent<JSX.Element> = {
  api: '1',

  // Matched by CustomRegistry.byType, so every instantiation of a
  // generic matches too. demo.Date is the spike page's own declaration
  // of the same three fields, prd section 22; this component declares
  // ui_date.Date alone, because two texts at one member path is the
  // conflict prd section 21 names.
  renders: [
    { moduleName: 'ui_date', name: 'Date' },
    { moduleName: 'demo', name: 'Date' },
  ],

  // Matched by CustomRegistry.byAnnotation on common.ui.CustomRenderer.
  // The same annotation on a person's own declaration reaches this
  // component, whatever that declaration is named.
  keys: ['datepicker'],

  veditor(ctx: CustomContext, host: Host<JSX.Element>): OVEditor<unknown, JSX.Element> | null {
    // The host's own number field, one per box, with that box's
    // bounds. One place decides what text is a number and what the
    // message says when it is not. The day's upper bound is 31 here,
    // and the month's own length is checked in valueFromState: a
    // field's bound cannot depend on another field.
    const fields: Record<Field, FieldFns<number>> = {
      year: host.numberField(BOUNDS.year.min, BOUNDS.year.max),
      month: host.numberField(BOUNDS.month.min, BOUNDS.month.max),
      day: host.numberField(BOUNDS.day.min, BOUNDS.day.max),
    };

    const editor: IVEditor<Value, State, Change, JSX.Element> = {
      initialState: { year: '2026', month: '1', day: '1' },

      stateFromValue: (value) => ({
        year: fields.year.toText(value.year),
        month: fields.month.toText(value.month),
        day: fields.day.toText(value.day),
      }),

      valueFromState: (state) => {
        const errors: string[] = [];
        for (const { field, label } of FIELDS) {
          const bad = fields[field].validate(state[field]);
          if (bad !== null) errors.push(`${label}: ${bad}`);
        }
        if (errors.length > 0) return { isValid: false, errors };
        const value = {
          year: fields.year.fromText(state.year),
          month: fields.month.fromText(state.month),
          day: fields.day.fromText(state.day),
        };
        // The one rule the three fields cannot hold on their own.
        const length = daysInMonth(value.year, value.month);
        if (value.day > length) {
          return {
            isValid: false,
            errors: [`day: ${MONTHS[value.month - 1]} ${value.year} has ${length} days`],
          };
        }
        return { isValid: true, value };
      },

      // Pure, and the one transition. A box writes one string; a pick
      // writes all three, so the grid and the boxes move together.
      update: (state, change) =>
        change.kind === 'box'
          ? { ...state, [change.field]: change.text }
          : {
              year: fields.year.toText(change.year),
              month: fields.month.toText(change.month),
              day: fields.day.toText(change.day),
            },

      // Called **once** per editor. It reads `state()` as it draws, so
      // a keystroke writes to one input and keeps the caret.
      render: (state, onUpdate) => {
        // A signal made in this module, read by the host's own root.
        // One copy of Solid is what makes that read work. It counts the
        // month arrows, so a reader of the DOM can see that a move
        // happened and not only where it landed.
        const [moves, setMoves] = createSignal(0);

        // A memo over the host's state thunk. This is the read that
        // crosses the boundary, and it is the grid's one input.
        const month = createMemo(() => {
          const s = state();
          const year = Number.parseInt(s.year, 10);
          const monthNo = Number.parseInt(s.month, 10);
          const day = Number.parseInt(s.day, 10);
          const known =
            Number.isFinite(year) &&
            Number.isFinite(monthNo) &&
            monthNo >= BOUNDS.month.min &&
            monthNo <= BOUNDS.month.max;
          const length = known ? daysInMonth(year, monthNo) : 31;
          const off = !Number.isFinite(day) || day < BOUNDS.day.min || day > length;
          return {
            year,
            month: monthNo,
            day,
            known,
            length,
            off,
            name: known ? MONTHS[monthNo - 1] : '—',
            rows: known ? monthGrid(year, monthNo) : [],
          };
        });

        const pick = (day: number): void => {
          const m = month();
          onUpdate({ kind: 'pick', year: m.year, month: m.month, day });
        };

        // A month arrow keeps the day where it can. February after
        // 31 January is the 28th or the 29th: the day is cut to the
        // month's length, because an arrow is a move and not a mistake.
        const step = (by: number): void => {
          const m = month();
          if (!m.known) return;
          const { year, month: monthNo } = movedMonth(m.year, m.month, by);
          const length = daysInMonth(year, monthNo);
          const day = Number.isFinite(m.day) ? Math.min(Math.max(m.day, 1), length) : 1;
          setMoves((n) => n + 1);
          onUpdate({ kind: 'pick', year, month: monthNo, day });
        };

        return (
          <div class={styles.root} data-remote-component={NAME}>
            <p class={styles.head}>
              {TYPE}, drawn by {NAME}. api {host.api}.
            </p>

            <div class={styles.calendar}>
              {/* The heading names the month and the year, so a reader
                  of the grid makes no eye jump to the boxes to see
                  which month it holds. The name has a width of its own,
                  wide enough for September, so neither arrow moves when
                  the month changes. */}
              <div class={styles.months}>
                <button
                  class={styles.arrow}
                  type="button"
                  data-step="-1"
                  aria-label="The month before"
                  onClick={() => step(-1)}
                >
                  ‹
                </button>
                <span class={styles.monthName} data-month-name="">
                  {month().name} {month().known ? month().year : ''}
                </span>
                <button
                  class={styles.arrow}
                  type="button"
                  data-step="1"
                  aria-label="The month after"
                  onClick={() => step(1)}
                >
                  ›
                </button>
              </div>

              <table
                class={styles.grid}
                data-grid=""
                data-moves={moves()}
                aria-label="The days of the month. Press a day to set the date."
              >
                <thead>
                  <tr>
                    {WEEKDAYS.map((d) => (
                      <th class={styles.weekday} scope="col">
                        {d}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {month().rows.map((row) => (
                    <tr>
                      {row.map((day) => (
                        <td class={styles.cell}>
                          {day === null ? (
                            <span class={styles.blank} />
                          ) : (
                            <button
                              class={styles.day}
                              type="button"
                              data-day={day}
                              data-chosen={day === month().day ? 'yes' : 'no'}
                              aria-pressed={day === month().day}
                              onClick={() => pick(day)}
                            >
                              {day}
                            </button>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div class={styles.boxes}>
              {FIELDS.map(({ field, label }) => (
                <label class={styles.field}>
                  <span class={styles.label}>{label}</span>
                  <input
                    class={styles.input}
                    type="text"
                    inputmode="numeric"
                    spellcheck={false}
                    data-field={field}
                    value={state()[field]}
                    onInput={(e) => onUpdate({ kind: 'box', field, text: e.currentTarget.value })}
                  />
                </label>
              ))}
              <span class={styles.note} data-note="">
                {!month().known
                  ? 'month 1 to 12'
                  : month().off
                    ? `${month().name} has ${month().length} days`
                    : `${month().length} days`}
              </span>
            </div>
          </div>
        );
      },
    };
    return editor;
  },
};

export default component;
