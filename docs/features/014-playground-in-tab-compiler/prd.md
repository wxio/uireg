# 014-playground-in-tab-compiler: in-tab ADL compiler and value-pane fix

This feature makes **the playground's source pane live**. Today the
source pane is a read-only `<pre>` over build-time AST JSON, carrying
the line *"read-only until the in-tab compiler lands; the form is
drawn from the AST `adlc` compiled from this text at build time."*
This feature removes that notice, puts a pure TypeScript ADL compiler
inside the browser tab, and wires the source pane, the form pane's
three states and the registry loader directly to it. It also fixes a
defect in the current playground: switching the source dropdown from a
valid form to `demo.Order` leaves **the value** pane stuck and never
updating as the form is edited.

**It closes the gap feature 008 left open without waiting on an
unreleased toolchain.** Feature [008](../008-playground/prd.md) left
the source pane read-only because
[005](../005-embeddable-library/prd.md) blocker 0.1 assumed the in-tab
compiler had to be `adlc.wasm` built from an unreleased `adl-go`
branch — an 18 MB WebAssembly binary with no pinned release. ADL's
declaration grammar is small, and `@uireg/adl-ui` already owns its
AST JSON reader, writer and pretty printer. Compiling ADL to
`sys.adlast` in TypeScript inside `@uireg/adl-ui` removes the external
blocker, adds zero dependencies, keeps `uireg-playground` a pure
static-embed service, and still conforms to `AdlSourceEditor`'s
`CompileFn` boundary so a released `adlc.wasm` can drop in later if
ever wanted.

**Status.** Built: all five phases of [plan.md](plan.md) landed
2026-11-29 — the `demo.Order` value-pane fix (phase 1), the pure
TypeScript ADL lexer and parser (phase 2), the resolver, bundled
stdlib and `adlc` parity tests under `@uireg/adl-ui/compiler`
(phase 3), live playground wiring with editable source, declaration
picker, active `waiting` state and live registry resolution including
`@CustomRenderer` keys (phase 4), and the close (phase 5). Reserved
the same day with this PRD and the plan. No network access and no new
external packages were added. Ready for the browser hand pass of
`uireg-playground`, which is the one open check.

## Decisions at a glance

### where the compiler runs and what it is

- [x] **a pure TypeScript ADL front end in `@uireg/adl-ui`, exported
      as `@uireg/adl-ui/compiler`** (section 2): zero external
      dependencies, ~20 KB bundled, compiles in under a millisecond in
      the browser tab, and tested for structural parity against `adlc`
      1.2.3 on every sample and fixture. Fits `AdlSourceEditor`'s
      `CompileFn` shape so another backend remains a one-line swap
- [ ] wait for `adl-go` to release `port-adlc-to-golang` and build
      `adlc.wasm`: remains blocked on an unreleased upstream branch
      ([005](../005-embeddable-library/prd.md) blocker 0.1), ships
      ~18 MB raw of WebAssembly to a small page, and leaves the
      playground read-only indefinitely
- [ ] a server-side compile route on `uireg-playground` shelling out
      to `adlc`: breaks [008](../008-playground/prd.md) section 3 (no
      compute route), requires shipping Haskell `adlc` and `libgmp` in
      the `FROM scratch` container image, fails on `aarch64-linux`
      where no `adlc` bindist exists, and compiles on the server
      instead of in the tab

### where the compiler lives in `web/`

- [x] **a subpath export of `web/adl-ui`, `@uireg/adl-ui/compiler`**
      (section 2): `@uireg/adl-ui` already holds `astJson.ts`,
      `prettyPrint.ts`, `ast.ts` and `AdlSourceEditor.tsx`, and
      already depends on `@uireg/adl-runtime`. Adding a subpath needs
      no new workspace package and no lockfile change, keeps callers
      that do not compile from bundling the parser, and makes the
      compiler usable by the playground, the IDE and any host page
- [ ] a new workspace package `web/adl-compiler`: adds workspace
      boilerplate and lockfile churn with no second consumer outside
      `@uireg/adl-ui`'s own stack
- [ ] inside `web/playground/src/`: traps the compiler in one page,
      leaving `web/adl-ui`'s `AdlSourceEditor` without a local
      `CompileFn`

### the source editor widget

- [x] **a monospace `<textarea>` in the source pane, matching
      `AdlSourceEditor`** (section 3): zero new npm dependencies,
      tiny bundle, predictable focus and testing in jsdom, and
      consistent with `web/adl-ui/src/solid/AdlSourceEditor.tsx`
- [ ] CodeMirror 6 in `web/playground`: pulls editor dependencies into
      a single-file playground for one ADL box; can be swapped in
      later without changing the compiler or state machine

### how the `demo.Order` value-pane bug is fixed

- [x] **tag each emitted value with the form (`veditor`) that produced
      it, and guard `toJson` in `ValuePane`** (section 1): eliminates
      the SolidJS render-effect tearing that passes the previous
      form's value to the new form's `toJson`, deletes the racy
      reset `createEffect`, and ensures a bad value can never crash a
      render effect and silence future edits
- [ ] wrap `toJson` in `try / catch` alone while keeping the reset
      `createEffect`: hides the crash for one frame but still runs
      the wrong serializer on stale values during form swaps and
      leaves the timing race in place
- [ ] change `adl-runtime`'s `toJson` to tolerate `undefined`: masks
      real type mismatches in the runtime instead of fixing the
      tearing in the playground

### what happens to the build-time sample ASTs

- [x] **the playground compiles raw `.adl` samples at run time;
      committed `*-ast.json` files become golden parity fixtures**
      (section 4): the page imports `.adl?raw` alone so source and
      form can never drift, while the committed `adlc` outputs stay as
      offline golden test cases proving the in-tab compiler matches
      `adlc` even on platforms without `adlc`
- [ ] keep loading build-time JSON for the opening paint and compile
      only after the first keystroke: two code paths for the same
      text, and a bug in the compiler could hide behind a prebuilt
      sample
- [ ] delete the committed `*-ast.json` files: loses offline parity
      checks on `aarch64-linux` and machines without `adlc`

## 1. The `demo.Order` value-pane defect

Selecting `demo.Order` from the source dropdown in a deployed
playground fails to update **the value** pane — both on selection and
on subsequent edits to `demo.Order`'s fields.

**Root cause.** In `web/playground/src/App.tsx`, `state` (the memo
holding `FormState`, including `veditor` and `toJson`) and `value`
(the signal holding `Validated<unknown> | null`) update out of lockstep
when the form swaps:

1. Against a seeded registry, the first sample (`ui_cust_comp.Geoloc`)
   loads `example/geoloc`, whose `initialState` (`{ lat: '0', long: '0' }`)
   is **valid**. (`example/datepicker` also opens valid; manual input
   into `Geoloc` or `Date` produces the same state without a registry.)
2. Switching the dropdown to `demo.Order` synchronously updates
   `state()` to `demo.Order`'s `FormState`.
3. `App.tsx` relies on
   `createEffect(on(state, () => setValue(null), { defer: true }))` to
   clear `value`. In SolidJS, DOM render effects run **before** user
   `createEffect`s.
4. `ValuePane` evaluates `shown()` during the render pass with the
   **new** `demo.Order` `toJson` and the **old** valid `Geoloc` value
   `{ lat: 0, long: 0 }`.
5. `demo.Order` holds `Vector<Line>`, `Dispatch` (union) and
   `Maybe<String>` (union). Calling `vectorJsonBinding.toJson(undefined)`
   invokes `v.map(...)` and throws a `TypeError` synchronously inside
   the render pass. (Switching between `Geoloc` and `Date` masked the
   defect because both hold only primitive fields, whose
   `identityJsonBinding.toJson(undefined)` does not throw. The existing
   jsdom test masked it because without a loaded `geoloc` component,
   `Geoloc` opened invalid and skipped `toJson`.)
6. The uncaught exception aborts Solid's update flush before
   `FormBody`'s newly created `createEffect` executes its first run.
   Because a Solid `createEffect` subscribes to its signals on
   execution, `FormBody`'s `onChange` effect never subscribes to
   `FormBody`'s `state` signal — leaving **the value** pane frozen for
   every later edit on `demo.Order`.

**The fix.** Two changes work together:

- **Form-bound value state.** Store the last emitted value paired with
  the `veditor` instance that emitted it:
  `{ veditor: OVEditor<unknown, SolidElement>; value: Validated<unknown> } | null`.
  `FormPane` passes the active `s().veditor` alongside `onChange`, and
  `App` derives the current value synchronously: if
  `state().kind !== 'form'` or `entry.veditor !== state().veditor`,
  the current value is `null`. Delete the racy
  `createEffect(on(state, () => setValue(null), { defer: true }))`.
  A form swap — whether from the sample picker, the declaration picker,
  a live recompile, or a registry component arriving — can never hand
  one form's value to another form's `toJson`.
- **Render-effect guard in `ValuePane`.** Wrap `s.toJson(props.value.value)`
  in `try / catch`, returning `{ state: 'invalid', text: ... }` on
  error so a custom component emitting a malformed value cannot throw
  inside a render effect and poison Solid's reactive graph.

## 2. The in-tab ADL compiler (`@uireg/adl-ui/compiler`)

A pure TypeScript front end under `web/adl-ui/src/compiler/`, exported
as `@uireg/adl-ui/compiler`. It takes ADL source text, parses it into
`sys.adlast.Module` values, resolves types, imports and annotations,
and returns the combined `ModuleMap` plus the list of user-declared
module names — matching `AdlSourceEditor`'s `CompileFn` contract
(`(source: string) => Promise<CompileAnswer>`) and offering a direct
synchronous helper `compileAdl(source, opts?)`.

| construct           | supported in the first cut                               |
|---------------------|----------------------------------------------------------|
| modules and imports | one or more `module` blocks; `import a.b.*;`, `a.b.T;`   |
| declarations        | `struct`, `union`, `type`, `newtype`, with type params   |
| fields and defaults | primitives, references, generics, `= <json-literal>`     |
| comments and docs   | `//` comments; `///` docstrings to `sys.annotations.Doc` |
| annotations         | `@Name`, `@Name <json>`, `@SerializedName`, `annotation` |
| bundled modules     | `sys.types`, `sys.annotations`, `common.ui`              |
| diagnostics         | `line:col: <reason>` on syntax, scope or arity faults    |

Five rules govern the compiler:

- **Exact `sys.adlast` parity.** Every emitted `Module`, `Decl`,
  `Field`, `TypeExpr`, `Annotations` and `serializedName` matches the
  shape `adlc ast --combined-output` produces after `modulesFromJson`.
  In particular:
  - `///` docstrings strip one leading space after `///`, join lines
    with `\n` plus a trailing `\n`, and desugar to a
    `sys.annotations.Doc` annotation. Trailing `///` docstrings on a
    field line (as in `adl/uireg.adl`) attach to that field.
  - `@sys.annotations.SerializedName "..."` (or imported
    `@SerializedName "..."`) sets `field.serializedName` and is not
    duplicated in `field.annotations` (or matches `adlc`'s exact AST
    output — verified by the parity test).
  - Bare `@Annotation` without a value carries `null` (ADL `Void`),
    and `@Annotation <json>` carries the parsed JSON literal.
  - External `annotation <Decl> @...;` and `annotation <Decl>::<field> @...;`
    statements attach to the named declaration or field.
  - Every user module carries the implicit `sys.annotations` module
    import as `adlc` does, and `imports` records explicit
    `moduleName` (`import a.b.*;`) and `scopedName` (`import a.b.T;`)
    entries.
- **Bundled standard modules.** The compiler ships `sys.types` and
  `sys.annotations` (derived from `@uireg/adl-runtime`'s generated AST
  maps, so there is one source of truth) plus `common.ui`
  (`CustomRenderer` and `FormLabel`, matching
  `web/playground/samples/adl/common/ui.adl`). A caller may pass extra
  `modules` (as source or `ModuleMap`) for custom libraries, and a user
  source that explicitly declares `common.ui` overrides the bundled
  copy. Only the modules actually referenced by the user's modules
  (transitively, plus `sys.annotations`) appear in the combined AST,
  matching `adlc ast --combined-output`.
- **Full primitive and generic resolution.** All nineteen ADL
  primitives (`Void`, `Bool`, `Int8`..`Int64`, `Word8`..`Word64`,
  `Float`, `Double`, `Json`, `Bytes`, `String`, `Vector`, `StringMap`,
  `Nullable`, `TypeToken`) resolve to `{ kind: 'primitive' }` with
  arity checks (1 for `Vector`, `StringMap`, `Nullable`, `TypeToken`;
  0 for the rest). Type parameters in scope resolve to
  `{ kind: 'typeParam' }`. Bare identifiers resolve in the current
  module, then explicit `import m.Name;`, then wildcard `import m.*;`.
  Qualified names (`a.b.Name`) resolve directly against any bundled or
  user-declared module. Arity is checked on every generic reference.
- **Honest diagnostics, never silent skips.** Syntax errors,
  duplicate module/declaration/field names, unknown imports,
  unresolved type or annotation names, type-parameter arity
  mismatches, and malformed JSON literals in defaults or annotations
  return `{ ok: false, error: "<line>:<col>: <message>" }`. The
  compiler never throws on user text.
- **Zero dependencies, no I/O.** Pure TypeScript over strings; runs
  identically in a browser tab, a Web Worker, or Node/Vitest, with no
  filesystem, no network, and no WebAssembly.

## 3. The playground page

The four panes of [008](../008-playground/prd.md) section 4 stay put,
with the source pane unlocked and the read-only notice removed:

| pane       | holds                                                     |
|------------|-----------------------------------------------------------|
| the source | sample picker, declaration picker, editable ADL textarea  |
| the form   | waiting, failed or live form from the in-tab compiled AST |
| the value  | live ADL JSON, bound to the active form's identity        |
| the bar    | registry base, loaded components for the compiled types   |

Five behaviours define the live loop:

- **The read-only notice is gone.** Remove
  `<p data-part="source-note">read-only until the in-tab compiler lands; ...</p>`
  and replace `<pre data-part="source">` with an editable monospace
  `<textarea data-part="source" spellcheck={false}>`. Update the page
  subtitle so it describes live ADL editing rather than build-time
  samples.
- **Sample picker seeds the editor.** Choosing a sample replaces the
  textarea text with that sample's `.adl` source, selects that
  sample's primary declaration (`ui_cust_comp.Geoloc`, `ui_date.Date`,
  `demo.Order`), and compiles **immediately** with no debounce delay.
- **Declaration picker.** List every non-generic declaration from the
  user-declared modules (`declChoices(modules, requested)` filtered to
  `typeParams.length === 0`). Show `<select data-part="decl-picker">`
  whenever the compiled source has more than one renderable
  declaration (e.g. `demo.Order` exposes `Address`, `Dispatch`,
  `Line`, `Order`). On recompile after an edit, keep the chosen
  declaration if it still exists; otherwise fall back to the first
  renderable declaration. If the compiled source has zero renderable
  declarations, enter the `failed` state with a clear message naming
  why no form can be drawn.
- **The three states of 008 section 2 run live.** On every keystroke in
  the source textarea, transition immediately to `waiting`
  (`waiting for the compiler…`) so no stale form remains on screen,
  reset a short debounce timer (`QUIET_MS`, default 250 ms, overridable
  for tests), and then run the in-tab compiler. On failure, transition
  to `failed` (`the source does not compile`) displaying the compiler's
  `line:col: message` and clearing the value pane. On success,
  transition to `form` (`drawn from the ADL source`).
- **Live registry resolution.** Feed the compiled AST's non-`sys.*`
  declaration names into `loadComponents`, keyed on the registry base
  and the sorted list of type names. Editing fields inside an existing
  struct keeps the same type-name key and does not re-fetch
  `/v1/resolve` or flicker loaded components; adding or renaming a type
  (or introducing a type bound in the registry, such as
  `ui_cust_comp.Geoloc` or a struct annotated with
  `@CustomRenderer "geoloc"`) triggers resolution and loads the bound
  component live.

## 4. Samples and build-time assets

- `web/playground/src/samples.ts` drops its imports of
  `../samples/*-ast.json` and carries only `{ title, source, decl }`,
  imported from `../samples/adl/*.adl?raw`. The runtime bundle no
  longer embeds precompiled AST JSON.
- The committed `web/playground/samples/*-ast.json` files and
  `samples/generate.sh` remain as golden `adlc` fixtures for the
  compiler parity test suite. They are not imported by the playground
  application bundle.
- `go/cmd/uireg-playground` and `go/playgroundcmd/` need **no Go
  changes**: the binary continues to embed `web/playground/dist` built
  by `task playground:site` and serve `/config.json` and static files
  unchanged.

## 5. The checks

Every check runs offline in the dev shell with no network access:

| check                | what it proves                                        |
|----------------------|-------------------------------------------------------|
| compiler unit tests  | parser, resolver, defaults, annotations, errors       |
| golden AST parity    | matches committed `adlc` ASTs for all three samples   |
| live `adlc` parity   | matches `adlc` on PATH when present; skips otherwise  |
| playground value fix | switching valid `Geoloc` to `demo.Order` updates live |
| playground edit loop | typing hits `waiting`, then `failed` or live `form`   |
| live registry reload | editing a type name or annotation loads its component |

The live `adlc` parity test follows `web/adl-ui/test/prettyPrint.test.ts`:
`describe.runIf(ADLC)` compares the in-tab compiler's `ModuleMap`
against `adlc ast --combined-output` over the three samples,
`adl/uireg.adl`, `prettyPrint.test.ts`'s `SOURCE`, and edge-case
modules (enums, generics, newtype defaults, external annotations,
`@SerializedName`, multi-module text). It skips cleanly on platforms
without `adlc` while the golden parity test always runs.

## 6. Security

No new trust boundary opens. The in-tab compiler parses user-typed
text in JavaScript into plain AST data objects — it executes no user
code and adds no server route, filesystem access, or network call.
The existing warning of [008](../008-playground/prd.md) section 3 and
README.md ("This is not a sandbox") stays on the page unchanged: a
component resolved from the registry still runs on the playground's
origin with the page's full authority.

## 7. Not in this feature

- **Replacing `adlc` for Go/TS code generation.** `task generate` and
  `goadlc` keep using `adlc`; this compiler targets the in-tab
  `sys.adlast` AST for `adl-ui` alone.
- **Full static type-checking of ADL default literal values against
  arbitrary user types.** JSON syntax of defaults is validated at
  compile time, and `adl-ui`'s `defaultState` already decodes defaults
  safely through `createJsonBinding` at form construction time; full
  `adlc` type-checking of complex default values can tighten later if
  needed.
- **Syntax highlighting / CodeMirror 6 in the playground.** The plain
  monospace `<textarea>` lands first.
- **Importing arbitrary remote `.adl` files from a registry or URL.**
  Only the text in the editor and the bundled modules (`sys.types`,
  `sys.annotations`, `common.ui`) are compiled.
- **Publishing or binding from the playground.** The playground stays
  read-only against its registry.
