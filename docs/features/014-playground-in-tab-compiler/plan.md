# The playground in-tab compiler: implementation plan

The checklist for [prd.md](prd.md). Tick each bullet in the commit
that lands it. No phase accesses the network or adds an npm package.

## Legend

- `[ ]` not started
- `[~]` in progress — the bullet says what is missing
- `[x]` done and tested

## Before starting

- [x] Read `web/adl-ui/src/model/astJson.ts`,
      `web/adl-ui/src/model/prettyPrint.ts` and
      `web/adl-ui/src/solid/AdlSourceEditor.tsx`. Confirm the
      `sys.adlast` shapes and `CompileFn` contract.
- [x] Read `web/playground/src/App.tsx`, `FormPane.tsx`,
      `ValuePane.tsx` and `test/playground.test.tsx`.

## Phase 1 — fix the `demo.Order` value-pane bug [1]

Land the bug fix first, with its regression tests, before changing the
source pane.

- [x] Bind the value pane's state to the active form's `veditor`
      instance in `web/playground/src/App.tsx`. Derive the displayed
      `Validated<unknown> | null` synchronously from the active
      `FormState` and the tagged entry. Delete the racy
      `createEffect(on(state, () => setValue(null), { defer: true }))`.
- [x] Pass the active `veditor` alongside `onChange` from
      `FormPane.tsx` (or tag it in `App.tsx`) so an event from a
      previous form can never overwrite the new form's value.
- [x] Guard `s.toJson(props.value.value)` in
      `web/playground/src/ValuePane.tsx` with `try / catch`, returning
      `{ state: 'invalid', text: ... }` on error.
- [x] Add regression tests in `web/playground/test/playground.test.tsx`:
      switch from a valid `ui_cust_comp.Geoloc` (both typed inputs and
      a loaded component with valid `initialState`) to `demo.Order`;
      verify `ValuePane` shows `demo.Order`'s errors immediately and
      updates to valid ADL JSON as `reference`, `lines`, `dispatch`
      (`pickup` and `courier`) and `note` are edited; verify switching
      back to `Geoloc` and `Date` also updates cleanly.

**Done when**

- [x] `task web:test` and `task web:typecheck` pass, including the new
      `demo.Order` value-update regression tests.

## Phase 2 — pure TypeScript ADL lexer and parser [2]

Build the syntax front end under `web/adl-ui/src/compiler/` with zero
external dependencies.

- [x] `web/adl-ui/src/compiler/lexer.ts`: tokenize ADL text with
      1-based `line` and `col` tracking. Support `//` comments, `///`
      docstrings, identifiers, scoped names, punctuation
      (`{ } < > ; , = @ :: * . : [ ]`), string escapes, numbers,
      booleans and `null`. Report unterminated strings and unexpected
      characters with `line:col`.
- [x] `web/adl-ui/src/compiler/parser.ts`: recursive-descent parser
      for one or more `module <name> { ... };` blocks, `import a.b.*;`
      and `import a.b.T;`, `struct`, `union`, `type` and `newtype`
      declarations with optional `<T1, T2>` type parameters, fields
      with optional `= <json>` defaults, `///` leading and trailing
      docstrings, `@Name` and `@Name <json>` annotations on modules,
      declarations and fields, and external `annotation ...;`
      statements.
- [x] `web/adl-ui/src/compiler/json.ts` (or in parser): parse ADL JSON
      literals (strings, numbers, booleans, `null`, arrays, objects)
      with exact `line:col` errors on malformed input.
- [x] Unit tests in `web/adl-ui/test/compilerParser.test.ts` covering
      every grammar form and malformed inputs with line/column checks.

**Done when**

- [x] `task web:test` and `task web:typecheck` pass for the lexer and
      parser tests.

## Phase 3 — resolver, bundled stdlib and `adlc` parity [2, 5]

Turn parsed modules into `sys.adlast.Module` maps that match `adlc`.

- [x] `web/adl-ui/src/compiler/stdlib.ts`: build the bundled
      `sys.types`, `sys.annotations` (from `@uireg/adl-runtime`'s
      generated `_AST_MAP` values) and `common.ui` (`CustomRenderer`,
      `FormLabel`) modules.
- [x] `web/adl-ui/src/compiler/resolve.ts`: resolve primitives (all 19
      with arity checks), type parameters in scope, bare and qualified
      type references, imports (explicit and wildcard), annotation
      names, `///` docstrings to `sys.annotations.Doc`, and
      `@SerializedName` to `field.serializedName`. Check duplicate
      module/declaration/field names, unknown imports, unresolved
      names and generic arity mismatches. Emit only transitively
      referenced modules plus `sys.annotations`, matching `adlc`.
- [x] `web/adl-ui/src/compiler/index.ts`: export `compileAdl`
      (synchronous), `makeCompileFn` (`CompileFn`-compatible async
      wrapper returning `CompileAnswer` for `AdlSourceEditor`), and
      bundled module options. Expose `./compiler` in
      `web/adl-ui/package.json`.
- [x] Golden parity tests in `web/adl-ui/test/compilerParity.test.ts`:
      compile `web/playground/samples/adl/{ui_cust_comp,ui_date,demo}.adl`
      and compare the resulting `ModuleMap` structurally against the
      committed `*-ast.json` fixtures.
- [x] Live `adlc` parity tests (`describe.runIf(ADLC)`): compare
      `compileAdl` against `adlc ast --combined-output` over the three
      samples, `adl/uireg.adl`, `prettyPrint.test.ts`'s `SOURCE`, and
      edge cases (enums, generics, newtype defaults, `@SerializedName`,
      external annotations, multi-module source). Include a
      compile-print-compile round-trip check with `printModule`.

**Done when**

- [x] `task web:test` and `task web:typecheck` pass; golden parity is
      green offline; live `adlc` parity is green where `adlc` is on
      `PATH` and reports an explicit skip where absent.

## Phase 4 — wire the playground to the in-tab compiler [3, 4]

Unlock the playground source pane and retire build-time AST imports.

- [x] Update `web/playground/src/samples.ts` to import raw `.adl`
      sources alone (`{ title, source, decl }`) and drop the
      `*-ast.json` imports from the runtime bundle.
- [x] Update `web/playground/src/form.ts` to build `FormState` and
      extract non-`sys.*` type names directly from compiled
      `ModuleMap` values (no prebuilt `sample.ast`).
- [x] Update `web/playground/src/App.tsx` and `playground.module.css`:
      - replace `<pre data-part="source">` with an editable monospace
        `<textarea data-part="source" spellcheck={false}>`;
      - remove `<p data-part="source-note">` (the read-only message)
        and update the header subtitle;
      - add the declaration picker (`<select data-part="decl-picker">`,
        shown when >1 renderable declaration exists), preserving the
        selected declaration across edits when still present;
      - drive the three `FormState` values live: `waiting` during the
        edit debounce (`QUIET_MS`, default 250 ms), `failed` with
        `line:col: message` on compile errors or zero renderable
        declarations, `form` on success;
      - compile immediately (no debounce) on initial mount and on
        sample picker changes;
      - key `loadComponents` on `(registry, sortedTypeNames.join(','))`
        so edits that do not change type names do not re-fetch
        `/v1/resolve`, while adding or annotating a bound type loads
        its component live.
- [x] Update and expand `web/playground/test/playground.test.tsx`:
      - confirm the read-only notice text is absent;
      - test live editing: keystroke enters `waiting`, valid edit
        draws the new fields and updates `ValuePane`, syntax error
        enters `failed` and clears `ValuePane`, fixing the syntax
        restores `form`;
      - test the declaration picker on `demo.adl` (switching between
        `demo.Order`, `demo.Address`, `demo.Dispatch`, `demo.Line`)
        and on a renamed user struct;
      - test live registry resolution when user-edited ADL introduces
        a bound type or `@CustomRenderer` annotation.

**Done when**

- [x] `task web:test`, `task web:typecheck`, `task web:build`,
      `task playground:site` and `task build` all pass.
- [x] `git grep "read-only until the in-tab compiler lands" web/`
      returns nothing.

## Phase 5 — the close

- [ ] Update `web/playground/README.md`: document live editing, the
      declaration picker, the active `waiting` state, and the golden
      fixture role of `samples/*-ast.json`.
- [ ] Update `web/adl-ui/README.md`: add `src/compiler/` and the
      `@uireg/adl-ui/compiler` export to the parts table.
- [ ] Update `docs/overview.md` and
      `docs/features/008-playground/prd.md` status note: record that
      feature 014 lifted the read-only source restriction with the
      in-tab TypeScript compiler.
- [ ] Update `docs/features/014-playground-in-tab-compiler/prd.md`
      status paragraph and `docs/features/README.md` status summary.
- [ ] Run `md-table-fmt -n` over changed Markdown files and confirm
      the public-repo grep of the root `AGENTS.md` returns nothing.

**Done when**

- [ ] `task test`, `task web:typecheck`, `task web:test`,
      `task playground:site` and `task build` all pass.

## The hand pass — in a real browser

- [ ] Start `task serve` (seeded with `geoloc` and `datepicker`) and
      `./bin/uireg-playground`.
- [ ] Confirm the read-only message is gone and the source pane is
      editable.
- [ ] Switch the sample dropdown from `ui_cust_comp.Geoloc` to
      `demo.Order`; confirm **the value** pane updates immediately and
      shows live ADL JSON as `reference`, `lines`, `dispatch` and
      `note` are edited.
- [ ] Edit `demo.Order` in the source textarea (add a field, break
      syntax to see `waiting` then `failed`, fix syntax to see the new
      field appear, switch declarations with the declaration picker).
- [ ] Add a `ui_cust_comp.Geoloc` field (or `@CustomRenderer "geoloc"`)
      to an edited struct and confirm the registry bar loads the
      bundled geoloc component live.

## Not in any phase

- Replacing `adlc` in `task generate` or `goadlc`.
- CodeMirror 6 syntax highlighting in `web/playground`.
- Full static type-checking of complex ADL default values.
- Remote `.adl` imports from a registry or URL.
- Publish or bind controls in the playground.
