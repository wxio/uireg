# 008-playground: the adl-ui editor and playground

This feature specifies **the playground**: a service of its own that
serves one page — an ADL source editor, the form `adl-ui` draws from
it, the value pane, and the registry bar. A person writes a type,
sees the form, and watches a registry's component answer it.

**It inherits the retired testing ground's brief.** The registry
served a testing ground at `/adl-ui/`; it retired when this project
left its host. Its two rules carry over whole, as the two decisions
below, with the tables that specify them (sections 1 and 2).

**The editor compiles at build time first.** The sample types are
compiled by `adlc` into an AST the page loads; the in-tab compiler
lands the day the adl-go port of `adlc` is released and can be pinned
([005](../005-embeddable-library/prd.md)'s blocker 0.1 holds the
reason). A component the page loads runs on the service's origin and
may call the registry it points at — the page says so.

**Status.** Built: all four phases of [plan.md](plan.md) landed
2026-11-27 — the page (phase 1), the service (phase 2), the loader
and the bar (phase 3), and the close. Reserved the same day, as a
stub, in the breakup of the proof-of-concept host; the two form rules
and their tables moved in from the host repository's feature docs,
and the PRD and the plan were written later that day. Phase 1:
`web/playground` draws the three panes from three committed sample
ASTs, tested and typechecked. Phase 2: `go/cmd/uireg-playground`
serves the built page by `go:embed`, `--addr` and `--registry` as
section 3 asks, the base at `/config.json` with `?registry=` over it,
and the warning on the page's face. Phase 3: the loader (resolve,
fetch, digest, blob, import — the hash check kept), the registry bar
with the store column, and an import map whose shim entries hand a
loaded component the page's one copy of Solid;
`web/playground/test/handpass.sh` scripts the hand pass against a
seeded registry. The service runs against
[007](../007-registry-service/prd.md) or any `/v1/` registry, named
by flag. Feature 008 shipped with the source pane read-only over
build-time sample ASTs while an `adlc.wasm` build stayed blocked
([005](../005-embeddable-library/prd.md) blocker 0.1). Feature
[014](../014-playground-in-tab-compiler/prd.md) lifted that
restriction on 2026-11-29 with a pure TypeScript in-tab ADL compiler
(`@uireg/adl-ui/compiler`), unlocking live editing, the declaration
picker, the active `waiting` state, and live registry resolution over
compiled types and `@CustomRenderer` keys.

## Decisions at a glance

### what the form draws

- [x] **the types the page holds, and nothing else** (section 1): the
      page ships no component of its own, so every widget in the form
      comes from the ADL on screen. A type a registry binds is drawn
      by that registry's component, and the bar names it — the
      component **and the store that answered**
- [ ] a component written by hand in the page: the retired testing
      ground held one, registered at start-up for one sample type; it
      drew the type from a fixed field list, so an edit to the type
      changed nothing on screen, and the page taught a falsehood
- [ ] keep such a component and label it in the status line: a label
      on a defect, and the reader still cannot edit the type
- [ ] keep it behind a tick in the registry bar: one more control, to
      turn off a thing nobody asked for

### what the service is

- [x] **its own binary, `go/cmd/uireg-playground`, serving one page**
      (section 3): the registry it speaks to is named by
      `--registry`, and the page may name another by `?registry=`
- [ ] a page of the registry service: the breakup's point is one
      service, one job, and a registry should not carry a playground
- [ ] a static directory with no server: possible — the page's reads
      all answer CORS — but then nothing pins the default registry,
      the deploy, or the build route a later in-tab compiler needs

### where the AST comes from

- [x] **compiled at build time by `adlc`**, from sample modules this
      repository holds; the page imports the AST as data, and the
      generated output is committed, so a checkout without `adlc`
      still builds (section 4)
- [ ] in the tab: blocked until the adl-go port of `adlc` is released
      and pinned — [005](../005-embeddable-library/prd.md) blocker
      0.1 holds the reason
- [ ] written by hand: an AST that drifts from the source on screen,
      the retired ground's defect in a new place

### what the source pane does today

- [x] **shows the sample's source, read-only, and a picker chooses
      the sample** (section 4): an edit that compiles nothing is a
      lie, so the pane unlocks the day the in-tab compiler lands
- [ ] an editable pane over a build-time AST: the form would not
      follow the edit, and the page would teach the falsehood section
      1 exists to kill
- [ ] block the feature on the compiler: the form walk, the loader
      and the registry bar need none of it

### where the page lives

- [x] **`web/playground`, a third package of the web workspace**,
      built to static files the binary embeds (section 3). It is the
      admin page's serving pattern with a build step the admin page
      does not need: the page imports `adl-ui`, which is TypeScript
      and Solid
- [ ] a no-build page as the admin page is: it cannot import `adl-ui`
- [ ] its own repository: nothing else needs it

### while the compiler runs, the form says so

- [x] **the form pane has three states** (section 2): waiting, does
      not compile, and the form. A form that the current source does
      not back is never on screen
- [ ] leave the last good form up while the compiler runs: the reason
      an edit looks as if it did nothing for the debounce
- [ ] show the stale form dimmed: still a form of the previous
      source, now with a hint that the reader must decode
- [ ] compile on every keystroke and drop the debounce: megabytes of
      WebAssembly per character

## 1. What the page ships, and what the registry binds

The rule is not "no component draws a type". It is **the page ships
none**:

| drawn by                       | where it comes from       | follows the source   |
|--------------------------------|---------------------------|----------------------|
| the generic walk               | the compiled AST          | yes                  |
| a component the registry binds | a version in the registry | no, and it says so   |
| a component the page holds     | the page's own bundle     | no; the rule forbids |

A registry's component is the whole point of `uireg`, and the
registry bar names each one it loaded, with its type and the store
that answered. A reader who sees a map instead of two number boxes
has a line that says why. A reader who saw a hand-drawn form had
nothing.

## 2. The form pane has three states

A compile takes a debounce and then a run of the WebAssembly front
end. The pane has a state, and the status line beside its heading
says which one:

| state            | the box holds             | the status line says        |
|------------------|---------------------------|-----------------------------|
| waiting          | one line, no form         | waiting for the compiler…   |
| does not compile | one line, no form         | the source does not compile |
| the form         | the editor the walk built | drawn from the ADL source   |

The value pane follows the form: with no form on screen there is no
value, so it is empty in the first two states. While the editor
compiles at build time (the paragraph above the status), the waiting
state does not show: the AST is built by `adlc` and imported, so the
form is ready at the first paint. The state stays in the code,
because the rule it keeps — never draw a form the current types do
not back — holds either way.

## 3. The service

`go/cmd/uireg-playground` serves the page and its assets, embedded
with `go:embed` from `web/playground`'s build, and nothing else: no
`/v1/`, no store, no write route. Two flags matter:

| flag         | what it does                                     |
|--------------|--------------------------------------------------|
| `--addr`     | where to listen; default loopback                |
| `--registry` | the `/v1/` base the page asks; default `serve`'s |

The page may point elsewhere with `?registry=<url>`, and the bar
shows the base it is asking. The registry's read routes and resolve
answer CORS, so a remote registry works from this origin.

**The service mutates nothing, and still carries the warning.** A
component the registry binds runs on this origin with the page's full
authority — README.md's "This is not a sandbox" — and the page says
so on its face. There is no loopback refusal: the service has no
mutating route to protect, and the risk rides with whoever opens the
page.

## 4. The page

Four panes, controls that stay put:

| pane       | holds                                               |
|------------|-----------------------------------------------------|
| the source | the sample's ADL, read-only; a picker above it      |
| the form   | what `adl-ui`'s walk builds from the compiled AST   |
| the value  | the form's value, as ADL JSON, live                 |
| the bar    | the registry base, and each loaded component's line |

The samples are modules this repository holds, compiled by `adlc` at
build time into the AST the page imports; the output is committed, as
`task generate`'s is, so a checkout on a platform without `adlc`
still builds. The first samples name the types the bundled examples
render, so a registry seeded with them shows a component answering a
type on the first paint.

## 5. The loader and the bar

The page loads a bound component the way every page does: resolve,
fetch, digest, blob, import — the proof page's chain, with the hash
check kept. The bar writes one line per loaded component: the type,
the component and version, **and the store that answered**, read by
joining the resolve to the index's store field
([005](../005-embeddable-library/prd.md) phase 4). Against a registry
that predates the field, the store cell is blank, not wrong.

## 6. Not in this feature

The in-tab compiler, blocked as the status says. Publish and bind —
the page is read-only against its registry, and the admin page and
the CLI are where a binding moves. The feedback recorder: the
recorder module is served on the registry's origin and answers no
CORS, so this origin cannot import it; serving the playground from
the registry's own origin is the workaround, and a cross-origin
recorder is a hole this feature names and does not fill.
