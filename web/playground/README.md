# @uireg/playground

**The playground page.** Three panes and a bar: editable ADL source,
seeded by a sample picker and compiled in the browser tab by
`@uireg/adl-ui/compiler`; the form `@uireg/adl-ui` draws from the
compiled AST; the value that form holds, as ADL JSON, live; and the
registry bar, which names the base the page asks and each component
it loaded. `docs/features/008-playground/prd.md` is the original
argument (phase 2 wraps this build in `uireg-playground`), and
`docs/features/014-playground-in-tab-compiler/prd.md` lifted the
read-only restriction with the in-tab compiler.

## The samples and live editing

A sample is a raw `.adl` module under `samples/adl/`, imported into
the page and compiled in the tab by `@uireg/adl-ui/compiler`:

| sample             | the type              | why it is here                 |
|--------------------|-----------------------|--------------------------------|
| `ui_cust_comp.adl` | `ui_cust_comp.Geoloc` | the geoloc example's type      |
| `ui_date.adl`      | `ui_date.Date`        | the datepicker example's type  |
| `demo.adl`         | `demo.Order`          | vectors, unions, Maybe, labels |

The first two restate the modules the bundled examples declare, so a
registry seeded with them has a component that answers a sample's
type. `samples/adl/common/ui.adl` restates the annotation module the
examples import; `@uireg/adl-ui/compiler` also bundles `common.ui`,
`sys.types` and `sys.annotations`, so user edits can import them
without extra files.

**The source pane is editable, with a declaration picker.** Choosing
a sample seeds the `<textarea>` and compiles immediately with no
debounce. Typing in the textarea compiles in the tab after a short
debounce (`QUIET_MS`, 250 ms). When the compiled source declares more
than one non-generic type (for example `demo.adl`'s `Address`,
`Dispatch`, `Line` and `Order`), a declaration picker appears above
the textarea; it keeps the selected declaration across edits while it
still exists, and falls back to the first renderable declaration
otherwise.

**The committed `samples/*-ast.json` files are golden fixtures.** The
playground bundle does not import them. `pnpm samples` runs
`samples/generate.sh`, one `adlc ast --combined-output` per sample,
to regenerate the JSON beside the `.adl` source when a sample
changes. `@uireg/adl-ui`'s compiler parity suite compares
`compileAdl` against these committed `adlc` fixtures offline,
including on platforms without `adlc`.

## The form pane's three states

PRD section 2. `src/form.ts` holds the state and the status line:

| state     | the box holds   | the status line says        |
|-----------|-----------------|-----------------------------|
| `waiting` | one line        | waiting for the compiler…   |
| `failed`  | one line        | the source does not compile |
| `form`    | the walk's form | drawn from the ADL source   |

All three states run live, keeping the rule never to draw a form the
current source does not back. Every keystroke transitions the form
pane into `waiting` immediately, clears the value pane, and resets
the debounce timer. A lexical, syntax or semantic error — or a source
with zero renderable declarations — enters `failed` with the
compiler's `line:col: message` diagnostic. A valid compile enters
`form`, and the value pane binds each emitted value to the active
form's `veditor` instance so a form swap never hands an older form's
value to the new serializer.

## The loader and the bar

PRD section 5. `src/loader.ts` is the chain the proof page proved:
resolve, fetch, digest, blob, import, with the hash check kept. One
GET `/v1/resolve` asks for every non-`sys.*` type the compiled AST
declares plus every `@common.ui.CustomRenderer "<key>"` annotation
value on user declarations or fields. Each hit's module bytes are
fetched under `Answer.base`, hashed with SHA-256 against the
manifest, and refused loudly on a mismatch — nothing of a refused
component runs. A checked component registers with `@uireg/adl-ui`'s
custom hooks (`renders` by type, `keys` by `@CustomRenderer` on the
field or referenced declaration), so the form draws matching entries
with it and everything else with the built-in widgets.

The loader is keyed on the registry base, the sorted type names, and
the sorted `@CustomRenderer` keys. Editing fields inside an existing
struct keeps the same key and does not re-fetch `/v1/resolve` or
flicker loaded components; adding or renaming a bound type or adding
a `@CustomRenderer` annotation triggers live resolution.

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
pnpm --filter @uireg/playground samples     # regenerate golden AST fixtures; needs adlc
```
