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

/** The value this editor holds: the type of adl/ui_cust_comp.adl. */
export interface Value {
  lat: number;
  long: number;
}

/**
 * The editing state. It holds the **text** of each box, because a half
 * typed number is text and not a value. The pin reads the same two
 * strings, so the map and the boxes cannot disagree.
 */
export interface State {
  lat: string;
  long: string;
}

/** Which box, and which number of the pair. */
export type Field = 'lat' | 'long';

/**
 * What the view sends back. A box sends the text a person typed; a drag
 * sends both numbers at once, so one event is one state.
 */
export type Change =
  | { kind: 'box'; field: Field; text: string }
  | { kind: 'pin'; lat: number; long: number };

/** This component's name, which the host writes on the root element. */
const NAME = 'ui_cust_comp.Geoloc';

/** The type the editor draws, for the line above the map. */
const TYPE = 'Geoloc';

/** The bounds of each number, in degrees. */
export const BOUNDS = {
  lat: { min: -90, max: 90 },
  long: { min: -180, max: 180 },
} as const;

/**
 * The map's own coordinate space, in degrees, so one degree is one unit
 * of the `viewBox` and no rule converts twice.
 */
const MAP = {
  width: BOUNDS.long.max - BOUNDS.long.min,
  height: BOUNDS.lat.max - BOUNDS.lat.min,
  /** A graticule line every this many degrees. */
  step: 30,
} as const;

/** The two boxes, in the order they are drawn. */
const FIELDS: { field: Field; label: string }[] = [
  { field: 'lat', label: 'lat' },
  { field: 'long', label: 'long' },
];

/** The part of a `DOMRect` the drag reads. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** 0.01 of a degree is about a kilometre, and it reads in a box. */
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp(n: number, min: number, max: number): number {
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
export function coordsAt(box: Box, clientX: number, clientY: number): Value {
  if (box.width <= 0 || box.height <= 0) return { lat: 0, long: 0 };
  const across = (clientX - box.left) / box.width;
  const down = (clientY - box.top) / box.height;
  return {
    lat: round2(clamp(BOUNDS.lat.max - down * MAP.height, BOUNDS.lat.min, BOUNDS.lat.max)),
    long: round2(clamp(BOUNDS.long.min + across * MAP.width, BOUNDS.long.min, BOUNDS.long.max)),
  };
}

/** Where the pin is drawn, in the map's own units. */
export function pinAt(lat: number, long: number): { x: number; y: number } {
  return {
    x: clamp(long, BOUNDS.long.min, BOUNDS.long.max) - BOUNDS.long.min,
    y: BOUNDS.lat.max - clamp(lat, BOUNDS.lat.min, BOUNDS.lat.max),
  };
}

/** The degrees of each graticule line, from one edge to the other. */
export function graticule(min: number, max: number): number[] {
  const lines: number[] = [];
  for (let d = min; d <= max; d += MAP.step) lines.push(d);
  return lines;
}

const component: RemoteComponent<JSX.Element> = {
  api: '1',

  // Matched by CustomRegistry.byType, so every instantiation of a
  // generic matches too. demo.Geoloc is the spike page's own
  // declaration of the same two fields, prd section 22; this component
  // declares ui_cust_comp.Geoloc alone, because two texts at one member
  // path is the conflict prd section 21 names.
  renders: [
    { moduleName: 'ui_cust_comp', name: 'Geoloc' },
    { moduleName: 'demo', name: 'Geoloc' },
  ],

  // Matched by CustomRegistry.byAnnotation on common.ui.CustomRenderer.
  // The same annotation on a person's own declaration reaches this
  // component, whatever that declaration is named.
  keys: ['geoloc'],

  veditor(ctx: CustomContext, host: Host<JSX.Element>): OVEditor<unknown, JSX.Element> | null {
    // The host's own number field, one per box, with that box's bounds.
    // One place decides what text is a number and what the message says
    // when it is not.
    const fields: Record<Field, FieldFns<number>> = {
      lat: host.numberField(BOUNDS.lat.min, BOUNDS.lat.max),
      long: host.numberField(BOUNDS.long.min, BOUNDS.long.max),
    };

    const editor: IVEditor<Value, State, Change, JSX.Element> = {
      initialState: { lat: '0', long: '0' },

      stateFromValue: (value) => ({
        lat: fields.lat.toText(value.lat),
        long: fields.long.toText(value.long),
      }),

      valueFromState: (state) => {
        const errors: string[] = [];
        for (const { field, label } of FIELDS) {
          const bad = fields[field].validate(state[field]);
          if (bad !== null) errors.push(`${label}: ${bad}`);
        }
        if (errors.length > 0) return { isValid: false, errors };
        return {
          isValid: true,
          value: {
            lat: fields.lat.fromText(state.lat),
            long: fields.long.fromText(state.long),
          },
        };
      },

      // Pure, and the one transition. A box writes one string; a drag
      // writes both, so the pin and the boxes move together.
      update: (state, change) =>
        change.kind === 'box'
          ? { ...state, [change.field]: change.text }
          : { lat: fields.lat.toText(change.lat), long: fields.long.toText(change.long) },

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
          const off =
            known &&
            (lat < BOUNDS.lat.min ||
              lat > BOUNDS.lat.max ||
              long < BOUNDS.long.min ||
              long > BOUNDS.long.max);
          const { x, y } = pinAt(known ? lat : 0, known ? long : 0);
          return { x, y, known, off, text: `${s.lat}, ${s.long}` };
        });

        const moveTo = (svg: SVGSVGElement, clientX: number, clientY: number): void => {
          const { lat, long } = coordsAt(svg.getBoundingClientRect(), clientX, clientY);
          onUpdate({ kind: 'pin', lat, long });
        };

        const onPointerDown = (e: PointerEvent & { currentTarget: SVGSVGElement }): void => {
          // The map takes the gesture, so the page does not select text
          // or start a drag of its own.
          e.preventDefault();
          setDragging(true);
          e.currentTarget.setPointerCapture?.(e.pointerId);
          moveTo(e.currentTarget, e.clientX, e.clientY);
        };

        const onPointerMove = (e: PointerEvent & { currentTarget: SVGSVGElement }): void => {
          if (!dragging()) return;
          moveTo(e.currentTarget, e.clientX, e.clientY);
        };

        const onPointerUp = (e: PointerEvent & { currentTarget: SVGSVGElement }): void => {
          setDragging(false);
          e.currentTarget.releasePointerCapture?.(e.pointerId);
        };

        return (
          <div class={styles.root} data-remote-component={NAME}>
            <p class={styles.head}>
              {TYPE}, drawn by {NAME}. api {host.api}.
            </p>

            <div class={styles.map}>
              <svg
                class={styles.graticule}
                viewBox={`0 0 ${MAP.width} ${MAP.height}`}
                role="application"
                aria-label="A map of the world. Drag the pin to set the latitude and the longitude."
                data-dragging={dragging() ? 'yes' : 'no'}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
              >
                <rect class={styles.sea} x={0} y={0} width={MAP.width} height={MAP.height} />

                {/* One line per meridian, then one per parallel. The
                    prime meridian and the equator are drawn again,
                    thicker, so the two a reader counts from stand out. */}
                {graticule(BOUNDS.long.min, BOUNDS.long.max).map((d) => (
                  <line
                    class={styles.line}
                    data-meridian={d}
                    x1={d - BOUNDS.long.min}
                    y1={0}
                    x2={d - BOUNDS.long.min}
                    y2={MAP.height}
                  />
                ))}
                {graticule(BOUNDS.lat.min, BOUNDS.lat.max).map((d) => (
                  <line
                    class={styles.line}
                    data-parallel={d}
                    x1={0}
                    y1={BOUNDS.lat.max - d}
                    x2={MAP.width}
                    y2={BOUNDS.lat.max - d}
                  />
                ))}
                <line
                  class={styles.axis}
                  data-axis="prime-meridian"
                  x1={MAP.width / 2}
                  y1={0}
                  x2={MAP.width / 2}
                  y2={MAP.height}
                />
                <line
                  class={styles.axis}
                  data-axis="equator"
                  x1={0}
                  y1={MAP.height / 2}
                  x2={MAP.width}
                  y2={MAP.height / 2}
                />

                {/* The pin, and its own coordinates beside it. The word
                    is at the thing: a reader of the map makes no eye
                    jump to the boxes to see where the pin is. */}
                <g
                  class={styles.pin}
                  data-pin=""
                  data-known={pin().known ? 'yes' : 'no'}
                  data-off={pin().off ? 'yes' : 'no'}
                  transform={`translate(${pin().x} ${pin().y})`}
                >
                  <line class={styles.stalk} x1={0} y1={0} x2={0} y2={-14} />
                  <circle class={styles.pinHead} cx={0} cy={-16} r={5} />
                  <circle class={styles.dot} cx={0} cy={0} r={2} />
                  <text
                    class={styles.pinText}
                    x={pin().x > MAP.width * 0.75 ? -10 : 10}
                    y={-14}
                    text-anchor={pin().x > MAP.width * 0.75 ? 'end' : 'start'}
                  >
                    {pin().text}
                  </text>
                </g>
              </svg>
            </div>

            <div class={styles.boxes}>
              {FIELDS.map(({ field, label }) => (
                <label class={styles.field}>
                  <span class={styles.label}>{label}</span>
                  <input
                    class={styles.input}
                    type="text"
                    inputmode="decimal"
                    spellcheck={false}
                    data-field={field}
                    value={state()[field]}
                    onInput={(e) => onUpdate({ kind: 'box', field, text: e.currentTarget.value })}
                  />
                </label>
              ))}
              <span class={styles.note} data-note="">
                {pin().off ? 'out of range' : 'degrees'}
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
