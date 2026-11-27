# @uireg/playground

**The playground page.** Three panes and a bar: a sample's ADL
source, read-only, with a picker above it; the form `@uireg/adl-ui`
draws from the sample's compiled AST; the value that form holds, as
ADL JSON, live; and the registry bar, which names the base the page
asks and each component it loaded.
`docs/features/008-playground/prd.md` is the argument, and phase 2 of
its plan wraps this build in a binary.

## The samples

A sample is an ADL module under `samples/adl/`, compiled by `adlc`
into the combined AST the page imports:

| sample             | the type              | why it is here                 |
|--------------------|-----------------------|--------------------------------|
| `ui_cust_comp.adl` | `ui_cust_comp.Geoloc` | the geoloc example's type      |
| `ui_date.adl`      | `ui_date.Date`        | the datepicker example's type  |
| `demo.adl`         | `demo.Order`          | vectors, unions, Maybe, labels |

The first two restate the modules the bundled examples declare, so a
registry seeded with them has a component that answers a sample's
type. `samples/adl/common/ui.adl` restates the annotation module the
examples import, so each sample compiles here on its own.

**The AST is compiled at build time and committed.** `pnpm samples`
runs `samples/generate.sh`, one `adlc ast --combined-output` per
sample, and the `*-ast.json` output lands beside the source. Commit
the JSON with the `.adl` edit; a checkout on a platform without
`adlc` then still builds. The source pane shows the `.adl` text as it
is, so the pane and the form cannot drift further than the last run.

**The source pane is read-only** until the in-tab compiler lands —
an edit that compiles nothing would teach a falsehood (PRD section
4). The picker is the only control.

## The form pane's three states

PRD section 2. `src/form.ts` holds the state and the status line:

| state     | the box holds   | the status line says        |
|-----------|-----------------|-----------------------------|
| `waiting` | one line        | waiting for the compiler…   |
| `failed`  | one line        | the source does not compile |
| `form`    | the walk's form | drawn from the ADL source   |

While the samples compile at build time the waiting state cannot
show, and `failed` means a broken checkout; both stay in the code,
because the rule they keep — never draw a form the current source
does not back — holds either way.

## The loader and the bar

PRD section 5. `src/loader.ts` is the chain the proof page proved:
resolve, fetch, digest, blob, import, with the hash check kept. One
GET `/v1/resolve` asks for every type the sample's AST declares; each
hit's module bytes are fetched under `Answer.base`, hashed with
SHA-256 against the manifest, and refused loudly on a mismatch —
nothing of a refused component runs. A checked component registers
with `@uireg/adl-ui`'s custom hooks, so the form draws its types with
it and everything else with the built-in widgets.

`src/RegistryBar.tsx` writes the base and one line per loaded
component: type, component, version, and the store that answered,
joined from `/v1/index.json`'s `stores` field. Against an index
without the field the store cell is blank, not wrong. A refusal is
its own loud line.

**The import map hands a component the page's one Solid.** A loaded
module imports `solid-js` as a bare specifier; `index.html`'s import
map answers it with `shims/solid-js.js`, a build entry that re-exports
the copy the page's own chunks import. Two copies would break every
signal that crosses the boundary, so `vite.config.ts` keeps the shim
entries' names and export signatures stable.

**The hand pass is scripted.** From the repository root, in the dev
shell:

```sh
sh web/playground/test/handpass.sh
```

It builds the page and the binaries, seeds a fresh registry with the
bundled examples, runs `test/live.test.ts` against it — the chain
over the real wire, a flipped digest refused — then starts the
playground service and reads the page back.

## The commands

```sh
pnpm --filter @uireg/playground test        # vitest, in jsdom
pnpm --filter @uireg/playground typecheck
pnpm --filter @uireg/playground build       # dist/, which phase 2 embeds
pnpm --filter @uireg/playground dev         # vite, for a hand pass
pnpm --filter @uireg/playground samples     # regenerate the AST JSON; needs adlc
```
