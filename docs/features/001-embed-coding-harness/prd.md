# 001-embed-coding-harness: an editor and a build inside the app

This feature specifies the foundation of the in-app component builder:
**a code editor embedded in a page `uireg` serves, and a build step
that turns what it holds into the one-file ES module the registry
publishes.** It chooses the editor layer, where the compile runs, and
what the authoring form is. It builds no builder UI — panes, drafts,
publish buttons are [002-component-builder](../002-component-builder/prd.md) —
and no agent surface, which is [003-agent-harness](../003-agent-harness/prd.md).

[`../../overview.md`](../../overview.md) section 3 is the argument;
[`../../kb/in-app-code-harness.md`](../../kb/in-app-code-harness.md)
is the research behind every decision below, and
[`../../kb/micro-frontend.md`](../../kb/micro-frontend.md) holds the
constraints the output must still meet: one file, externals bare, one
runtime copy on the page.

**Status.** Written 2026-11-26, as a stub: the concerns are named and
the defaults ticked where the research supports one; the open
decisions say what would move them. Built 2026-11-28, as phase 2 of
[010-ide-mcp](../010-ide-mcp/plan.md): the editor is
`web/ide/src/Editor.tsx`, the transform is `web/ide/src/transform.ts`,
and the build route is `go/idecmd/build.go`. The Solid-transform open
of section 3.2 settled on its first rung (the evidence is there), and
questions 1 and 2 are answered under section 1. Tests in the loop
settled 2026-11-28, in 010's phase 5: no test runner in the edit loop;
the checks route and the preview carry the contract, and the tick
under "tests in the loop" holds the reasons.

## Decisions at a glance

### the editor layer

- [x] **CodeMirror 6** — small, framework-agnostic, Solid-friendly,
      and the registry's pages have no build-step framework to serve
      Monaco from (section 2)
- [ ] Monaco — richer TypeScript language service out of the box, at
      several times the bytes and an AMD/worker loading story
- [ ] a `<textarea>` with highlighting — too little for an agent's
      error loop

### where the compile runs

- [x] **in the binary: esbuild embedded as a Go library, behind a
      `POST /v1/build` route** — keeps the one-binary story, keeps
      compiler bytes off the page, and esbuild is already Go
      (section 3). The Solid JSX transform is a Babel plugin, not an
      esbuild one; section 3.2 held the gap, and its first candidate
      answered it: the hybrid — the Solid transform client-side, the
      bundle in the binary — at a cost section 3.2 now records
      (settled in the 010 run; review).
- [ ] in the browser — Babel plus `babel-preset-solid` as shipped
      bytes; no server change, every builder user pays the download
- [ ] no compile — author in `@solidjs/html` templates, which parse at
      run time; cheapest, but a second dialect beside the scaffold's
      JSX
- [ ] a separate build service — a second process breaks the
      one-binary story for no isolation the route does not give

### the authoring form

- [x] **the scaffold's own form: TypeScript JSX against the host
      contract**, so a component moves between the builder and a
      checkout without translation (section 4)
- [ ] `@solidjs/html` templates only
- [ ] both, with the form named in the manifest

### what the editor edits

- [x] **the scaffold's editable files, as a virtual file set**:
      `src/index.tsx`, `src/component.module.css`, the `.adl`, and
      `uireg.json` (section 5)
- [ ] one source file only
- [ ] the whole sixteen-file directory

### tests in the loop

- [x] **no test runner in the edit loop; the contract checks stand in
      for it** (settled in the 010 run; review). The agent surface's
      checks route ([003](../003-agent-harness/prd.md) section 2, built
      as 010 phase 5) runs the static side of the contract on each
      read: the manifest's shape, the declared api against the page's
      major, the last build's cleanliness, a text check that the built
      module names `veditor` and a default export, and a pack
      rehearsal — the same refusals the publish door would give,
      readable before it. The page's preview executes the real
      contract (digest, default export, `veditor`, api) on every
      build. What does not run is the scaffold's
      `test/component.test.tsx`: Vitest needs Node, and the binary
      embeds no JS runtime — the same fact that put the Solid
      transform in the page (section 3.2). The scaffold's own `task
      test` remains where tests run, on a fetched or generated
      directory. The cost of "no tests" named in overview section 4
      stands, narrowed by the checks route; a test runner in the loop
      returns the day the binary carries a JS runtime, and not before.
- [ ] a test runner in the page — Vitest does not run as page bytes,
      and a browser test harness would be a second dialect beside the
      scaffold's
- [ ] the build route running Vitest — a Node toolchain behind a Go
      route breaks the one-binary story for one check
- [ ] no tests and no checks — the publish door then refuses what a
      cheaper read could have named earlier

## 1. What this feature must answer

1. Can the embedded build produce **byte-stable output** that meets
   the published-unit rules (one file, the Solid names bare, assets
   inlined)?

   **Answered 2026-11-28: yes.** The transform is deterministic (the
   same text answers the same JavaScript; a vitest case asserts it),
   and esbuild in Go answers the same bytes and the same SHA-256 for
   repeated builds of the same set. `go/idecmd/build_test.go` builds
   the tiny fixture and both transformed bundled examples twice each
   and compares (`TestBuildIsByteStable`,
   `TestBuildsTheTransformedExamples`). The output meets the rules:
   one ES module, `solid-js` / `solid-js/web` / `solid-js/store`
   bare, the stylesheet apart, assets as data URLs by loader.

2. What does the edit-to-built loop cost, in milliseconds, for the
   bundled geoloc component?

   **Answered 2026-11-28, on geoloc.** The Solid transform
   (`@babel/standalone` 7.29.16 + `babel-preset-solid` 1.9.19, under
   Node 24): 143 ms cold — the first run, with Babel's own warm-up —
   then a median of 34.7 ms over 21 warm runs (24.0–54.5). The build
   route (esbuild 0.28.2 in Go, in-process over the mux): a median of
   6.8 ms over 21 runs (5.8–9.9);
   `TestBuildLoopCostMilliseconds` re-measures it on every `task
   test` and fails past 500 ms. The warm loop is therefore ~40–50 ms
   plus the page's 500 ms debounce — a keystroke loop, with room.
3. What does the editor need to show a compile error usefully — and
   is the same error shape enough for an agent (003 consumes it)?
4. Where does the Solid JSX transform run, and what does that choice
   cost in bytes, latency and toolchain surface?

## 2. The editor layer

CodeMirror 6, as modules the binary serves beside its other pages. The
minimum: syntax highlighting for TS/TSX, CSS and ADL (a small legacy
mode), diagnostics squiggles fed from the build's error list, and an
API the builder (002) and the agent harness (003) can drive — get and
set a file's text, get diagnostics. A TypeScript language service is
explicitly out of this feature's minimum; the build's errors are the
first diagnostics source.

## 3. The compile

### 3.1 The route

`POST /v1/build` takes the virtual file set, answers either the built
members (`component.js`, `component.css`) with their hashes, or a
structured error list (file, line, column, message). Same-origin with
the builder page; the CORS stance follows the publish routes, and the
security section of the host PRD gains an item either way.

### 3.2 The Solid gap

esbuild compiles TS and JSX, but Solid's JSX needs
`babel-preset-solid`'s transform, and **the kb found no esbuild, SWC
or Go port of it** — the official Solid playground runs
`@babel/standalone` plus the preset in a web worker, and that is the
proven shape. Candidates, in the order to try: the hybrid — the Solid
transform client-side in a worker (the playground's shape), then
esbuild in Go for the bundle and the byte-stable output; the transform
in a JS runtime the binary embeds (QuickJS/goja — prove Babel's size
and speed there before trusting it); or the whole compile in the
browser, Babel plus esbuild-wasm. The kb's section 2 is the evidence.
If the hybrid's split costs too much, the tick on "where the compile
runs" moves to in-browser.

**Settled 2026-11-28, in the 010 run, on the first rung — the
hybrid.** The second and third candidates were not needed.
`web/ide/src/transform.ts` runs `@babel/standalone` (7.29.16) plus
`babel-preset-solid` (1.9.19); `go/idecmd/build.go` bundles the
transformed set with esbuild (0.28.2). The evidence: both bundled
examples compile through the transform and build byte-stably through
the route (`go/idecmd/build_test.go`, over fixtures the transform
itself wrote — `web/ide/scripts/make-go-fixture.mjs`, with a drift
gate in `web/ide/test/fixture.test.ts`), and the built datepicker
imports under Node with a DOM and answers the contract whole: `api`,
`renders`, `keys`, `veditor`. The cost is under question 2: ~35 ms a
warm transform, ~7 ms a bundle. Two cuts from the playground's shape,
to review: the transform runs on the page's thread behind a dynamic
import (Babel is ~850 kB gzipped, loaded lazily; a worker is a later
cut if a big file stalls typing), and a `.tsx` that reaches the route
untransformed is refused by name, so esbuild's own JSX can never
silently stand in for Solid's.

## 4. The authoring form

The builder authors what the scaffold authors, so `uireg fetch` of a
published version gives a directory a person can keep editing on a
machine, and a directory can be pasted into the builder. The host
contract rules stay load-bearing: `solid-js` names stay bare, values
arrive on `host`, the `.adl` declares what `renders` claims.

## 5. The virtual file set

The unit the editor, the build route and (later) the draft store
share: a named map of path to text. It is the scaffold's sixteen files
with the generated-and-fixed ones held back; the builder shows the
editable four and supplies the rest at build time, so a person cannot
undo the three load-bearing files (`package.json`'s peer rule,
`vite.config.ts`'s externals, `AGENTS.md`) from inside the app.

## 6. Not in this feature

The builder page and its panes (002). Drafts and publish-from-builder
(002). The agent tool surface (003). Any sandboxing — the host PRD's
section 13 stance is unchanged, and this feature widens 13.9's note to
cover the build route.
