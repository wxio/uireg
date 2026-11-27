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

**Status.** Not started. Written 2026-11-26, as a stub: the concerns
are named and the defaults ticked where the research supports one;
the open decisions say what would move them. No code exists.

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
      (section 3). **Open**: the Solid JSX transform is a Babel
      plugin, not an esbuild one; section 3.2 holds the gap and the
      candidate answers. This tick moves if the gap costs too much.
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

- [ ] **open** — a test runner in the page, the build route running
      Vitest, or no tests in the builder. The kb's section on test
      harnesses informs it; the cost of "no tests" is named in
      overview section 4. Decide before 002 ships a publish button.

## 1. What this feature must answer

1. Can the embedded build produce **byte-stable output** that meets
   the published-unit rules (one file, the Solid names bare, assets
   inlined)?
2. What does the edit-to-built loop cost, in milliseconds, for the
   bundled geoloc component?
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
