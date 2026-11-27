// ui_cust_comp.Geoloc.leaflet: the second version of the map, loaded by
// the page at run time.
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
// **`leaflet` is the other half of that rule, the right way round.** No
// import map answers it, so it is a dependency and the build bundles it
// into this one file. A component carries every library the page does
// not hold; prd section 14.3 measures what that costs.
//
// # What it draws
//
// A tiled map from OpenStreetMap, a marker the person drags, and the
// same two number boxes beside it: prd section 12.3. It is version
// 1.0.0's SVG graticule with the world drawn in, and the two versions
// answer the same type, so one flag swaps the whole editor.
//
// **The marker and the two boxes are one state**, as version 1.0.0's pin
// and boxes are. A drag writes both numbers; a keystroke in a box moves
// the marker. One `createEffect` reads the host's state thunk and moves
// the marker, and it is a no-op when the marker is already there, so the
// drag cannot feed itself.
//
// # The tiles leave the browser
//
// A tile request carries the person's IP address and the coordinates
// they are editing to a third party, `tile.openstreetmap.org`. The
// component is page code and may call any origin that allows it: prd
// section 13.2 counts the cost and the spike accepts it. `README.md`
// says it again for a reader who finds the directory.
//
// # The boxes do not clamp
//
// A latitude a person types is read as it is. 100 is **invalid**, and
// `valueFromState` says which box and what the bound is. While a number
// is out of range the marker stays where it was and the note beside the
// boxes reads `out of range`, so the map never says a value is on it
// that the value pane calls invalid.

import { createEffect, createMemo, createSignal, onCleanup, onMount } from 'solid-js';
import type { JSX } from 'solid-js';
import * as L from 'leaflet';
import type {
  CustomContext,
  FieldFns,
  Host,
  IVEditor,
  OVEditor,
  RemoteComponent,
} from '@host/adl-ui/model';

// Leaflet's own stylesheet, carried as this package's component.css.
// The file says why it is not a CSS module.
import './component.css';
import styles from './component.module.css';

// The marker's three images, as data URLs. **The import is the point.**
// Leaflet finds its default icon by reading the background image of its
// own `.leaflet-default-icon-path` rule and cutting `marker-icon.png`
// off the end, which a data URL has no end to cut; and an image the
// build emitted as a file is in no package, because a package carries
// component.js, component.css and the .adl members alone. So the three
// are imported here, inlined by `assetsInlineLimit: Infinity`, and given
// to one `L.Icon` the marker names.
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

/** The value this editor holds: the type of adl/ui_cust_comp.adl. */
export interface Value {
  lat: number;
  long: number;
}

/**
 * The editing state. It holds the **text** of each box, because a half
 * typed number is text and not a value. The marker reads the same two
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
 * or a click on the map sends both numbers at once, so one event is one
 * state.
 */
export type Change =
  | { kind: 'box'; field: Field; text: string }
  | { kind: 'pin'; lat: number; long: number };

/** This component's name, which the host writes on the root element. */
const NAME = 'ui_cust_comp.Geoloc.leaflet';

/** The type the editor draws, for the line above the map. */
const TYPE = 'Geoloc';

/** The bounds of each number, in degrees. */
export const BOUNDS = {
  lat: { min: -90, max: 90 },
  long: { min: -180, max: 180 },
} as const;

/** The tiles, and the attribution their licence asks for. */
const TILES = {
  url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '&copy; OpenStreetMap contributors',
  maxZoom: 19,
} as const;

/** The zoom one marker is shown at. */
const ZOOM = 4;

/**
 * How near is near enough to leave the marker alone, in degrees. The
 * boxes hold two decimal places, so half of the last place is the
 * largest difference a round trip can make.
 */
const EPSILON = 0.005;

/** The two boxes, in the order they are drawn. */
const FIELDS: { field: Field; label: string }[] = [
  { field: 'lat', label: 'lat' },
  { field: 'long', label: 'long' },
];

/** What the tile layer has done so far. */
export type Tiles = 'waiting' | 'drawn' | 'none';

/**
 * The marker's icon, with its three images as data URLs.
 *
 * Leaflet's own default icon reads a URL out of the loaded CSS, and the
 * build inlines that URL, so the default cannot be used here. The
 * numbers are Leaflet's own for these three images.
 */
const ICON = new L.Icon({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

/** 0.01 of a degree is about a kilometre, and it reads in a box. */
export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** What the marker and the note read, from the two strings of a state. */
export interface Pin {
  lat: number;
  long: number;
  /** Both boxes hold a number. */
  known: boolean;
  /** A number is outside its bounds, so the marker does not move. */
  off: boolean;
}

/**
 * The state as the map reads it.
 *
 * It is the whole of the arithmetic between the boxes and the marker,
 * and it is pure, so a test drives it with no map and no layout. jsdom
 * measures every box as zero, and Leaflet draws nothing from a box of
 * no size.
 */
export function pinOf(state: State): Pin {
  const lat = Number.parseFloat(state.lat);
  const long = Number.parseFloat(state.long);
  const known = Number.isFinite(lat) && Number.isFinite(long);
  const off =
    !known ||
    lat < BOUNDS.lat.min ||
    lat > BOUNDS.lat.max ||
    long < BOUNDS.long.min ||
    long > BOUNDS.long.max;
  return { lat: known ? lat : 0, long: known ? long : 0, known, off };
}

/**
 * The one line beside the boxes. The word is at the thing: a reader of
 * the map is told there why it is grey, and makes no eye jump to a
 * console.
 */
export function note(pin: Pin, tiles: Tiles): string {
  if (pin.off) return 'out of range';
  if (tiles === 'none') return 'no tiles';
  return 'degrees';
}

const component: RemoteComponent<JSX.Element> = {
  api: '1',

  // Matched by CustomRegistry.byType, so every instantiation of a
  // generic matches too. It is version 1.0.0's own type: the two
  // components answer one type, and a binding chooses between them.
  renders: [
    { moduleName: 'ui_cust_comp', name: 'Geoloc' },
    { moduleName: 'demo', name: 'Geoloc' },
  ],

  // Matched by CustomRegistry.byAnnotation on common.ui.CustomRenderer.
  // The key is version 1.0.0's key, for the same reason.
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
      // writes both, so the marker and the boxes move together.
      update: (state, change) =>
        change.kind === 'box'
          ? { ...state, [change.field]: change.text }
          : { lat: fields.lat.toText(change.lat), long: fields.long.toText(change.long) },

      // Called **once** per editor. It reads `state()` as it draws, so
      // a keystroke writes to one input and keeps the caret.
      render: (state, onUpdate) => {
        // A signal made in this module, read by the host's own root.
        // One copy of Solid is what makes that read work.
        const [tiles, setTiles] = createSignal<Tiles>('waiting');

        // A memo over the host's state thunk. This is the read that
        // crosses the boundary, and it is the marker's one input.
        const pin = createMemo(() => pinOf(state()));

        let canvas!: HTMLDivElement;
        let map: L.Map | null = null;
        let marker: L.Marker | null = null;

        // The map is built after the element is in the document:
        // Leaflet measures the box, and an element with no box draws no
        // tile.
        onMount(() => {
          const at = pin();
          map = L.map(canvas, {
            // The attribution is the licence's, and it stays.
            attributionControl: true,
            zoomControl: true,
          }).setView([at.lat, at.long], ZOOM);

          const layer = L.tileLayer(TILES.url, {
            attribution: TILES.attribution,
            maxZoom: TILES.maxZoom,
          });
          // A machine with no route out says so, rather than showing a
          // grey pane with no explanation.
          layer.on('tileerror', () => setTiles('none'));
          layer.on('load', () => setTiles((t) => (t === 'none' ? 'none' : 'drawn')));
          layer.addTo(map);

          marker = L.marker([at.lat, at.long], {
            draggable: true,
            keyboard: true,
            icon: ICON,
            title: 'Drag to set the latitude and the longitude',
          }).addTo(map);

          // A drag is one event per move, so the boxes follow the
          // marker as it goes and not only when it lands.
          marker.on('drag dragend', () => {
            const p = marker?.getLatLng();
            if (p === undefined) return;
            onUpdate({ kind: 'pin', lat: round2(p.lat), long: round2(p.lng) });
          });
          map.on('click', (e: L.LeafletMouseEvent) => {
            onUpdate({ kind: 'pin', lat: round2(e.latlng.lat), long: round2(e.latlng.lng) });
          });
        });

        // A map holds a resize listener and a pile of DOM, so it is
        // taken down when the host drops the editor.
        onCleanup(() => {
          map?.remove();
          map = null;
          marker = null;
        });

        // The one effect: the state moved, so the marker does. It is a
        // no-op when the marker is already there, which is what stops a
        // drag from feeding itself; and a number out of its bounds
        // leaves the marker where it was.
        createEffect(() => {
          const at = pin();
          if (map === null || marker === null || at.off) return;
          const now = marker.getLatLng();
          if (Math.abs(now.lat - at.lat) < EPSILON && Math.abs(now.lng - at.long) < EPSILON) {
            return;
          }
          marker.setLatLng([at.lat, at.long]);
          map.panTo([at.lat, at.long], { animate: false });
        });

        return (
          <div class={styles.root} data-remote-component={NAME}>
            <p class={styles.head}>
              {TYPE}, drawn by {NAME}. api {host.api}.
            </p>

            <div class={styles.map} data-map="" data-tiles={tiles()}>
              <div
                class={styles.canvas}
                data-canvas=""
                ref={canvas}
                role="application"
                aria-label="A map of the world. Drag the marker to set the latitude and the longitude."
              />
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
              <span class={styles.note} data-note="" data-off={pin().off ? 'yes' : 'no'}>
                {note(pin(), tiles())}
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
