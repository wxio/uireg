import { template as _$template } from "solid-js/web";
import { delegateEvents as _$delegateEvents } from "solid-js/web";
import { setAttribute as _$setAttribute } from "solid-js/web";
import { className as _$className } from "solid-js/web";
import { effect as _$effect } from "solid-js/web";
import { memo as _$memo } from "solid-js/web";
import { insert as _$insert } from "solid-js/web";
var _tmpl$ = /*#__PURE__*/_$template(`<div data-remote-component=ui_cust_comp.Geoloc><p>Geoloc, drawn by ui_cust_comp.Geoloc. api <!>.</p><div><svg role=application aria-label="A map of the world. Drag the pin to set the latitude and the longitude."><rect x=0 y=0></rect><line data-axis=prime-meridian y1=0></line><line data-axis=equator x1=0></line><g data-pin><line x1=0 y1=0 x2=0 y2=-14></line><circle cx=0 cy=-16 r=5></circle><circle cx=0 cy=0 r=2></circle><text y=-14></text></g></svg></div><div><span data-note>`),
  _tmpl$2 = /*#__PURE__*/_$template(`<svg><line y1=0></svg>`, false, true, false),
  _tmpl$3 = /*#__PURE__*/_$template(`<svg><line x1=0></svg>`, false, true, false),
  _tmpl$4 = /*#__PURE__*/_$template(`<label><span></span><input type=text inputmode=decimal>`);
// ui_cust_comp.Geoloc: one custom editor, loaded by the page at run time.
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
// An SVG graticule, a pin a person drags, and the two number boxes
// beside it, prd section 12.2. It fetches nothing: a machine with no
// route out draws the same map.
//
// **The pin and the two boxes are one state.** A drag writes both
// numbers; a keystroke in a box moves the pin. There is no second copy
// of the coordinates and no effect that copies one into the other.
//
// # The boxes do not clamp
//
// A latitude a person types is read as it is. 100 is **invalid**, and
// `valueFromState` says which box and what the bound is; it does not
// quietly become 90. A drag cannot leave the map, so a drag never makes
// an invalid state. While a number is out of range the pin is drawn at
// the edge it ran past, and the map marks it as off.

import { createMemo, createSignal } from 'solid-js';
import styles from './component.module.css';

/** The value this editor holds: the type of adl/ui_cust_comp.adl. */

/**
 * The editing state. It holds the **text** of each box, because a half
 * typed number is text and not a value. The pin reads the same two
 * strings, so the map and the boxes cannot disagree.
 */

/** Which box, and which number of the pair. */

/**
 * What the view sends back. A box sends the text a person typed; a drag
 * sends both numbers at once, so one event is one state.
 */

/** This component's name, which the host writes on the root element. */
const NAME = 'ui_cust_comp.Geoloc';

/** The type the editor draws, for the line above the map. */
const TYPE = 'Geoloc';

/** The bounds of each number, in degrees. */
export const BOUNDS = {
  lat: {
    min: -90,
    max: 90
  },
  long: {
    min: -180,
    max: 180
  }
};

/**
 * The map's own coordinate space, in degrees, so one degree is one unit
 * of the `viewBox` and no rule converts twice.
 */
const MAP = {
  width: BOUNDS.long.max - BOUNDS.long.min,
  height: BOUNDS.lat.max - BOUNDS.lat.min,
  /** A graticule line every this many degrees. */
  step: 30
};

/** The two boxes, in the order they are drawn. */
const FIELDS = [{
  field: 'lat',
  label: 'lat'
}, {
  field: 'long',
  label: 'long'
}];

/** The part of a `DOMRect` the drag reads. */

/** 0.01 of a degree is about a kilometre, and it reads in a box. */
function round2(n) {
  return Math.round(n * 100) / 100;
}
function clamp(n, min, max) {
  return n < min ? min : n > max ? max : n;
}

/**
 * The coordinates a point in the map stands for.
 *
 * It is the drag with the DOM taken out: the caller gives the box and
 * the pointer, and the answer is inside the bounds whatever the pointer
 * did. A box with no area answers the middle of the map, which is what
 * a layout that has not happened yet deserves.
 */
export function coordsAt(box, clientX, clientY) {
  if (box.width <= 0 || box.height <= 0) return {
    lat: 0,
    long: 0
  };
  const across = (clientX - box.left) / box.width;
  const down = (clientY - box.top) / box.height;
  return {
    lat: round2(clamp(BOUNDS.lat.max - down * MAP.height, BOUNDS.lat.min, BOUNDS.lat.max)),
    long: round2(clamp(BOUNDS.long.min + across * MAP.width, BOUNDS.long.min, BOUNDS.long.max))
  };
}

/** Where the pin is drawn, in the map's own units. */
export function pinAt(lat, long) {
  return {
    x: clamp(long, BOUNDS.long.min, BOUNDS.long.max) - BOUNDS.long.min,
    y: BOUNDS.lat.max - clamp(lat, BOUNDS.lat.min, BOUNDS.lat.max)
  };
}

/** The degrees of each graticule line, from one edge to the other. */
export function graticule(min, max) {
  const lines = [];
  for (let d = min; d <= max; d += MAP.step) lines.push(d);
  return lines;
}
const component = {
  api: '1',
  // Matched by CustomRegistry.byType, so every instantiation of a
  // generic matches too. demo.Geoloc is the spike page's own
  // declaration of the same two fields, prd section 22; this component
  // declares ui_cust_comp.Geoloc alone, because two texts at one member
  // path is the conflict prd section 21 names.
  renders: [{
    moduleName: 'ui_cust_comp',
    name: 'Geoloc'
  }, {
    moduleName: 'demo',
    name: 'Geoloc'
  }],
  // Matched by CustomRegistry.byAnnotation on common.ui.CustomRenderer.
  // The same annotation on a person's own declaration reaches this
  // component, whatever that declaration is named.
  keys: ['geoloc'],
  veditor(ctx, host) {
    // The host's own number field, one per box, with that box's bounds.
    // One place decides what text is a number and what the message says
    // when it is not.
    const fields = {
      lat: host.numberField(BOUNDS.lat.min, BOUNDS.lat.max),
      long: host.numberField(BOUNDS.long.min, BOUNDS.long.max)
    };
    const editor = {
      initialState: {
        lat: '0',
        long: '0'
      },
      stateFromValue: value => ({
        lat: fields.lat.toText(value.lat),
        long: fields.long.toText(value.long)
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
        return {
          isValid: true,
          value: {
            lat: fields.lat.fromText(state.lat),
            long: fields.long.fromText(state.long)
          }
        };
      },
      // Pure, and the one transition. A box writes one string; a drag
      // writes both, so the pin and the boxes move together.
      update: (state, change) => change.kind === 'box' ? {
        ...state,
        [change.field]: change.text
      } : {
        lat: fields.lat.toText(change.lat),
        long: fields.long.toText(change.long)
      },
      // Called **once** per editor. It reads `state()` as it draws, so
      // a keystroke writes to one input and keeps the caret.
      render: (state, onUpdate) => {
        // A signal made in this module, read by the host's own root.
        // One copy of Solid is what makes that read work.
        const [dragging, setDragging] = createSignal(false);

        // A memo over the host's state thunk. This is the read that
        // crosses the boundary, and it is the pin's one input.
        const pin = createMemo(() => {
          const s = state();
          const lat = Number.parseFloat(s.lat);
          const long = Number.parseFloat(s.long);
          const known = Number.isFinite(lat) && Number.isFinite(long);
          const off = known && (lat < BOUNDS.lat.min || lat > BOUNDS.lat.max || long < BOUNDS.long.min || long > BOUNDS.long.max);
          const {
            x,
            y
          } = pinAt(known ? lat : 0, known ? long : 0);
          return {
            x,
            y,
            known,
            off,
            text: `${s.lat}, ${s.long}`
          };
        });
        const moveTo = (svg, clientX, clientY) => {
          const {
            lat,
            long
          } = coordsAt(svg.getBoundingClientRect(), clientX, clientY);
          onUpdate({
            kind: 'pin',
            lat,
            long
          });
        };
        const onPointerDown = e => {
          // The map takes the gesture, so the page does not select text
          // or start a drag of its own.
          e.preventDefault();
          setDragging(true);
          e.currentTarget.setPointerCapture?.(e.pointerId);
          moveTo(e.currentTarget, e.clientX, e.clientY);
        };
        const onPointerMove = e => {
          if (!dragging()) return;
          moveTo(e.currentTarget, e.clientX, e.clientY);
        };
        const onPointerUp = e => {
          setDragging(false);
          e.currentTarget.releasePointerCapture?.(e.pointerId);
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
            _el$11 = _el$10.nextSibling,
            _el$12 = _el$11.nextSibling,
            _el$13 = _el$12.firstChild,
            _el$14 = _el$13.nextSibling,
            _el$15 = _el$14.nextSibling,
            _el$16 = _el$15.nextSibling,
            _el$17 = _el$9.nextSibling,
            _el$18 = _el$17.firstChild;
          _$insert(_el$2, () => host.api, _el$8);
          _el$0.addEventListener("pointercancel", onPointerUp);
          _el$0.$$pointerup = onPointerUp;
          _el$0.$$pointermove = onPointerMove;
          _el$0.$$pointerdown = onPointerDown;
          _$insert(_el$0, () => graticule(BOUNDS.long.min, BOUNDS.long.max).map(d => (() => {
            var _el$19 = _tmpl$2();
            _$setAttribute(_el$19, "data-meridian", d);
            _$effect(_p$ => {
              var _v$28 = styles.line,
                _v$29 = d - BOUNDS.long.min,
                _v$30 = d - BOUNDS.long.min,
                _v$31 = MAP.height;
              _v$28 !== _p$.e && _$setAttribute(_el$19, "class", _p$.e = _v$28);
              _v$29 !== _p$.t && _$setAttribute(_el$19, "x1", _p$.t = _v$29);
              _v$30 !== _p$.a && _$setAttribute(_el$19, "x2", _p$.a = _v$30);
              _v$31 !== _p$.o && _$setAttribute(_el$19, "y2", _p$.o = _v$31);
              return _p$;
            }, {
              e: undefined,
              t: undefined,
              a: undefined,
              o: undefined
            });
            return _el$19;
          })()), _el$10);
          _$insert(_el$0, () => graticule(BOUNDS.lat.min, BOUNDS.lat.max).map(d => (() => {
            var _el$20 = _tmpl$3();
            _$setAttribute(_el$20, "data-parallel", d);
            _$effect(_p$ => {
              var _v$32 = styles.line,
                _v$33 = BOUNDS.lat.max - d,
                _v$34 = MAP.width,
                _v$35 = BOUNDS.lat.max - d;
              _v$32 !== _p$.e && _$setAttribute(_el$20, "class", _p$.e = _v$32);
              _v$33 !== _p$.t && _$setAttribute(_el$20, "y1", _p$.t = _v$33);
              _v$34 !== _p$.a && _$setAttribute(_el$20, "x2", _p$.a = _v$34);
              _v$35 !== _p$.o && _$setAttribute(_el$20, "y2", _p$.o = _v$35);
              return _p$;
            }, {
              e: undefined,
              t: undefined,
              a: undefined,
              o: undefined
            });
            return _el$20;
          })()), _el$10);
          _$insert(_el$16, () => pin().text);
          _$insert(_el$17, () => FIELDS.map(({
            field,
            label
          }) => (() => {
            var _el$21 = _tmpl$4(),
              _el$22 = _el$21.firstChild,
              _el$23 = _el$22.nextSibling;
            _$insert(_el$22, label);
            _el$23.$$input = e => onUpdate({
              kind: 'box',
              field,
              text: e.currentTarget.value
            });
            _$setAttribute(_el$23, "spellcheck", false);
            _$setAttribute(_el$23, "data-field", field);
            _$effect(_p$ => {
              var _v$36 = styles.field,
                _v$37 = styles.label,
                _v$38 = styles.input;
              _v$36 !== _p$.e && _$className(_el$21, _p$.e = _v$36);
              _v$37 !== _p$.t && _$className(_el$22, _p$.t = _v$37);
              _v$38 !== _p$.a && _$className(_el$23, _p$.a = _v$38);
              return _p$;
            }, {
              e: undefined,
              t: undefined,
              a: undefined
            });
            _$effect(() => _el$23.value = state()[field]);
            return _el$21;
          })()), _el$18);
          _$insert(_el$18, () => pin().off ? 'out of range' : 'degrees');
          _$effect(_p$ => {
            var _v$ = styles.root,
              _v$2 = styles.head,
              _v$3 = styles.map,
              _v$4 = styles.graticule,
              _v$5 = `0 0 ${MAP.width} ${MAP.height}`,
              _v$6 = dragging() ? 'yes' : 'no',
              _v$7 = styles.sea,
              _v$8 = MAP.width,
              _v$9 = MAP.height,
              _v$0 = styles.axis,
              _v$1 = MAP.width / 2,
              _v$10 = MAP.width / 2,
              _v$11 = MAP.height,
              _v$12 = styles.axis,
              _v$13 = MAP.height / 2,
              _v$14 = MAP.width,
              _v$15 = MAP.height / 2,
              _v$16 = styles.pin,
              _v$17 = pin().known ? 'yes' : 'no',
              _v$18 = pin().off ? 'yes' : 'no',
              _v$19 = `translate(${pin().x} ${pin().y})`,
              _v$20 = styles.stalk,
              _v$21 = styles.pinHead,
              _v$22 = styles.dot,
              _v$23 = styles.pinText,
              _v$24 = pin().x > MAP.width * 0.75 ? -10 : 10,
              _v$25 = pin().x > MAP.width * 0.75 ? 'end' : 'start',
              _v$26 = styles.boxes,
              _v$27 = styles.note;
            _v$ !== _p$.e && _$className(_el$, _p$.e = _v$);
            _v$2 !== _p$.t && _$className(_el$2, _p$.t = _v$2);
            _v$3 !== _p$.a && _$className(_el$9, _p$.a = _v$3);
            _v$4 !== _p$.o && _$setAttribute(_el$0, "class", _p$.o = _v$4);
            _v$5 !== _p$.i && _$setAttribute(_el$0, "viewBox", _p$.i = _v$5);
            _v$6 !== _p$.n && _$setAttribute(_el$0, "data-dragging", _p$.n = _v$6);
            _v$7 !== _p$.s && _$setAttribute(_el$1, "class", _p$.s = _v$7);
            _v$8 !== _p$.h && _$setAttribute(_el$1, "width", _p$.h = _v$8);
            _v$9 !== _p$.r && _$setAttribute(_el$1, "height", _p$.r = _v$9);
            _v$0 !== _p$.d && _$setAttribute(_el$10, "class", _p$.d = _v$0);
            _v$1 !== _p$.l && _$setAttribute(_el$10, "x1", _p$.l = _v$1);
            _v$10 !== _p$.u && _$setAttribute(_el$10, "x2", _p$.u = _v$10);
            _v$11 !== _p$.c && _$setAttribute(_el$10, "y2", _p$.c = _v$11);
            _v$12 !== _p$.w && _$setAttribute(_el$11, "class", _p$.w = _v$12);
            _v$13 !== _p$.m && _$setAttribute(_el$11, "y1", _p$.m = _v$13);
            _v$14 !== _p$.f && _$setAttribute(_el$11, "x2", _p$.f = _v$14);
            _v$15 !== _p$.y && _$setAttribute(_el$11, "y2", _p$.y = _v$15);
            _v$16 !== _p$.g && _$setAttribute(_el$12, "class", _p$.g = _v$16);
            _v$17 !== _p$.p && _$setAttribute(_el$12, "data-known", _p$.p = _v$17);
            _v$18 !== _p$.b && _$setAttribute(_el$12, "data-off", _p$.b = _v$18);
            _v$19 !== _p$.T && _$setAttribute(_el$12, "transform", _p$.T = _v$19);
            _v$20 !== _p$.A && _$setAttribute(_el$13, "class", _p$.A = _v$20);
            _v$21 !== _p$.O && _$setAttribute(_el$14, "class", _p$.O = _v$21);
            _v$22 !== _p$.I && _$setAttribute(_el$15, "class", _p$.I = _v$22);
            _v$23 !== _p$.S && _$setAttribute(_el$16, "class", _p$.S = _v$23);
            _v$24 !== _p$.W && _$setAttribute(_el$16, "x", _p$.W = _v$24);
            _v$25 !== _p$.C && _$setAttribute(_el$16, "text-anchor", _p$.C = _v$25);
            _v$26 !== _p$.B && _$className(_el$17, _p$.B = _v$26);
            _v$27 !== _p$.v && _$className(_el$18, _p$.v = _v$27);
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
            l: undefined,
            u: undefined,
            c: undefined,
            w: undefined,
            m: undefined,
            f: undefined,
            y: undefined,
            g: undefined,
            p: undefined,
            b: undefined,
            T: undefined,
            A: undefined,
            O: undefined,
            I: undefined,
            S: undefined,
            W: undefined,
            C: undefined,
            B: undefined,
            v: undefined
          });
          return _el$;
        })();
      }
    };
    return editor;
  }
};
export default component;
_$delegateEvents(["pointerdown", "pointermove", "pointerup", "input"]);
