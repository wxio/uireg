import { template as _$template } from "solid-js/web";
import { delegateEvents as _$delegateEvents } from "solid-js/web";
import { setAttribute as _$setAttribute } from "solid-js/web";
import { className as _$className } from "solid-js/web";
import { effect as _$effect } from "solid-js/web";
import { memo as _$memo } from "solid-js/web";
import { insert as _$insert } from "solid-js/web";
var _tmpl$ = /*#__PURE__*/_$template(`<div data-remote-component=ui_date.Date><p>Date, drawn by ui_date.Date. api <!>.</p><div><div><button type=button data-step=-1 aria-label="The month before">‹</button><span data-month-name> </span><button type=button data-step=1 aria-label="The month after">›</button></div><table data-grid aria-label="The days of the month. Press a day to set the date."><thead><tr></tr></thead><tbody></tbody></table></div><div><span data-note>`),
  _tmpl$2 = /*#__PURE__*/_$template(`<th scope=col>`),
  _tmpl$3 = /*#__PURE__*/_$template(`<tr>`),
  _tmpl$4 = /*#__PURE__*/_$template(`<td>`),
  _tmpl$5 = /*#__PURE__*/_$template(`<span>`),
  _tmpl$6 = /*#__PURE__*/_$template(`<button type=button>`),
  _tmpl$7 = /*#__PURE__*/_$template(`<label><span></span><input type=text inputmode=numeric>`);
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
import styles from './component.module.css';

/** The value this editor holds: the type of adl/ui_date.adl. */

/**
 * The editing state. It holds the **text** of each box, because a half
 * typed number is text and not a value. The grid reads the same three
 * strings, so the month and the boxes cannot disagree.
 */

/** Which box, and which part of the date. */

/**
 * What the view sends back. A box sends the text a person typed; the
 * grid and the two month arrows send a whole date, so one event is one
 * state.
 */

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
  year: {
    min: 1,
    max: 9999
  },
  month: {
    min: 1,
    max: 12
  },
  day: {
    min: 1,
    max: 31
  }
};

/** The three boxes, in the order they are drawn. */
const FIELDS = [{
  field: 'year',
  label: 'year'
}, {
  field: 'month',
  label: 'month'
}, {
  field: 'day',
  label: 'day'
}];

/** The month names, for the heading. A number is not a month. */
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The weekday heads, Monday first, as a week is read here. */
const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

/**
 * The days in one month.
 *
 * Day 0 of the next month is the last day of this one, and `Date.UTC`
 * holds every leap year rule, so this is the whole of the calendar
 * this component needs. UTC, not the local zone: a month's length does
 * not depend on where a person is.
 */
export function daysInMonth(year, month) {
  if (!Number.isFinite(year) || !Number.isFinite(month)) return 31;
  if (month < BOUNDS.month.min || month > BOUNDS.month.max) return 31;
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Which column the first of the month falls in, counting Monday as 0.
 * `getUTCDay` counts Sunday as 0, so Sunday moves to the end.
 */
export function firstColumn(year, month) {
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
export function monthGrid(year, month) {
  const length = daysInMonth(year, month);
  const lead = firstColumn(year, month);
  const cells = [];
  for (let i = 0; i < lead; i += 1) cells.push(null);
  for (let d = 1; d <= length; d += 1) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);
  const rows = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  return rows;
}

/**
 * The month before or after one month, with the year carried.
 *
 * `step` is -1 or 1. It answers the year and the month alone: a day
 * that the next month does not hold is the caller's to decide.
 */
export function movedMonth(year, month, step) {
  const zero = month - 1 + step;
  return {
    year: year + Math.floor(zero / 12),
    month: (zero % 12 + 12) % 12 + 1
  };
}
const component = {
  api: '1',
  // Matched by CustomRegistry.byType, so every instantiation of a
  // generic matches too. demo.Date is the spike page's own declaration
  // of the same three fields, prd section 22; this component declares
  // ui_date.Date alone, because two texts at one member path is the
  // conflict prd section 21 names.
  renders: [{
    moduleName: 'ui_date',
    name: 'Date'
  }, {
    moduleName: 'demo',
    name: 'Date'
  }],
  // Matched by CustomRegistry.byAnnotation on common.ui.CustomRenderer.
  // The same annotation on a person's own declaration reaches this
  // component, whatever that declaration is named.
  keys: ['datepicker'],
  veditor(ctx, host) {
    // The host's own number field, one per box, with that box's
    // bounds. One place decides what text is a number and what the
    // message says when it is not. The day's upper bound is 31 here,
    // and the month's own length is checked in valueFromState: a
    // field's bound cannot depend on another field.
    const fields = {
      year: host.numberField(BOUNDS.year.min, BOUNDS.year.max),
      month: host.numberField(BOUNDS.month.min, BOUNDS.month.max),
      day: host.numberField(BOUNDS.day.min, BOUNDS.day.max)
    };
    const editor = {
      initialState: {
        year: '2026',
        month: '1',
        day: '1'
      },
      stateFromValue: value => ({
        year: fields.year.toText(value.year),
        month: fields.month.toText(value.month),
        day: fields.day.toText(value.day)
      }),
      valueFromState: state => {
        const errors = [];
        for (const {
          field,
          label
        } of FIELDS) {
          const bad = fields[field].validate(state[field]);
          if (bad !== null) errors.push(`${label}: ${bad}`);
        }
        if (errors.length > 0) return {
          isValid: false,
          errors
        };
        const value = {
          year: fields.year.fromText(state.year),
          month: fields.month.fromText(state.month),
          day: fields.day.fromText(state.day)
        };
        // The one rule the three fields cannot hold on their own.
        const length = daysInMonth(value.year, value.month);
        if (value.day > length) {
          return {
            isValid: false,
            errors: [`day: ${MONTHS[value.month - 1]} ${value.year} has ${length} days`]
          };
        }
        return {
          isValid: true,
          value
        };
      },
      // Pure, and the one transition. A box writes one string; a pick
      // writes all three, so the grid and the boxes move together.
      update: (state, change) => change.kind === 'box' ? {
        ...state,
        [change.field]: change.text
      } : {
        year: fields.year.toText(change.year),
        month: fields.month.toText(change.month),
        day: fields.day.toText(change.day)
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
          const known = Number.isFinite(year) && Number.isFinite(monthNo) && monthNo >= BOUNDS.month.min && monthNo <= BOUNDS.month.max;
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
            rows: known ? monthGrid(year, monthNo) : []
          };
        });
        const pick = day => {
          const m = month();
          onUpdate({
            kind: 'pick',
            year: m.year,
            month: m.month,
            day
          });
        };

        // A month arrow keeps the day where it can. February after
        // 31 January is the 28th or the 29th: the day is cut to the
        // month's length, because an arrow is a move and not a mistake.
        const step = by => {
          const m = month();
          if (!m.known) return;
          const {
            year,
            month: monthNo
          } = movedMonth(m.year, m.month, by);
          const length = daysInMonth(year, monthNo);
          const day = Number.isFinite(m.day) ? Math.min(Math.max(m.day, 1), length) : 1;
          setMoves(n => n + 1);
          onUpdate({
            kind: 'pick',
            year,
            month: monthNo,
            day
          });
        };
        return (() => {
          var _el$ = _tmpl$(),
            _el$2 = _el$.firstChild,
            _el$3 = _el$2.firstChild,
            _el$8 = _el$3.nextSibling,
            _el$7 = _el$8.nextSibling,
            _el$9 = _el$2.nextSibling,
            _el$0 = _el$9.firstChild,
            _el$1 = _el$0.firstChild,
            _el$10 = _el$1.nextSibling,
            _el$11 = _el$10.firstChild,
            _el$12 = _el$10.nextSibling,
            _el$13 = _el$0.nextSibling,
            _el$14 = _el$13.firstChild,
            _el$15 = _el$14.firstChild,
            _el$16 = _el$14.nextSibling,
            _el$17 = _el$9.nextSibling,
            _el$18 = _el$17.firstChild;
          _$insert(_el$2, () => host.api, _el$8);
          _el$1.$$click = () => step(-1);
          _$insert(_el$10, () => month().name, _el$11);
          _$insert(_el$10, (() => {
            var _c$ = _$memo(() => !!month().known);
            return () => _c$() ? month().year : '';
          })(), null);
          _el$12.$$click = () => step(1);
          _$insert(_el$15, () => WEEKDAYS.map(d => (() => {
            var _el$19 = _tmpl$2();
            _$insert(_el$19, d);
            _$effect(() => _$className(_el$19, styles.weekday));
            return _el$19;
          })()));
          _$insert(_el$16, () => month().rows.map(row => (() => {
            var _el$20 = _tmpl$3();
            _$insert(_el$20, () => row.map(day => (() => {
              var _el$21 = _tmpl$4();
              _$insert(_el$21, day === null ? (() => {
                var _el$22 = _tmpl$5();
                _$effect(() => _$className(_el$22, styles.blank));
                return _el$22;
              })() : (() => {
                var _el$23 = _tmpl$6();
                _el$23.$$click = () => pick(day);
                _$setAttribute(_el$23, "data-day", day);
                _$insert(_el$23, day);
                _$effect(_p$ => {
                  var _v$10 = styles.day,
                    _v$11 = day === month().day ? 'yes' : 'no',
                    _v$12 = day === month().day;
                  _v$10 !== _p$.e && _$className(_el$23, _p$.e = _v$10);
                  _v$11 !== _p$.t && _$setAttribute(_el$23, "data-chosen", _p$.t = _v$11);
                  _v$12 !== _p$.a && _$setAttribute(_el$23, "aria-pressed", _p$.a = _v$12);
                  return _p$;
                }, {
                  e: undefined,
                  t: undefined,
                  a: undefined
                });
                return _el$23;
              })());
              _$effect(() => _$className(_el$21, styles.cell));
              return _el$21;
            })()));
            return _el$20;
          })()));
          _$insert(_el$17, () => FIELDS.map(({
            field,
            label
          }) => (() => {
            var _el$24 = _tmpl$7(),
              _el$25 = _el$24.firstChild,
              _el$26 = _el$25.nextSibling;
            _$insert(_el$25, label);
            _el$26.$$input = e => onUpdate({
              kind: 'box',
              field,
              text: e.currentTarget.value
            });
            _$setAttribute(_el$26, "spellcheck", false);
            _$setAttribute(_el$26, "data-field", field);
            _$effect(_p$ => {
              var _v$13 = styles.field,
                _v$14 = styles.label,
                _v$15 = styles.input;
              _v$13 !== _p$.e && _$className(_el$24, _p$.e = _v$13);
              _v$14 !== _p$.t && _$className(_el$25, _p$.t = _v$14);
              _v$15 !== _p$.a && _$className(_el$26, _p$.a = _v$15);
              return _p$;
            }, {
              e: undefined,
              t: undefined,
              a: undefined
            });
            _$effect(() => _el$26.value = state()[field]);
            return _el$24;
          })()), _el$18);
          _$insert(_el$18, (() => {
            var _c$2 = _$memo(() => !!!month().known);
            return () => _c$2() ? 'month 1 to 12' : _$memo(() => !!month().off)() ? `${month().name} has ${month().length} days` : `${month().length} days`;
          })());
          _$effect(_p$ => {
            var _v$ = styles.root,
              _v$2 = styles.head,
              _v$3 = styles.calendar,
              _v$4 = styles.months,
              _v$5 = styles.arrow,
              _v$6 = styles.monthName,
              _v$7 = styles.arrow,
              _v$8 = styles.grid,
              _v$9 = moves(),
              _v$0 = styles.boxes,
              _v$1 = styles.note;
            _v$ !== _p$.e && _$className(_el$, _p$.e = _v$);
            _v$2 !== _p$.t && _$className(_el$2, _p$.t = _v$2);
            _v$3 !== _p$.a && _$className(_el$9, _p$.a = _v$3);
            _v$4 !== _p$.o && _$className(_el$0, _p$.o = _v$4);
            _v$5 !== _p$.i && _$className(_el$1, _p$.i = _v$5);
            _v$6 !== _p$.n && _$className(_el$10, _p$.n = _v$6);
            _v$7 !== _p$.s && _$className(_el$12, _p$.s = _v$7);
            _v$8 !== _p$.h && _$className(_el$13, _p$.h = _v$8);
            _v$9 !== _p$.r && _$setAttribute(_el$13, "data-moves", _p$.r = _v$9);
            _v$0 !== _p$.d && _$className(_el$17, _p$.d = _v$0);
            _v$1 !== _p$.l && _$className(_el$18, _p$.l = _v$1);
            return _p$;
          }, {
            e: undefined,
            t: undefined,
            a: undefined,
            o: undefined,
            i: undefined,
            n: undefined,
            s: undefined,
            h: undefined,
            r: undefined,
            d: undefined,
            l: undefined
          });
          return _el$;
        })();
      }
    };
    return editor;
  }
};
export default component;
_$delegateEvents(["click", "input"]);
