# ui_cust_comp.Geoloc.leaflet

**The tiles leave the browser.** Every tile this component draws is
asked of `tile.openstreetmap.org`, a third party, and the request
carries the person's IP address and the coordinates they are editing.
A custom component runs as the page and may call any origin that allows
it; this one does. The spike accepts the cost and does not close it:
`docs/features/071-spike-uireg/prd.md` section 13.2 is the entry, and a
cross-origin iframe or a worker is what would close it.

One custom UI component for the adl-ui form. The page fetches it from a
registry at run time and draws `Geoloc` with it, in place of the two
boxes the generic form gives. It is **version 2.0.0** of that map, and
`ui_cust_comp.Geoloc` is version 1.0.0: the same type, the same
`@CustomRenderer` key, an SVG graticule instead of tiles, and no
network at all. A binding chooses between the two, and prd section 12.3
binds this one to `flag:beta-map` alone.

**Read `AGENTS.md` before you edit `package.json` or `vite.config.ts`.**
Three rules there answer failures that no build reports.

## Build it

```sh
direnv allow     # once; node, pnpm, task and uireg
task build       # dist/component.js, one file
task test        # the VEditor contract, with no page
```

`task watch` rebuilds on every change.

## Try it

A component is seen on the demo page, not here. From the uireg
checkout:

```sh
task serve         # the registry, on 8099
task example       # version 1.0.0, bound to the bare key
task example:beta  # this one, 2.0.0, bound to flag:beta-map
```

Then open the host page, with the registry URL in its bar. The page is
the host repository's, not this directory's.

Type `import ui_cust_comp;` in the page's source pane, pick
`Geoloc`, and tick `beta-map` in the bar. The tiled map replaces the
SVG one, and the bar's key changes from `ui_cust_comp.Geoloc` to
`flag:beta-map/ui_cust_comp.Geoloc`. Untick it and the SVG map returns.

## Publish it

```sh
task publish --no-bind
uireg bind flag:beta-map/ui_cust_comp.Geoloc ui_cust_comp.Geoloc.leaflet@^2.0.0
```

`task example:beta` is those two commands in one.
**`--no-bind` is the point**: a publish binds the bare key by default,
which would give this map to every reader. A version 2.0.0 reaches
nobody until a key is bound to it (prd section 9).

**A version is published once.** Raise `version` in `uireg.json` before
the next publish.

## What is in it

| the file                   | what it is                              |
|----------------------------|-----------------------------------------|
| `src/index.tsx`            | the component: `api`, `renders`, `keys` |
| `src/component.css`        | Leaflet's stylesheet; not a CSS module  |
| `src/component.module.css` | its own styles; both build to one file  |
| `test/`                    | the VEditor contract over it            |
| `uireg.json`               | the manifest, without the file hashes   |
| `vite.config.ts`           | the build: one file, the names external |

**Leaflet's stylesheet cannot be a CSS module.** Leaflet writes its own
class names into the DOM, so a hashed name reaches no element.
`src/component.css` is therefore plain, and `src/component.module.css`
beside it holds the rules this component wrote. `cssCodeSplit: false`
makes the two one `dist/component.css`, which is the member the host
adds to its document.

**Leaflet is a dependency, and solid-js is not.** No import map answers
`leaflet`, so the build bundles it into `dist/component.js`. The page
holds the one copy of Solid, so the build marks the three Solid names
external. `AGENTS.md` rule 1 holds the second half.
