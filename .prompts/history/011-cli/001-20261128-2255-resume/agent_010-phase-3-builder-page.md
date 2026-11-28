# Agent — 010 phase 3: builder page

- **When:** 2026-11-28 21:53:08 AEDT
- **Branch:** `011-cli`  ·  **HEAD:** `1470dfe`
- **Model:** `claude-fable-5`
- **Agent:** `aadd64bec18c18b82`  ·  **Type:** `general-purpose`  ·  **Status:** `completed`
- **Parent:** `001-20261128-2255-resume.md`
- **Wall clock:** 23m 13s
- **Tokens:** 96,707 output  ·  ~223,064 peak context
- **Session:** `ef07464d-1d59-476c-b1a2-a51ce9ee1351`

## Phases

| # | Phase | Duration | Assistant steps | Tool calls | Output tokens |
|---|-------|---------:|----------------:|-----------:|--------------:|
| 1 | Executing | 12s | 2 | 5 | 636 |
| 2 | Researching | 15s | 3 | 7 | 682 |
| 3 | Executing | 7s | 1 | 2 | 527 |
| 4 | Researching | 36s | 2 | 3 | 1,864 |
| 5 | Executing | 7s | 1 | 5 | 1,105 |
| 6 | Researching | 50s | 3 | 9 | 980 |
| 7 | Executing | 26s | 3 | 7 | 3,781 |
| 8 | Researching | 2m 9s | 2 | 7 | 8,465 |
| 9 | Executing | 1m 57s | 3 | 3 | 1,214 |
| 10 | Researching | 7s | 1 | 2 | 7,140 |
| 11 | Executing | 28s | 3 | 3 | 1,605 |
| 12 | Editing | 1m 21s | 8 | 10 | 7,140 |
| 13 | Executing | 18s | 3 | 3 | 1,173 |
| 14 | Editing | 25s | 2 | 3 | 2,506 |
| 15 | Executing | 22s | 3 | 3 | 1,323 |
| 16 | Editing | 15s | 2 | 3 | 1,072 |
| 17 | Executing | 4s | 1 | 1 | 128 |
| 18 | Editing | 6s | 1 | 1 | 379 |
| 19 | Executing | 4s | 1 | 1 | 118 |
| 20 | Editing | 3m 13s | 10 | 13 | 17,203 |
| 21 | Executing | 4s | 1 | 1 | 236 |
| 22 | Editing | 2m 0s | 5 | 7 | 10,623 |
| 23 | Executing | 24s | 2 | 2 | 710 |
| 24 | Editing | 7s | 1 | 1 | 704 |
| 25 | Executing | 42s | 1 | 1 | 146 |
| 26 | Editing | 33s | 2 | 2 | 5,302 |
| 27 | Executing | 21s | 1 | 1 | 149 |
| 28 | Editing | 1m 29s | 2 | 2 | 8,014 |
| 29 | Executing | 14s | 1 | 1 | 1,962 |
| 30 | Editing | 9s | 1 | 1 | 705 |
| 31 | Executing | 2m 2s | 6 | 8 | 2,345 |
| 32 | Editing | 43s | 4 | 5 | 3,368 |
| 33 | Executing | 47s | 2 | 3 | 1,077 |
| 34 | Thinking | 14s | 1 | 0 | 2,325 |
| | **Total** | **23m 13s** | **85** | **126** | **96,707** |

## Task

```
You are implementing phase 3 of feature 010 (the IDE and MCP server) in the repository at /home/garym/devel/sheafdb-workspace/uireg. Branch must be 010-ide-mcp — verify with `git branch --show-current`.

Context: phases 1-2 landed. `go/idecmd` serves the embedded `web/ide` page (loopback-only; registry proxied server-side: /config.json, /v1/bindings.json, POST /v1/build — esbuild in Go over a virtual file set, error shape {file,line,column,message}). `web/ide`: Solid app with TypePicker (bindings-driven), CodeMirror 6 Editor over src/vfs.ts (virtual file set), src/transform.ts (babel-preset-solid, lazy chunk), src/build.ts (debounced POST /v1/build), squiggles, a build-status region, and a seeded ui_hello component. The playground (web/playground) has the loader chain (resolve/fetch/digest/blob/import) and import-map/shims for sharing the page's Solid — read web/playground/src/loader.ts and its vite config; the IDE preview reuses that technique on the IDE's origin.

Setup:
- Gates: `task test`, `task web:typecheck`, `task web:test`.
- Read before editing: docs/features/010-ide-mcp/plan.md (Phase 3), docs/features/002-component-builder/prd.md WHOLE (sections 1, 2, 3 argue this phase: the four panes, the three doors, the preview), web/ide/src/*, web/playground/src/loader.ts + vite.config.ts + index.html (import map), web/adl-ui exports (how a veditor/form is drawn — the playground's form.ts shows the custom-registry path), example/datepicker + example/geoloc (the published components the fork door pulls).
- Never write sheafdb, mcomp, mstate, mproj, or stagecraft. Do NOT git add/commit.

The phase, from the plan ("Phase 3 — the builder page [002]"):
- The four panes of 002 section 1 (read it — likely: files/editor, preview, value/form, and a fourth; follow the PRD's naming) and the three doors of its section 2 (likely: blank/scaffold, fork a published component, open a draft — phase 4 adds the draft store; for now the fork door can pull a published component's source if the registry serves it — check what a published package carries: go/pack includes src/? Check a published archive's members and example manifests. If source does not travel in packages, the fork door forks the BUNDLED example sources shipped with the page — decide from what exists and report).
- The preview: debounced build → the standard loader technique (blob import with the page's Solid via import map/shims as the playground does) → the picked type's form drawn with the built component plugged in — 002 section 3, on the IDE's origin.
- Keep the error shape wired: a failed build shows squiggles + the status region; the preview keeps the last good build (002 likely says so — follow it).
- Tests: web — the doors produce the expected file sets; the preview path builds a blob URL and registers the component (jsdom-level with mocked import where blob import is impossible); Go — any new routes tested.

Done when (the plan): a hand pass — fork the bundled example, edit, see the preview follow. Automate what you can (jsdom + the real transform + the real build route via httptest is Go-side; in vitest mock fetch to a local build server if feasible, else unit-level). Mark the Done-when [x] if your automation genuinely covers fork→edit→preview-follows at the logic level, with a note "(browser hand pass remains)"; else [~].

Tick plan phase 3; one-line 010 PRD status update; if 002's PRD has ticks this phase moves (its sections on the panes/doors/preview), annotate them "(built in the 010 run)" — but do NOT move 002's draft-store tick (that is phase 4's).

Report back: files created/changed; gate results; what the automation covers vs the hand pass; decisions to review; anything deferred.
```

## What was done

**Files written/edited this turn:**

- `go/scaffold/scaffold.go`
- `go/idecmd/ide.go`
- `go/idecmd/scaffold.go`
- `go/idecmd/build_test.go`
- `go/idecmd/ide_test.go`
- `go/idecmd/scaffold_test.go`
- `web/ide/samples/adl/ui_hello.adl`
- `web/ide/samples/adl/ui_sample.adl`
- `web/ide/samples/generate.sh`
- `web/ide/package.json`
- `web/ide/src/shims/solid-js.ts`
- `web/ide/src/shims/solid-js-web.ts`
- `web/ide/src/shims/solid-js-store.ts`
- `web/ide/vite.config.ts`
- `web/ide/index.html`
- `web/ide/src/vfs.ts`
- `web/ide/src/doors.ts`
- `web/ide/src/manifest.ts`
- `web/ide/src/ManifestPane.tsx`
- `web/ide/src/preview.ts`
- `web/ide/src/PreviewPane.tsx`
- `web/ide/src/TypePicker.tsx`
- `web/ide/src/Editor.tsx`
- `web/ide/src/App.tsx`
- `web/ide/src/ide.module.css`
- `web/ide/vitest.config.ts`
- `web/ide/test/setup.ts`
- `web/ide/test/doors.test.ts`
- `web/ide/test/preview.test.ts`
- `web/ide/test/app.test.tsx`
- `docs/features/010-ide-mcp/plan.md`
- `docs/features/010-ide-mcp/prd.md`
- `docs/features/002-component-builder/prd.md`

**Commands run:**

- `git branch --show-current && pwd`
- `ls -R /home/garym/devel/sheafdb-workspace/uireg/web/ide /home/garym/devel/sheafdb-workspace/uireg/we`
- `ls /home/garym/devel/sheafdb-workspace/uireg/go /home/garym/devel/sheafdb-workspace/uireg/go/idecmd `
- `ls /home/garym/devel/sheafdb-workspace/uireg/go/pack /home/garym/devel/sheafdb-workspace/uireg/go/cl`
- `ls /home/garym/devel/sheafdb-workspace/uireg/example/datepicker /home/garym/devel/sheafdb-workspace/`
- `ls /home/garym/devel/sheafdb-workspace/uireg/web/playground/samples /home/garym/devel/sheafdb-worksp`
- `ls /home/garym/devel/sheafdb-workspace/uireg/go/scaffold/templates /home/garym/devel/sheafdb-workspa`
- `ls /home/garym/devel/sheafdb-workspace/uireg/go/scaffold/templates/src /home/garym/devel/sheafdb-wor`
- `head -60 /home/garym/devel/sheafdb-workspace/uireg/example/datepicker/src/index.tsx; echo ----; ls /`
- `cat /home/garym/devel/sheafdb-workspace/uireg/Taskfile.yml`
- `cat /home/garym/devel/sheafdb-workspace/uireg/web/playground/src/shims/solid-js.ts /home/garym/devel`
- `cat /home/garym/devel/sheafdb-workspace/uireg/web/playground/src/main.tsx; echo ---; cat /home/garym`
- `which task pnpm adlc node go; cat web/playground/samples/adl/common/ui.adl 2>/dev/null; ls -la web/p`
- `cat /home/garym/devel/sheafdb-workspace/uireg/web/tsconfig.base.json; echo ---; grep -rn "AdlForm\|V`
- `cat /home/garym/devel/sheafdb-workspace/uireg/web/playground/tsconfig.json /home/garym/devel/sheafdb`
- `sed -n '1,100p' /home/garym/devel/sheafdb-workspace/uireg/web/adl-ui/src/model/index.ts; grep -n "ex`
- `grep -n "siteOver" /home/garym/devel/sheafdb-workspace/uireg/go/idecmd/*.go`
- `cd /home/garym/devel/sheafdb-workspace/uireg/go/idecmd && sed -i 's/siteOver(builtSite(), clientTo(t`
- `cd /home/garym/devel/sheafdb-workspace/uireg/go/idecmd && sed -n '1,20p' build_test.go`
- `cd /home/garym/devel/sheafdb-workspace/uireg/go && go test ./idecmd/... ./scaffold/... 2>&1 | tail -`
- … and 21 more

**Report:**

Phase 3 is done: all gates green, plan ticked, nothing staged or committed. Branch verified as `010-ide-mcp`.

## What landed

**The decision you asked me to make (fork door).** A published package carries only built members — `manifest.json`, `component.js`, `component.css`, `adl/*.adl` (`go/pack/pack.go`); no `src/` travels. So the fork door forks the **bundled example sources** shipped with the page (datepicker, geoloc), imported `?raw` at build time from `example/`. The plan bullet and 002's annotated tick record the cut.

**Go** (`task test` + vet green):
- `go/scaffold/scaffold.go` — new `Sample(Params)` renders the editable four in memory; `render` split into `renderBytes` so `uireg new` and the route share one template path.
- `go/idecmd/scaffold.go` (new) — `GET /v1/scaffold.json`: the blank door, default name `ui_sample.Sample`, `?name=` override, bad name = 400 via the registry's own check.
- `go/idecmd/ide.go` — `--host-package` flag landed (env `UIREG_HOST_PACKAGE`), threaded into the site; route registered.
- `go/idecmd/scaffold_test.go` (new) — four members, name override, 400, host-package in the rendered source. Test call sites updated.

**Web** (`task web:typecheck`, `task web:test` green; ide 60/60):
- `web/ide/src/App.tsx` — the four panes of 002 §1: editor (+ doors row, drop target), preview, manifest-as-a-form, build output (status, errors, sizes, hashes). Door open replaces the set (`reconcile`), resets tabs/pick/preview, arms the build.
- `web/ide/src/doors.ts` (new) — blank (service route), fork (bundled sources), paste (`fileSetFromEntries` pure half + `webkitGetAsEntry` traversal; keeps `src/` sources, `adl/`, `uireg.json`; strips the dropped dir name).
- `web/ide/src/preview.ts` (new) — the standard loader on the IDE's origin: SHA-256 digest check kept, blob import (injectable), styles replaced per build, contract checks (`default` export, `veditor`, `api === HOST_API`), then the picked type's form via `CustomRegistry`/`solidFactory`/`makeHost` — the playground's path. `web/ide/src/PreviewPane.tsx` draws it; a failed build keeps the last good form marked stale.
- `web/ide/samples/` (new) — compiled ADL ASTs the preview draws from (`ui_hello`, `ui_sample`, `ui_date`, `ui_cust_comp`, `demo`; `generate.sh` + committed JSON, playground pattern). The page has no ADL compiler, so a type outside them gets a named `no-ast` state.
- `web/ide/src/manifest.ts` + `ManifestPane.tsx` (new) — `uireg.json` as a form; edits rewrite the whole text (unknown keys like `"//"` survive); unparsable text points at the editor instead of overwriting.
- `web/ide/src/TypePicker.tsx` — the draft's own `renders` listed before the bound types; `Editor.tsx` now follows outside file-set changes (doors, manifest pane) without caret churn; `vfs.ts` gained `pathsOf` tab ordering; shims + import map (`index.html`, `vite.config.ts`, `src/shims/`) so one Solid serves page and preview — verified the built index chunk imports `../shims/solid-js.js`.
- Tests: `test/doors.test.ts`, `test/preview.test.ts` (digest refusal imports nothing, api refusal, no-ast, styles), reworked `test/app.test.tsx` with the full loop.

## Automation vs the hand pass
`app.test.tsx` runs fork→build→preview→edit→preview-follows with the **real** transform, debounce, and digest check against a stubbed build route answering true hashes; the blob import is injected (jsdom cannot import a blob URL). Done-when ticked `[x]` with the note: **the browser hand pass remains** for the blob import and the import map themselves (`task ide:site` has run; `go run ./cmd/uireg-ide` against `task serve` is the pass). Routes smoke-tested over the real embed: page 200, scaffold 200/400.

## Decisions to review
1. Fork door forks bundled sources, not a registry fetch (no source in packages) — annotated in 002.
2. Preview reloads per build (value state resets); 002's swap-in-place end stays open.
3. 002's page lives on the IDE service, not `/builder/` of the registry binary — 002's status paragraph now says so; its "where the builder lives" tick left untouched for you.
4. Picker = manifest renders first, then bound types (the seed/blank would otherwise preview nothing).
5. `web/ide/samples/` restates three ADL files (playground, seed, scaffold template) — small, commented drift risk.

## Deferred
Draft store, publish/bind flow (phase 4); binding refresh after publish; AGENTS/README rows for the new routes (phase 7).

Docs: plan phase 3 ticked, 010 PRD status line added, 002 ticks annotated "(built in the 010 run)" and its status paragraph updated — the draft-store tick untouched. Everything is in the working tree, nothing staged.

## Transcript

**21:29:59 · assistant**

→ **Bash** `git branch --show-current && pwd`

**21:29:59 · tool result**

```
010-ide-mcp
/home/garym/devel/sheafdb-workspace/uireg
```

**21:30:00 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/docs/features/010-ide-mcp/plan.md`

**21:30:00 · tool result**

```
1	# The IDE and the MCP server: implementation plan
2	
3	The checklist for [prd.md](prd.md). A bullet is ticked in the commit
4	that lands it. Each phase names the PRD that argues it: 001, 002 and
5	003 hold the arguments; this plan holds their work.
6	
7	## Legend
8	
9	- `[ ]` not started
10	- `[~]` in progress — the bullet says what is missing
11	- `[x]` done and tested
12	
13	## Before starting
14	
15	- [x] Read 001, 002 and 003 whole: their decisions are this plan's
16	      inputs, and two of 001's are open. Read whole 2026-11-28, before
17	      phase 1; their ticks stand as written.
18	- [~] 001's Solid-transform open (its section 3.2) is settled inside
19	      phase 2, in its order to try — done 2026-11-28, on the first
20	      rung. Tests-in-the-loop is still open; it is settled before
21	      phase 4 ships a publish door.
22	
23	## Phase 1 — the skeleton [prd 1]
24	
25	- [x] `go/cmd/uireg-ide`: flags, the loopback refusal, the embedded
26	      page shell from `web/ide`, the registry client wired.
27	      `go/idecmd` is the package; `--host-package` waits for the
28	      phase that scaffolds the blank door.
29	- [x] The type picker reads the registry's bindings …
```

**21:30:00 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/docs/features/002-component-builder/prd.md`

**21:30:00 · tool result**

```
1	# 002-component-builder: the builder page
2	
3	This feature specifies **the builder**: a page `uireg` serves where a
4	person creates, edits, previews and publishes a component without
5	leaving the browser. It stands on
6	[001-embed-coding-harness](../001-embed-coding-harness/prd.md), which
7	supplies the editor and the build; this feature supplies the page
8	around them — the file panes, the live preview, the draft store, and
9	the publish-and-bind flow. The agent surface over the same operations
10	is [003-agent-harness](../003-agent-harness/prd.md).
11	
12	[`../../overview.md`](../../overview.md) sections 2 to 4 are the
13	argument.
14	
15	**Status.** Not started. Written 2026-11-26, as a stub. The decisions
16	below are defaults to review, not settled; the preview and draft
17	concerns each carry an open end.
18	
19	## Decisions at a glance
20	
21	### where the builder lives
22	
23	- [x] **a page of the binary, at `/builder/`**, beside `/registry/`,
24	      `/adl-ui/` and `/tutorial/` (section 1)
25	- [ ] a tab of the testing ground at `/adl-ui/`
26	- [ ] a page of the host repository's web workspace
27	
28	### how a component is born in the builder
29	
30	- [x] **three d …
```

**21:30:05 · assistant**

→ **Bash** `ls -R /home/garym/devel/sheafdb-workspace/uireg/web/ide /home/garym/devel/sheafdb-workspace/uireg/web/playground/src | head -100`

**21:30:05 · tool result**

```
/home/garym/devel/sheafdb-workspace/uireg/web/ide:
dist
index.html
node_modules
package.json
scripts
src
test
tsconfig.json
vite.config.ts
vitest.config.ts

/home/garym/devel/sheafdb-workspace/uireg/web/ide/dist:
assets
index.html

/home/garym/devel/sheafdb-workspace/uireg/web/ide/dist/assets:
index-4u_X2bIx.css
index-DdkP3qcE.js
transform-BS2NlE3c.js

/home/garym/devel/sheafdb-workspace/uireg/web/ide/node_modules:
@babel
babel-preset-solid
@codemirror
codemirror
jsdom
@solidjs
solid-js
@types
typescript
vite
vite-plugin-solid
vitest

/home/garym/devel/sheafdb-workspace/uireg/web/ide/node_modules/@babel:
standalone

/home/garym/devel/sheafdb-workspace/uireg/web/ide/node_modules/@codemirror:
lang-css
lang-javascript
lang-json
lint
state
view

/home/garym/devel/sheafdb-workspace/uireg/web/ide/node_modules/@solidjs:
testing-library

/home/garym/devel/sheafdb-workspace/uireg/web/ide/node_modules/@types:
babel__standalone
node

/home/garym/devel/sheafdb-workspace/uireg/web/ide/scripts:
make-go-fixture.mjs

/home/garym/devel/sheafdb-workspace/uireg/web/ide/src:
App.tsx
build.ts
Editor.tsx
ide.module.css
main.tsx
modules.d.ts
registry.ts
squiggles.ts
transform.ts
TypePicker.tsx
vfs.ts

/h …
```

**21:30:06 · assistant**

→ **Bash** `ls /home/garym/devel/sheafdb-workspace/uireg/go /home/garym/devel/sheafdb-workspace/uireg/go/idecmd /home/garym/devel/sheafdb-workspace/uireg/example`

**21:30:06 · tool result**

```
/home/garym/devel/sheafdb-workspace/uireg/example:
datepicker
geoloc
geoloc-leaflet

/home/garym/devel/sheafdb-workspace/uireg/go:
adl
adl.cfg.json
bindcmd
client
cmd
feedback
feedbackcmd
fetch
go.mod
go.sum
idecmd
keys
listcmd
newcmd
pack
packcmd
playgroundcmd
publishcmd
registry
scaffold
seed
servecmd
server
store

/home/garym/devel/sheafdb-workspace/uireg/go/idecmd:
build.go
build_test.go
ide.go
ide_test.go
site
testdata
```

**21:30:10 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/src/App.tsx`

**21:30:10 · tool result**

```
1	// The shell: the regions the later phases fill — 010 plan phases 1
2	// and 2.
3	//
4	//   - the editor pane: live now (phase 2). CodeMirror over the virtual
5	//     file set; an edit runs the debounced loop — the Solid transform
6	//     here, esbuild behind POST /v1/build — and the build's errors
7	//     come back as squiggles and as the status region's list.
8	//   - the preview pane: phase 3's loader lands here; today it names
9	//     the picked type.
10	//   - the type picker: live. It reads the binding table through the
11	//     service, so the page knows what a component could answer.
12	//   - the bar: the registry the service speaks to, from ./config.json.
13	
14	import {
15	  createEffect,
16	  createMemo,
17	  createResource,
18	  createSignal,
19	  onCleanup,
20	  For,
21	  Show,
22	  type JSX,
23	} from 'solid-js';
24	import { createStore } from 'solid-js/store';
25	
26	import { configuredRegistry, fetchBindings, boundTypes } from './registry';
27	import { TypePicker } from './TypePicker';
28	import { Editor } from './Editor';
29	import { seedFiles, EDITABLE_PATHS, type FileSet } from './vfs';
30	import { buildFileSet, BUILD_DEBOUNCE_MS, type BuildState } …
```

**21:30:10 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/src/vfs.ts`

**21:30:10 · tool result**

```
1	// The virtual file set, 001 section 5: a named map of path to text,
2	// the unit the editor, the transform and the build route share. The
3	// set is the scaffold's editable four — the source, its styles, the
4	// ADL, and the manifest — and the build supplies everything else, so
5	// nothing a person edits here can undo the load-bearing files.
6	
7	/** A clean slash path to its text. */
8	export type FileSet = Record<string, string>;
9	
10	/**
11	 * The editable four, in tab order. The phase that forks a published
12	 * component (010 plan phase 3) replaces the seed; the paths stay.
13	 */
14	export const EDITABLE_PATHS = [
15	  'src/index.tsx',
16	  'src/component.module.css',
17	  'adl/ui_hello.adl',
18	  'uireg.json',
19	] as const;
20	
21	/** What the build consumes: the source and the styles. The ADL and the
22	 * manifest are the registry's at publish time, not the bundle's. */
23	export function buildInputs(files: FileSet): FileSet {
24	  const out: FileSet = {};
25	  for (const [path, text] of Object.entries(files)) {
26	    if (path.endsWith('.adl') || path === 'uireg.json') continue;
27	    out[path] = text;
28	  }
29	  return out;
30	}
31	
32	/**
33	 * The seed: …
```

**21:30:11 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/src/build.ts`

**21:30:11 · tool result**

```
1	// The edit-to-built loop's client half, 001 section 3: transform the
2	// virtual file set (src/transform.ts, loaded lazily), POST it to the
3	// service's /v1/build, and answer one state the page can draw.
4	
5	import { buildInputs, type FileSet } from './vfs';
6	
7	/**
8	 * One defect, located: the one error shape of 001's question 3, shared
9	 * by the transform, the build route, the editor's squiggles and (in
10	 * feature 003) the agent. Line and column both count from 1; a defect
11	 * with no place carries zeros, and the editor shows it unanchored.
12	 */
13	export interface BuildError {
14	  file: string;
15	  line: number;
16	  column: number;
17	  message: string;
18	}
19	
20	/** What the loop came to. `failed` is the set's own defects; `unreachable`
21	 * is the service's — no route, or no answer. */
22	export type BuildState =
23	  | { kind: 'idle' }
24	  | { kind: 'building' }
25	  | { kind: 'built'; js: string; jsHash: string; css: string; cssHash: string; ms: number }
26	  | { kind: 'failed'; errors: BuildError[] }
27	  | { kind: 'unreachable'; message: string };
28	
29	/** The pause after the last keystroke before the loop runs. */
30	export const BUILD_DEBOUNC …
```

**21:30:14 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/web/playground/src/loader.ts`

**21:30:14 · tool result**

```
1	// The loader: resolve, fetch, digest, blob, import — the proof
2	// page's chain (proof/proof.js in this repository), with the hash
3	// check kept. PRD section 5 is the argument.
4	//
5	// The chain, per hit the registry answers:
6	//
7	//   1. resolve: one GET /v1/resolve, every type of the sample's AST;
8	//   2. fetch:   the component's module bytes, under Answer.base;
9	//   3. digest:  SHA-256 of the bytes against the manifest's sha256.
10	//      A mismatch **refuses the component**, loudly, and loads
11	//      nothing of it;
12	//   4. blob:    a blob URL over the checked bytes;
13	//   5. import:  the module; its default export is the component.
14	//
15	// A stylesheet member takes the same fetch and the same digest check,
16	// and lands in the page's own document.
17	//
18	// The network and the import are injectable, so a test drives the
19	// chain with no server and no blob support, and the live hand pass
20	// (test/handpass.sh, which runs test/live.test.ts) drives it against
21	// a seeded registry.
22	
23	import { HOST_API, type RemoteComponent } from '@uireg/adl-ui/model';
24	
25	// --- the wire, as adl/uireg.adl declares it --------------------------
26	
2 …
```

**21:30:15 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/web/playground/src/form.ts`

**21:30:15 · tool result**

```
1	// The form pane's state: the three states of PRD section 2.
2	//
3	// Today every sample is compiled at build time, so the waiting state
4	// cannot show: the AST is imported, and the form is ready at the
5	// first paint. The state stays in the code, because the rule it
6	// keeps -- never draw a form the current source does not back --
7	// holds either way, and the in-tab compiler of a later phase fills
8	// it.
9	
10	import {
11	  CustomRegistry,
12	  createVEditorFor,
13	  declChoices,
14	  jsonBindingFor,
15	  makeHost,
16	  modulesFromJson,
17	  resolverFromModules,
18	  typeExprOf,
19	  type OVEditor,
20	  type RemoteComponent,
21	} from '@uireg/adl-ui/model';
22	import { solidFactory, type SolidElement } from '@uireg/adl-ui/solid';
23	import type { LoadedComponent } from './loader';
24	import type { Sample } from './samples';
25	
26	/** The three states of the form pane. */
27	export type FormState =
28	  | { kind: 'waiting' }
29	  | { kind: 'failed'; message: string }
30	  | {
31	      kind: 'form';
32	      veditor: OVEditor<unknown, SolidElement>;
33	      /** The form's value as ADL JSON, for the value pane. */
34	      toJson: (value: unknown) => unknown;
35	    }; …
```

**21:30:20 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/src/registry.ts`

**21:30:20 · tool result**

```
1	// What the page knows of the registry, and how it learns it.
2	//
3	// The page asks the IDE service, never the registry: the service
4	// holds the one registry client (010 prd section 1), and the page's
5	// fetches are relative, so the page does not care which path it is
6	// served under.
7	//
8	//   - GET ./config.json names the registry the service speaks to;
9	//     the bar shows it. There is no `?registry=` override here: the
10	//     service's client is the flag's, and a page-side override would
11	//     name a registry the service does not ask.
12	//   - GET ./v1/bindings.json is the registry's binding table, read
13	//     through the service's client. The type picker reads it, so the
14	//     page knows what a component could answer.
15	
16	// --- the wire, as adl/uireg.adl declares it --------------------------
17	
18	/** uireg.TypeName on the wire. */
19	export interface WireTypeName {
20	  moduleName: string;
21	  name: string;
22	}
23	
24	/**
25	 * uireg.Selector on the wire: a one-key object per branch, as
26	 * `{"user":"alice"}` or `{"everyone":null}`. A bare branch name as a
27	 * string is taken too, as ADL JSON readers do.
28	 */
29	export type WireSele …
```

**21:30:20 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide.go`

**21:30:21 · tool result**

```
1	// Package idecmd is `uireg-ide`: the IDE service's skeleton — the
2	// page shell, served from the binary, and the registry client behind
3	// it. docs/features/010-ide-mcp/prd.md section 1 is the argument.
4	//
5	// The page is `web/ide`'s build, embedded as the playground's page is
6	// (go/playgroundcmd): the built sub-directory is gitignored, and the
7	// committed placeholder.html answers 503 where the binary was built
8	// without it.
9	//
10	// The page learns its registry from GET /config.json, which carries
11	// `--registry`. The page does not ask the registry itself: the
12	// service holds the one registry client, and the page asks the
13	// service. GET /v1/bindings.json here answers the registry's binding
14	// table, read through that client, so the type picker knows what a
15	// component could answer. PRD section 4 is why the client sits
16	// server-side: release and registry traffic cross through the
17	// service's client, not through the page.
18	//
19	// **The loopback refusal applies**, PRD section 1: the service will
20	// build and run what a caller sends, and it holds a client that can
21	// publish, so a non-loopback listen needs
22	// `--insecure-an …
```

**21:30:27 · assistant**

→ **Bash** `ls /home/garym/devel/sheafdb-workspace/uireg/go/pack /home/garym/devel/sheafdb-workspace/uireg/go/client /home/garym/devel/sheafdb-workspace/uireg/go/scaffold / …`

**21:30:27 · tool result**

```
/home/garym/devel/sheafdb-workspace/uireg/go/client:
client.go
client_test.go

/home/garym/devel/sheafdb-workspace/uireg/go/fetch:
fetch.go
fetch_test.go

/home/garym/devel/sheafdb-workspace/uireg/go/pack:
pack.go
pack_test.go

/home/garym/devel/sheafdb-workspace/uireg/go/scaffold:
scaffold.go
scaffold_test.go
templates
testdata

/home/garym/devel/sheafdb-workspace/uireg/go/seed:
seed.go
seed_test.go
```

**21:30:28 · assistant**

→ **Bash** `ls /home/garym/devel/sheafdb-workspace/uireg/example/datepicker /home/garym/devel/sheafdb-workspace/uireg/example/datepicker/src 2>/dev/null; cat /home/garym/de …`

**21:30:29 · tool result**

```
/home/garym/devel/sheafdb-workspace/uireg/example/datepicker:
adl
AGENTS.md
CLAUDE.md
dist
flake.nix
node_modules
package.json
pnpm-lock.yaml
pnpm-workspace.yaml
README.md
src
Taskfile.yml
test
tsconfig.json
uireg.json
vite.config.ts

/home/garym/devel/sheafdb-workspace/uireg/example/datepicker/src:
component.module.css
index.tsx
{
  "//": [
    "What `uireg pack` reads. It is the Manifest of prd section 5.1,",
    "without the file references: pack hashes dist/component.js,",
    "dist/component.css and every .adl member, and writes those lines",
    "itself.",
    "",
    "A version is published once. Raise `version` before the next",
    "publish; a second publish of a version that is held is refused.",
    "",
    "`renders` names demo.Date beside this component's own type: the",
    "spike page declares the same three fields in its own sample, prd",
    "section 22. It is also what `src/index.tsx` names, and the two",
    "must agree — the page matches byType on the module's array, and",
    "the registry binds a key per entry of this one.",
    "",
    "This component is bundled with the service: task uireg:components",
    "builds it into uireg/components, and uireg serve …
```

**21:30:31 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/go/pack/pack.go`

**21:30:31 · tool result**

```
1	// Package pack builds one package from a component's directory: the
2	// gzipped tar of docs/features/071-spike-uireg prd section 3.1, from the
3	// `uireg.json` of its section 8 and the `dist/` a build wrote.
4	//
5	// It reads four kinds of file and writes one:
6	//
7	//	uireg.json        -> the Manifest, less the file references
8	//	dist/component.js -> the member "component.js"
9	//	dist/component.css-> the member "component.css", when the build wrote one
10	//	adl/**.adl        -> one member each, under "adl/"
11	//
12	// `manifest.json` is written here, not by hand: every file reference in
13	// it — the path, the hash and the size — is read off the bytes that go
14	// in the same package, so a manifest cannot disagree with its members.
15	// The hash is [registry.HashBytes], the one the registry checks a member
16	// by.
17	//
18	// # The package is the same bytes twice
19	//
20	// [Package.Tar] writes its members in name order, with one mode and no
21	// modification time, so two packs of one directory give one byte string.
22	// A republish of unchanged bytes is then visibly a republish.
23	package pack
24	
25	import (
26		"archive/tar"
27		"bytes"
28		"compress/gz …
```

**21:30:55 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/web/playground/src/App.tsx`

**21:30:55 · tool result**

```
1	// The page: the three panes and the bar, controls that stay put.
2	//
3	//   - the source: the sample's ADL, read-only, with the picker
4	//     above it. The pane unlocks the day the in-tab compiler lands
5	//     (PRD section 4): an edit that compiles nothing is a lie, so
6	//     today there is no edit.
7	//   - the form: what adl-ui's walk builds from the compiled AST,
8	//     with each type a registry binds drawn by that registry's
9	//     component (src/loader.ts).
10	//   - the value: the form's value, as ADL JSON, live.
11	//   - the bar: the registry base, and one line per loaded component
12	//     (src/RegistryBar.tsx).
13	
14	import {
15	  For,
16	  createEffect,
17	  createMemo,
18	  createResource,
19	  createSignal,
20	  on,
21	  type JSX,
22	} from 'solid-js';
23	import type { Validated } from '@uireg/adl-ui';
24	import { formStateOf, sampleTypes, type FormState } from './form';
25	import { loadComponents } from './loader';
26	import { configuredRegistry, registryBase } from './registry';
27	import { samples } from './samples';
28	import { FormPane } from './FormPane';
29	import { RegistryBar } from './RegistryBar';
30	import { ValuePane } from './ValuePane';
3 …
```

**21:30:55 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/web/playground/src/samples.ts`

**21:30:55 · tool result**

```
1	// The samples the picker offers.
2	//
3	// Each sample is an ADL module under samples/adl, compiled by `adlc`
4	// at build time: `pnpm samples` runs samples/generate.sh, and the
5	// AST JSON is committed beside the source, so a checkout on a
6	// platform without `adlc` still builds. The source pane shows the
7	// `.adl` text as it is, and the form is drawn from the AST alone, so
8	// the two cannot drift further than the last `pnpm samples` run.
9	
10	import geolocSource from '../samples/adl/ui_cust_comp.adl?raw';
11	import geolocAst from '../samples/ui_cust_comp-ast.json';
12	import dateSource from '../samples/adl/ui_date.adl?raw';
13	import dateAst from '../samples/ui_date-ast.json';
14	import demoSource from '../samples/adl/demo.adl?raw';
15	import demoAst from '../samples/demo-ast.json';
16	
17	export interface Sample {
18	  /** The picker's label. */
19	  title: string;
20	  /** The ADL text the source pane shows, read-only. */
21	  source: string;
22	  /** The combined AST `adlc ast --combined-output` wrote. */
23	  ast: unknown;
24	  /** The declaration the form draws, as "module.Name". */
25	  decl: string;
26	}
27	
28	/**
29	 * The first two name the types the bundle …
```

**21:31:08 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/web/playground/vite.config.ts`

**21:31:08 · tool result**

```
1	// The build alone. The test run is vitest.config.ts, which carries
2	// the resolve conditions a Solid test needs and a build must not.
3	import { fileURLToPath } from 'node:url';
4	import { defineConfig } from 'vite';
5	import solid from 'vite-plugin-solid';
6	
7	const here = (p: string): string => fileURLToPath(new URL(p, import.meta.url));
8	
9	export default defineConfig({
10	  plugins: [solid()],
11	  // Relative asset paths: phase 2 embeds dist/ in a binary, and the
12	  // page must not care which path it is served under.
13	  base: './',
14	  build: {
15	    target: 'es2022',
16	    rollupOptions: {
17	      // Three entries beside the page: the import map of index.html
18	      // names each one, so a loaded component's bare `solid-js`
19	      // resolves to the page's own copy. Rollup splits the shared
20	      // module into a common chunk, so the page and the shims hold
21	      // one Solid between them — src/shims/solid-js.ts is the rule.
22	      input: {
23	        index: here('index.html'),
24	        'solid-js': here('src/shims/solid-js.ts'),
25	        'solid-js-web': here('src/shims/solid-js-web.ts'),
26	        'solid-js-store': here('src/shims/solid-js-s …
```

**21:31:09 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/web/playground/index.html`

**21:31:09 · tool result**

```
1	<!doctype html>
2	<html lang="en">
3	  <head>
4	    <meta charset="utf-8" />
5	    <meta name="viewport" content="width=device-width, initial-scale=1" />
6	    <title>uireg playground</title>
7	    <!-- A loaded component imports solid-js as a bare specifier, and
8	         this map answers it with the page's own copy, built as a
9	         stable-named entry (vite.config.ts). The map serves the
10	         built page; the dev server rewrites its own imports, so the
11	         map is inert there, and a component load needs the build. -->
12	    <script type="importmap">
13	      {
14	        "imports": {
15	          "solid-js": "./shims/solid-js.js",
16	          "solid-js/web": "./shims/solid-js-web.js",
17	          "solid-js/store": "./shims/solid-js-store.js"
18	        }
19	      }
20	    </script>
21	  </head>
22	  <body>
23	    <div id="app"></div>
24	    <script type="module" src="/src/main.tsx"></script>
25	  </body>
26	</html>
27
```

**21:31:09 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/vite.config.ts`

**21:31:09 · tool result**

```
1	// The build alone. The test run is vitest.config.ts, which carries
2	// the resolve conditions a Solid test needs and a build must not.
3	//
4	// No shims and no import map yet: the shell loads no component. The
5	// preview phase (010 plan phase 3) brings the playground's shim
6	// entries with it, so one Solid serves the page and what it loads.
7	import { defineConfig } from 'vite';
8	import solid from 'vite-plugin-solid';
9	
10	export default defineConfig({
11	  plugins: [solid()],
12	  // Relative asset paths: the dist is embedded in a binary
13	  // (task ide:site), and the page must not care which path it is
14	  // served under.
15	  base: './',
16	  build: {
17	    target: 'es2022',
18	  },
19	});
20
```

**21:31:10 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/index.html`

**21:31:10 · tool result**

```
1	<!doctype html>
2	<html lang="en">
3	  <head>
4	    <meta charset="utf-8" />
5	    <meta name="viewport" content="width=device-width, initial-scale=1" />
6	    <title>uireg ide</title>
7	  </head>
8	  <body>
9	    <div id="app"></div>
10	    <script type="module" src="/src/main.tsx"></script>
11	  </body>
12	</html>
13
```

**21:31:11 · assistant**

→ **Bash** `ls /home/garym/devel/sheafdb-workspace/uireg/web/playground/samples /home/garym/devel/sheafdb-workspace/uireg/web/playground/samples/adl 2>/dev/null; uname -m`

**21:31:11 · tool result**

```
/home/garym/devel/sheafdb-workspace/uireg/web/playground/samples:
adl
demo-ast.json
generate.sh
ui_cust_comp-ast.json
ui_date-ast.json

/home/garym/devel/sheafdb-workspace/uireg/web/playground/samples/adl:
common
demo.adl
ui_cust_comp.adl
ui_date.adl
x86_64
```

**21:31:14 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/src/Editor.tsx`

**21:31:14 · tool result**

```
1	// The editor pane: CodeMirror 6 over the virtual file set, 001
2	// sections 2 and 5. File tabs over the set; one file in the view at a
3	// time; the build's errors as squiggles, through src/squiggles.ts.
4	//
5	// The view keeps one EditorState per file, so a tab switch keeps each
6	// file's undo history and selection. An edit lands in the file set
7	// through onEdit, and the set is the one truth the build reads.
8	
9	import { createEffect, onCleanup, onMount, untrack, For, type JSX } from 'solid-js';
10	import { EditorView } from '@codemirror/view';
11	import { EditorState, type Extension } from '@codemirror/state';
12	import { basicSetup } from 'codemirror';
13	import { javascript } from '@codemirror/lang-javascript';
14	import { css } from '@codemirror/lang-css';
15	import { json } from '@codemirror/lang-json';
16	import { lintGutter, setDiagnostics } from '@codemirror/lint';
17	
18	import type { BuildError } from './build';
19	import type { FileSet } from './vfs';
20	import { diagnosticsFor } from './squiggles';
21	import styles from './ide.module.css';
22	
23	interface EditorProps {
24	  files: FileSet;
25	  paths: string[];
26	  active: string;
27	  errors: BuildError[ …
```

**21:31:15 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/src/transform.ts`

**21:31:15 · tool result**

```
1	// The Solid transform, client-side: `@babel/standalone` plus
2	// `babel-preset-solid`, the first rung of 001 section 3.2's order to
3	// try — the official Solid playground's shape. The page transforms
4	// each source to plain JavaScript, then POSTs the set to /v1/build,
5	// where esbuild (in the binary) bundles it.
6	//
7	// The transform is deterministic: the same text answers the same
8	// JavaScript, so the route behind it can answer byte-stable output —
9	// 001's question 1.
10	//
11	// A defect found here is answered in the build's one error shape
12	// (file, line, column, message; both counts 1-based), so a Babel
13	// syntax error and an esbuild error draw the same squiggle.
14	//
15	// This module is loaded lazily (build.ts dynamic-imports it): Babel
16	// standalone is megabytes, and the page shell must not wait for it.
17	// scripts/make-go-fixture.mjs imports it under Node too, so everything
18	// here is erasable TypeScript.
19	
20	import * as BabelNamespace from '@babel/standalone';
21	import solidPreset from 'babel-preset-solid';
22	
23	import type { BuildError } from './build';
24	import type { FileSet } from './vfs';
25	
26	// Node's CommonJS interop ca …
```

**21:31:15 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/src/TypePicker.tsx`

**21:31:15 · tool result**

```
1	// The type picker: the types the registry binds, as one choice. The
2	// preview draws the picked type once phase 3 lands; today the pick
3	// stands in the preview pane's line.
4	//
5	// The list is the binding table's (src/registry.ts), so the page
6	// knows what a component could answer — 010 plan phase 1's second
7	// bullet.
8	
9	import { For, Match, Switch, type JSX } from 'solid-js';
10	import { boundTypes, type BindingsState } from './registry';
11	import styles from './ide.module.css';
12	
13	export interface TypePickerProps {
14	  /** The last bindings read, or undefined while it runs. */
15	  state?: BindingsState;
16	  /** The picked type's label, or null before the first pick. */
17	  picked: string | null;
18	  onPick: (label: string) => void;
19	}
20	
21	export function TypePicker(props: TypePickerProps): JSX.Element {
22	  const types = (): string[] =>
23	    props.state?.kind === 'ok' ? boundTypes(props.state.bindings) : [];
24	  const failure = (): string | null =>
25	    props.state?.kind === 'failed' ? props.state.message : null;
26	
27	  return (
28	    <div class={styles.picker} data-part="type-picker">
29	      <Switch fallback={<p class={styles.note}>r …
```

**21:31:21 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/go/idecmd/build.go`

**21:31:21 · tool result**

```
1	// POST /v1/build: esbuild, as a Go library, over a virtual file set —
2	// docs/features/001-embed-coding-harness/prd.md section 3. The request
3	// carries the set and an entry; the answer carries the built members
4	// (component.js, and component.css where a stylesheet is imported)
5	// with their hashes, or a structured error list.
6	//
7	// **The route bundles; it does not transform Solid JSX.** 001 section
8	// 3.2's order to try settled on its first rung: the page runs
9	// `@babel/standalone` plus `babel-preset-solid` (web/ide/src/
10	// transform.ts), and sends the transformed JavaScript here. A .tsx or
11	// .jsx member is refused by name, because esbuild's own JSX transform
12	// is not Solid's and the broken output would fail only at run time.
13	//
14	// The output meets the published-unit rules the example's
15	// vite.config.ts states: one ES module, the shared names bare
16	// (external), every asset a data URL, the stylesheet apart. The error
17	// shape — file, line, column, message; both counts 1-based — is one
18	// shape for the editor's squiggles and for the agent of feature 003.
19	package idecmd
20	
21	import (
22		"crypto/sha256"
23		"encoding/hex" …
```

**21:31:21 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/package.json`

**21:31:21 · tool result**

```
1	{
2	  "name": "@uireg/ide",
3	  "private": true,
4	  "version": "0.0.0",
5	  "description": "The IDE page shell: the editor pane, the preview, the type picker and the bar — the regions the later phases fill",
6	  "type": "module",
7	  "scripts": {
8	    "dev": "vite",
9	    "build": "vite build",
10	    "preview": "vite preview",
11	    "test": "vitest run",
12	    "typecheck": "tsc --noEmit -p tsconfig.json"
13	  },
14	  "dependencies": {
15	    "@babel/standalone": "7.29.15",
16	    "@codemirror/lang-css": "^6.3.1",
17	    "@codemirror/lang-javascript": "^6.2.5",
18	    "@codemirror/lang-json": "^6.0.2",
19	    "@codemirror/lint": "^6.9.8",
20	    "@codemirror/state": "^6.7.6",
21	    "@codemirror/view": "^6.44.2",
22	    "babel-preset-solid": "^1.9.19",
23	    "codemirror": "^6.0.2",
24	    "solid-js": "catalog:"
25	  },
26	  "devDependencies": {
27	    "@solidjs/testing-library": "^0.8.10",
28	    "@types/babel__standalone": "^7.1.9",
29	    "@types/node": "catalog:",
30	    "jsdom": "catalog:",
31	    "typescript": "catalog:",
32	    "vite": "catalog:",
33	    "vite-plugin-solid": "catalog:",
34	    "vitest": "catalog:"
35	  }
36	}
37
```

**21:31:22 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/vitest.config.ts`

**21:31:22 · tool result**

```
1	import { defineConfig } from 'vitest/config';
2	import solid from 'vite-plugin-solid';
3	
4	export default defineConfig({
5	  plugins: [solid()],
6	  resolve: {
7	    conditions: ['development', 'browser'],
8	  },
9	  test: {
10	    name: 'ide',
11	    environment: 'jsdom',
12	    include: ['test/**/*.test.ts', 'test/**/*.test.tsx'],
13	    // jsdom has no layout; the setup answers CodeMirror's measuring
14	    // with zeros.
15	    setupFiles: ['test/setup.ts'],
16	    css: { modules: { classNameStrategy: 'non-scoped' } },
17	    server: {
18	      deps: {
19	        inline: [/solid-js/, /@solidjs\/testing-library/],
20	      },
21	    },
22	  },
23	});
24
```

**21:31:26 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/test/app.test.tsx`

**21:31:26 · tool result**

```
1	// The shell, in jsdom: the regions stand, the bar names the registry
2	// the service put in /config.json, and the picker lists what the
3	// binding table binds — through a stubbed fetch, as the page's own
4	// reads are relative and the service is not here.
5	
6	import { afterEach, describe, expect, it, vi } from 'vitest';
7	import { fireEvent, render, waitFor } from '@solidjs/testing-library';
8	import { App } from '../src/App';
9	import { TypePicker } from '../src/TypePicker';
10	import type { WireBinding } from '../src/registry';
11	
12	const geoloc: WireBinding = {
13	  selector: { everyone: null },
14	  typeName: { moduleName: 'ui_cust_comp', name: 'Geoloc' },
15	  component: 'ui_cust_comp.geoloc',
16	  versionRange: '^1.0.0',
17	};
18	
19	const date: WireBinding = {
20	  selector: { everyone: null },
21	  typeName: { moduleName: 'ui_date', name: 'Date' },
22	  component: 'ui_date.datepicker',
23	  versionRange: '*',
24	};
25	
26	/** What the stubbed build route answers; a test swaps it. */
27	type BuildAnswer = Record<string, unknown>;
28	
29	/** The service, as the page sees it: config, the binding table, and
30	 * the build route. */
31	function stubService(
32	  reg …
```

**21:31:27 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/test/fixture.test.ts`

**21:31:27 · tool result**

```
1	// The drift gate over go/idecmd/testdata/build: the Go tests build the
2	// transformed examples, and this test proves the committed fixture is
3	// what the page's transform answers today. When it fails, the example
4	// or the transform moved; run the script it names and look at the diff.
5	
6	import { readFileSync } from 'node:fs';
7	import { dirname, join } from 'node:path';
8	import { fileURLToPath } from 'node:url';
9	import { describe, expect, it } from 'vitest';
10	
11	import { transformFiles } from '../src/transform';
12	
13	const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
14	const regenerate = 'run: node web/ide/scripts/make-go-fixture.mjs';
15	
16	describe.each(['datepicker', 'geoloc'])('the %s fixture', (name) => {
17	  it(`matches the transform of the example source (${regenerate})`, () => {
18	    const src = join(repo, 'example', name, 'src');
19	    const fixture = join(repo, 'go', 'idecmd', 'testdata', 'build', name);
20	    const result = transformFiles({
21	      'src/index.tsx': readFileSync(join(src, 'index.tsx'), 'utf8'),
22	      'src/component.module.css': readFileSync(join(src, 'component.module.css'), 'utf8'),
23	    });
24 …
```

**21:31:27 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/scripts/make-go-fixture.mjs`

**21:31:27 · tool result**

```
1	#!/usr/bin/env node
2	// Writes the Solid-transformed example sources to
3	// go/idecmd/testdata/build/<name>/, where the build route's Go tests
4	// read them: the page's own transform (src/transform.ts) writes the
5	// fixture, so the Go side builds what the page would send.
6	//
7	// The fixture is generated and committed. It cannot go stale quietly:
8	// test/fixture.test.ts regenerates it in memory on every web test run
9	// and fails on any drift, naming this script.
10	//
11	// Run it from anywhere; the paths are this file's own:
12	//
13	//   node web/ide/scripts/make-go-fixture.mjs
14	//
15	// Node strips the types from src/transform.ts itself; no build step
16	// runs before this script.
17	
18	import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
19	import { dirname, join } from 'node:path';
20	import { fileURLToPath } from 'node:url';
21	
22	import { transformFiles } from '../src/transform.ts';
23	
24	const here = dirname(fileURLToPath(import.meta.url));
25	const repo = join(here, '..', '..', '..');
26	const examples = ['datepicker', 'geoloc'];
27	
28	for (const name of examples) {
29	  const srcDir = join(repo, 'example', name, 'src');
30	  const …
```

**21:32:05 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/go/scaffold/scaffold.go`

**21:32:05 · tool result**

```
1	// Package scaffold writes the directory of `uireg new`: a component
2	// that builds, tests and publishes with no further setup.
3	// docs/features/071-spike-uireg prd section 8 lists every file, and
4	// this package is the one copy of them, as text/template sources in an
5	// embed.FS.
6	//
7	// # Three files carry a rule a person must not undo
8	//
9	// The generator writes these three rather than the person, because each
10	// is easy to get wrong and the fault appears late:
11	//
12	//   - package.json puts solid-js in peerDependencies and in
13	//     devDependencies, and never in dependencies. A component that
14	//     carries its own Solid puts a second copy on the page, and the
15	//     production build does not warn.
16	//   - vite.config.ts marks the shared names external, sets build.lib
17	//     with one entry, and sets inlineDynamicImports. A relative
18	//     specifier inside a blob module does not resolve, so a published
19	//     bundle is one file.
20	//   - AGENTS.md says both of the above in words, so an agent that edits
21	//     the directory later does not undo them.
22	//
23	// # The directory stands alone
24	//
25	// A generated directory carries its …
```

**21:32:07 · assistant**

→ **Bash** `ls /home/garym/devel/sheafdb-workspace/uireg/go/scaffold/templates /home/garym/devel/sheafdb-workspace/uireg/web; cat /home/garym/devel/sheafdb-workspace/uireg/ …`

**21:32:07 · tool result**

```
/home/garym/devel/sheafdb-workspace/uireg/go/scaffold/templates:
adl
AGENTS.md.tmpl
CLAUDE.md.tmpl
flake.nix.tmpl
package.json.tmpl
pnpm-workspace.yaml.tmpl
README.md.tmpl
src
Taskfile.yml.tmpl
test
tsconfig.json.tmpl
uireg.json.tmpl
vite.config.ts.tmpl

/home/garym/devel/sheafdb-workspace/uireg/web:
adl-runtime
adl-ui
ide
node_modules
playground
pnpm-lock.yaml
pnpm-workspace.yaml
tsconfig.base.json
# The members of this project's page workspace. pnpm does not read
# package.json's "workspaces" field, so this file is the one place the
# set is declared.
#
# `example/` is not here, and must not be: each component package is a
# workspace of its own, because a component is built the way a person
# outside this repository builds one. This workspace is the pages and
# the libraries they draw with.
# Every directory here is a member: adl-runtime, adl-ui and
# playground today. A glob, and not the names, so a package that
# lands later needs no edit here.
packages:
  - '*'

# The versions, in one place. A member spells a shared version
# "catalog:". The numbers are this project's own: nothing here reads a
# version from outside this directory.
catalog:
  '@types/node': ^26.6.4
  solid-js …
```

**21:32:15 · assistant**

→ **Bash** `ls /home/garym/devel/sheafdb-workspace/uireg/go/scaffold/templates/src /home/garym/devel/sheafdb-workspace/uireg/go/scaffold/templates/adl /home/garym/devel/she …`

**21:32:15 · tool result**

```
/home/garym/devel/sheafdb-workspace/uireg/go/scaffold/templates/adl:
module.adl.tmpl

/home/garym/devel/sheafdb-workspace/uireg/go/scaffold/templates/src:
component.module.css.tmpl
index.tsx.tmpl

/home/garym/devel/sheafdb-workspace/uireg/go/scaffold/templates/test:
component.test.tsx.tmpl
```

**21:32:15 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/go/scaffold/templates/src/index.tsx.tmpl`

**21:32:16 · tool result**

```
1	// {{ .Name }}: one custom editor, loaded by the page at run time.
2	//
3	// The default export is the whole of the contract. The page fetches
4	// this module's bytes, checks them against the manifest, and imports a
5	// blob URL of them; then it asks `veditor` once per place in the walk
6	// that matches `renders` or `keys`.
7	//
8	// **Every import of `{{ .HostPackage }}` is a type import.** The values a
9	// component needs arrive on the `host` argument: the resolver, the
10	// factory, the generic walk, and the field builders. A value import
11	// from that package puts a second copy of the ADL runtime in this
12	// bundle. AGENTS.md holds the rule.
13	//
14	// `solid-js` is imported for values, as a bare specifier. The page's
15	// import map answers it with the page's own copy, so a signal made here
16	// is read by the host and a signal the host made is read here.
17	
18	import { createMemo } from 'solid-js';
19	import type { JSX } from 'solid-js';
20	import type {
21	  CustomContext,
22	  Host,
23	  IVEditor,
24	  OVEditor,
25	  RemoteComponent,
26	} from {{ quote (printf "%s/model" .HostPackage) }};
27	
28	import styles from './component.module.css';
29	
30	/** The valu …
```

**21:32:24 · assistant**

→ **Bash** `head -60 /home/garym/devel/sheafdb-workspace/uireg/example/datepicker/src/index.tsx; echo ----; ls /home/garym/devel/sheafdb-workspace/uireg/example/datepicker/ …`

**21:32:24 · tool result**

```
// ui_date.Date: one custom editor, loaded by the page at run time.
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
// A month, with the weeks in rows and the chosen day marked, and the
// three boxes beside it. The generic form of three Int32 fields is
// three number boxes, and nobody reads a month as `11`.
//
// It fetches nothing and depends on nothing but `solid-js`. A month's
// length comes from `Date.UTC`, which every browser holds, so …
```

**21:32:25 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/web/playground/src/FormPane.tsx`

**21:32:25 · tool result**

```
1	// The form pane: a status line, then the box.
2	//
3	// The box holds the form in the `form` state, and one line in the
4	// other two -- PRD section 2's table. The status line is always
5	// there, and `data-state` carries the state's name for a test and a
6	// stylesheet.
7	
8	import { Show, type JSX } from 'solid-js';
9	import { AdlForm, type Validated } from '@uireg/adl-ui';
10	import { statusText, type FormState } from './form';
11	import styles from './playground.module.css';
12	
13	export interface FormPaneProps {
14	  state: FormState;
15	  /** The form's value as it is edited; the value pane reads it. */
16	  onChange?: (v: Validated<unknown>) => void;
17	}
18	
19	export function FormPane(props: FormPaneProps): JSX.Element {
20	  const failed = (): Extract<FormState, { kind: 'failed' }> | null =>
21	    props.state.kind === 'failed' ? props.state : null;
22	  const form = (): Extract<FormState, { kind: 'form' }> | null =>
23	    props.state.kind === 'form' ? props.state : null;
24	
25	  return (
26	    <>
27	      <p class={styles.status} data-part="form-status" data-state={props.state.kind}>
28	        {statusText(props.state.kind)}
29	      </p>
30	      <div class={s …
```

**21:32:25 · assistant**

→ **Bash** `cat /home/garym/devel/sheafdb-workspace/uireg/Taskfile.yml`

**21:32:25 · tool result**

```
# yaml-language-server: $schema=https://taskfile.dev/schema.json
#
# uireg: a registry of custom UI components the page fetches at run
# time. README.md beside this file is the page, and the prd sections
# the comments cite are held in the host repository, where this
# project began.
#
# **A task name here has no prefix.** A host repository includes this
# file under one, so `task serve` there is `task <prefix>:serve`. The
# comments write the name as this file reads it.
#
# Almost every task runs in go/, so the paths in vars are relative to
# uireg/go. The site task is the one that does not: it runs at the
# repository root, because pages.txt names each page from the root.

version: '3'

vars:
  # The registry's store and the built binaries. .gitignore holds both.
  ROOT: ../registry
  BIN: ../bin/uireg
  # The registry service of feature 007: serve's assembly, minus the
  # tutorial and --host-package.
  BIN_REGISTRY: ../bin/uireg-registry
  # The playground service of feature 008: one page, embedded; no /v1/.
  BIN_PLAYGROUND: ../bin/uireg-playground
  # The IDE service of feature 010: the page shell, embedded, and the
  # registry client behind it.
  BIN_IDE: ../bin/uireg-ide …
```

**21:32:32 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/src/main.tsx`

**21:32:32 · tool result**

```
1	import { render } from 'solid-js/web';
2	import { App } from './App';
3	
4	const root = document.getElementById('app');
5	if (root === null) throw new Error('the page has no #app element');
6	render(() => <App />, root);
7
```

**21:32:32 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/src/ide.module.css`

**21:32:33 · tool result**

```
1	/* The shell's layout: a head, two panes side by side, and the bar.
2	   Minimal on purpose — the panes fill in phases 2 and 3, and the
3	   style grows with them. */
4	
5	:root {
6	  color-scheme: light dark;
7	}
8	
9	.page {
10	  margin: 0 auto;
11	  max-width: 72rem;
12	  padding: 1rem 1.25rem 2rem;
13	  font: 15px/1.5 ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
14	}
15	
16	.head {
17	  margin-bottom: 1rem;
18	}
19	
20	.title {
21	  font-size: 1.4rem;
22	  margin: 0 0 0.25rem;
23	}
24	
25	.sub {
26	  margin: 0 0 0.5rem;
27	  opacity: 0.8;
28	}
29	
30	.warning {
31	  margin: 0;
32	  padding: 0.5rem 0.75rem;
33	  border-left: 3px solid #c47500;
34	  background: rgba(196, 117, 0, 0.1);
35	  border-radius: 0 4px 4px 0;
36	}
37	
38	.panes {
39	  display: grid;
40	  grid-template-columns: 1fr 1fr;
41	  gap: 1rem;
42	}
43	
44	@media (max-width: 54rem) {
45	  .panes {
46	    grid-template-columns: 1fr;
47	  }
48	}
49	
50	.pane {
51	  border: 1px solid rgba(127, 127, 127, 0.35);
52	  border-radius: 6px;
53	  padding: 0.75rem 1rem;
54	  min-height: 14rem;
55	}
56	
57	.paneHead {
58	  font-size: 1rem;
59	  margin: 0 0 0.5rem;
60	}
61	
62	.picker {
63	  marg …
```

**21:32:33 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/web/playground/src/ValuePane.tsx`

**21:32:33 · tool result**

```
1	// The value pane: the form's value, as ADL JSON, live.
2	//
3	// It follows the form. With no form on screen there is no value, so
4	// the pane is empty in the waiting and failed states; while the form
5	// does not hold a value, it shows the reasons instead.
6	
7	import { type JSX } from 'solid-js';
8	import type { Validated } from '@uireg/adl-ui';
9	import type { FormState } from './form';
10	import styles from './playground.module.css';
11	
12	export interface ValuePaneProps {
13	  state: FormState;
14	  value: Validated<unknown> | null;
15	}
16	
17	type Shown = { state: 'empty' } | { state: 'invalid'; text: string } | { state: 'value'; text: string };
18	
19	export function ValuePane(props: ValuePaneProps): JSX.Element {
20	  const shown = (): Shown => {
21	    const s = props.state;
22	    if (s.kind !== 'form' || props.value === null) return { state: 'empty' };
23	    if (!props.value.isValid) {
24	      return { state: 'invalid', text: props.value.errors.join('\n') };
25	    }
26	    return {
27	      state: 'value',
28	      text: JSON.stringify(s.toJson(props.value.value), null, 2),
29	    };
30	  };
31	
32	  const text = (): string => {
33	    const s = shown();
34 …
```

**21:32:34 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide_test.go`

**21:32:34 · tool result**

```
1	package idecmd
2	
3	import (
4		"context"
5		"encoding/json"
6		"io"
7		"log"
8		"net/http"
9		"net/http/httptest"
10		"strings"
11		"testing"
12		"testing/fstest"
13		"time"
14	
15		"uireg/client"
16	)
17	
18	// bindingsFixture is a registry's binding table on the wire: one bare
19	// binding and one flag binding, as GET /v1/bindings.json answers them.
20	const bindingsFixture = `[` +
21		`{"selector":{"everyone":null},"typeName":{"moduleName":"ui_cust_comp","name":"Geoloc"},"component":"ui_cust_comp.geoloc","versionRange":"^1.0.0"},` +
22		`{"selector":{"flag":"beta-map"},"typeName":{"moduleName":"ui_cust_comp","name":"Geoloc"},"component":"ui_cust_comp.leaflet","versionRange":"^2.0.0"}` +
23		`]`
24	
25	// upstream is a fake registry: it answers the fixture at
26	// /v1/bindings.json and nothing else. The caller closes it.
27	func upstream(t *testing.T) *httptest.Server {
28		t.Helper()
29		return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
30			if r.URL.Path != "/v1/bindings.json" {
31				http.NotFound(w, r)
32				return
33			}
34			w.Header().Set("Content-Type", "application/json")
35			_, _ = io.WriteString(w, bindingsFixture)
36		})) …
```

**21:34:32 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/test/editor.test.tsx`

**21:34:32 · tool result**

```
1	// The editor pane, in jsdom: the tabs stand over the file set, the
2	// view holds the active file's text, and the build's error shape turns
3	// into squiggle data. test/setup.ts answers CodeMirror's measuring
4	// with zeros; the squiggle mapping is proven on the pure function
5	// beside a DOM check.
6	
7	import { describe, expect, it } from 'vitest';
8	import { fireEvent, render, waitFor } from '@solidjs/testing-library';
9	import { Text } from '@codemirror/state';
10	
11	import { Editor } from '../src/Editor';
12	import { diagnosticsFor } from '../src/squiggles';
13	import { seedFiles, EDITABLE_PATHS } from '../src/vfs';
14	import type { BuildError } from '../src/build';
15	
16	function renderEditor(errors: BuildError[] = []) {
17	  const files = seedFiles();
18	  const edits: [string, string][] = [];
19	  const result = render(() => (
20	    <Editor
21	      files={files}
22	      paths={[...EDITABLE_PATHS]}
23	      active={EDITABLE_PATHS[0]}
24	      errors={errors}
25	      onPick={() => {}}
26	      onEdit={(path, text) => edits.push([path, text])}
27	    />
28	  ));
29	  return { ...result, edits };
30	}
31	
32	describe('the editor pane', () => {
33	  it('stands a tab …
```

**21:34:32 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/src/modules.d.ts`

**21:34:32 · tool result**

```
1	// babel-preset-solid ships no types; the transform passes it to Babel
2	// whole and reads nothing from it.
3	declare module 'babel-preset-solid' {
4	  const preset: (api: unknown, options?: unknown) => unknown;
5	  export default preset;
6	}
7
```

**21:34:33 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/test/setup.ts`

**21:34:33 · tool result**

```
1	// jsdom draws nothing: CodeMirror measures the view with these, and
2	// zeros are a fine answer for tests about structure. vitest.config.ts
3	// loads this before every test file.
4	
5	const zeroRect = {
6	  x: 0,
7	  y: 0,
8	  top: 0,
9	  bottom: 0,
10	  left: 0,
11	  right: 0,
12	  width: 0,
13	  height: 0,
14	  toJSON: () => ({}),
15	} as DOMRect;
16	
17	Range.prototype.getClientRects = () =>
18	  ({
19	    length: 0,
20	    item: () => null,
21	    [Symbol.iterator]: [][Symbol.iterator],
22	  }) as unknown as DOMRectList;
23	
24	Range.prototype.getBoundingClientRect = () => zeroRect;
25	
26	if (typeof globalThis.requestAnimationFrame !== 'function') {
27	  globalThis.requestAnimationFrame = (cb: FrameRequestCallback): number =>
28	    setTimeout(() => cb(performance.now()), 0) as unknown as number;
29	  globalThis.cancelAnimationFrame = (id: number): void => {
30	    clearTimeout(id);
31	  };
32	}
33
```

**21:34:40 · assistant**

→ **Bash** `cat /home/garym/devel/sheafdb-workspace/uireg/web/playground/src/shims/solid-js.ts /home/garym/devel/sheafdb-workspace/uireg/web/playground/src/shims/solid-js-w …`

**21:34:40 · tool result**

```
Exit code 1
// The page's own copy of solid-js, as a URL the import map can name.
//
// A loaded component imports `solid-js` as a bare specifier, and the
// import map in index.html answers it with this entry. The entry
// re-exports the copy the page's chunks share — Rollup splits the
// common module out, so the page and a component read **one** Solid.
// A second copy breaks every signal that crosses the boundary, and
// the production build does not warn (example/*/AGENTS.md, rule 1).
export * from 'solid-js';
// `solid-js/web` for a loaded component; src/shims/solid-js.ts says
// why the entry exists.
export * from 'solid-js/web';
// `solid-js/store` for a loaded component; src/shims/solid-js.ts
// says why the entry exists.
export * from 'solid-js/store';
(eval):1: === not found
```

**21:34:46 · assistant**

→ **Bash** `cat /home/garym/devel/sheafdb-workspace/uireg/web/playground/src/main.tsx; echo ---; cat /home/garym/devel/sheafdb-workspace/uireg/web/playground/package.json; …`

**21:34:46 · tool result**

```
import { render } from 'solid-js/web';
import { App } from './App';

const root = document.getElementById('app');
if (root === null) throw new Error('the page has no #app element');
render(() => <App />, root);
---
{
  "name": "@uireg/playground",
  "private": true,
  "version": "0.0.0",
  "description": "The playground page: a sample's ADL source, the form adl-ui draws from its compiled AST, and the live value",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview",
    "samples": "sh samples/generate.sh",
    "test": "vitest run",
    "typecheck": "tsc --noEmit -p tsconfig.json"
  },
  "dependencies": {
    "@uireg/adl-ui": "workspace:*",
    "solid-js": "catalog:"
  },
  "devDependencies": {
    "@solidjs/testing-library": "^0.8.10",
    "@types/node": "catalog:",
    "jsdom": "catalog:",
    "typescript": "catalog:",
    "vite": "catalog:",
    "vite-plugin-solid": "catalog:",
    "vitest": "catalog:"
  }
}
---
{
  "//": [
    "What `uireg pack` reads. It is the Manifest of prd section 5.1,",
    "without the file references: pack hashes dist/component.js,",
    "dist/component.css and every .adl member, and writes those …
```

**21:34:52 · assistant**

→ **Bash** `which task pnpm adlc node go; cat web/playground/samples/adl/common/ui.adl 2>/dev/null; ls -la web/playground/samples/*.json | head`

**21:34:52 · tool result**

```
/nix/store/r4j6r76czbmqqyslbpzcwbpqllg4cpf1-go-task-3.53.1/bin/task
/nix/store/1j41hl0nswr4bddcf2xmpapn80crycsf-pnpm-12.9.0/bin/pnpm
/nix/store/1cp23sx5a9y5pdkl8qrdvqybrlyrygfd-adl-1.2.3/bin/adlc
/nix/store/3kfmdqn711fqcc2y1qnjssancqf7b36l-nodejs-24.22.2/bin/node
/nix/store/6pavbn9myjkx0djx70hm7q4rdrv7q2iw-go-1.27.3/bin/go
// The annotations the samples carry. It restates the module the
// example components import, so a sample's text compiles here on its
// own: the registry never serves ADL to a build.
module common.ui {

/// The key a custom renderer is registered under.
type CustomRenderer = String;

/// The label a form shows for a field, in place of its name.
type FormLabel = String;

};
-rw-r--r-- 1 garym users 26713 Nov 27 21:33 web/playground/samples/demo-ast.json
-rw-r--r-- 1 garym users  7021 Nov 27 21:33 web/playground/samples/ui_cust_comp-ast.json
-rw-r--r-- 1 garym users  7601 Nov 27 21:33 web/playground/samples/ui_date-ast.json
```

**21:36:37 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/docs/features/010-ide-mcp/prd.md`

**21:36:38 · tool result**

```
1	# 010-ide-mcp: the web IDE, and the MCP server
2	
3	This feature specifies **the IDE service**: a web-based place to
4	develop a component end to end — files, build, preview, publish — and
5	**an MCP server over the same operations**, so an agent develops a
6	component through the tools a person uses through the page.
7	
8	**It stands on three features that predate the breakup**, and is
9	their service: [001](../001-embed-coding-harness/prd.md) chose the
10	editor and the build that run inside the app,
11	[002](../002-component-builder/prd.md) is the builder page over them,
12	and [003](../003-agent-harness/prd.md) is the agent's tool surface.
13	This feature packages the three as one service of its own — beside
14	the registry service ([007](../007-registry-service/prd.md)) and the
15	playground ([008](../008-playground/prd.md)) — and adds the MCP
16	transport over 003's tools. Their arguments are settled there, not
17	here; their work lands here, as this plan's phases.
18	
19	**Status.** Reserved 2026-11-27, as a stub, in the breakup of the
20	proof-of-concept host; the PRD and [plan.md](plan.md) written later
21	the same day. The implementation
22	order is 005, then 00 …
```

**21:36:38 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/tsconfig.json`

**21:36:38 · tool result**

```
1	{
2	  "extends": "../tsconfig.base.json",
3	  "include": ["src", "test"]
4	}
5
```

**21:36:43 · assistant**

→ **Bash** `cat /home/garym/devel/sheafdb-workspace/uireg/web/tsconfig.base.json; echo ---; grep -rn "AdlForm\|Validated" /home/garym/devel/sheafdb-workspace/uireg/web/adl- …`

**21:36:44 · tool result**

```
{
  "//": [
    "The settings every member of this workspace extends. A member",
    "adds its own `include` and nothing else, so one file decides how",
    "the pages are typechecked."
  ],
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "lib": ["ES2022", "DOM", "DOM.Iterable", "WebWorker"],
    "strict": true,
    "noFallthroughCasesInSwitch": true,
    "isolatedModules": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "noEmit": true,
    "jsx": "preserve",
    "jsxImportSource": "solid-js",
    "types": ["vite/client", "node"]
  }
}
---
/home/garym/devel/sheafdb-workspace/uireg/web/adl-ui/src/solid/index.ts:6:export { AdlForm, type AdlFormProps } from './AdlForm';
---
/home/garym/devel/sheafdb-workspace/uireg/web/adl-ui/src/model:
adltree.ts
annotations.ts
astJson.ts
ast.ts
create.ts
factory.ts
fields.ts
host.ts
index.ts
prettyPrint.ts
registry.ts
summary.ts
veditor.ts

/home/garym/devel/sheafdb-workspace/uireg/web/adl-ui/src/solid:
AdlForm.tsx
AdlSourceEditor.module.css
AdlSourceEditor.tsx
adlui.module.css
index.ts
SolidFactory.tsx
theme.css
---
5:export {
18:export {
33:export {
41:export { annotati …
```

**21:36:55 · assistant**

→ **Bash** `cat /home/garym/devel/sheafdb-workspace/uireg/web/playground/tsconfig.json /home/garym/devel/sheafdb-workspace/uireg/web/playground/vitest.config.ts; sed -n 1,4 …`

**21:36:55 · tool result**

```
{
  "extends": "../tsconfig.base.json",
  "include": ["src", "test"]
}
import { defineConfig } from 'vitest/config';
import solid from 'vite-plugin-solid';

export default defineConfig({
  plugins: [solid()],
  resolve: {
    conditions: ['development', 'browser'],
  },
  test: {
    name: 'playground',
    environment: 'jsdom',
    include: ['test/**/*.test.ts', 'test/**/*.test.tsx'],
    css: { modules: { classNameStrategy: 'non-scoped' } },
    server: {
      deps: {
        inline: [/solid-js/, /@solidjs\/testing-library/],
      },
    },
  },
});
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
// bundle. AGENTS.md holds the rule. …
```

**21:37:05 · assistant**

→ **Bash** `sed -n '1,100p' /home/garym/devel/sheafdb-workspace/uireg/web/adl-ui/src/model/index.ts; grep -n "export" /home/garym/devel/sheafdb-workspace/uireg/web/adl-ui/s …`

**21:37:05 · tool result**

```
// The model layer: the walk, the editor contract and the registry.
// Nothing here imports a framework, so a second view layer is a
// second file and not a second walk.

export {
  mappedVEditor,
  mapValidated,
  invalid,
  valid,
  validatedVEditor,
  type IVEditor,
  type OVEditor,
  type Thunk,
  type UpdateFn,
  type Validated,
} from './veditor';

export {
  boolField,
  bytesField,
  intField,
  jsonField,
  maybeField,
  nullableField,
  numberField,
  primitiveField,
  regexField,
  stringField,
  type AdlMaybe,
  type FieldFns,
} from './fields';

export {
  createAdlTree,
  resolveTree,
  type AdlTree,
  type AdlTreeDetails,
  type AdlTreeField,
} from './adltree';

export { annotationJson, annotationNames, docText, fieldLabel, humanise } from './annotations';

export type {
  CustomContext,
  Factory,
  FieldCustomize,
  FieldEditorProps,
  MaybeEditorProps,
  StringMapEditorProps,
  StructEditorProps,
  StructFieldProps,
  UnimplementedProps,
  UnionBranch,
  UnionEditorProps,
  VEditorCustomize,
  VectorEditorProps,
} from './factory';

export { createVEditor, createVEditorFor, typeLabel } from './create';

export {
  declChoices,
  jsonBindingFor,
  resolverFromMod …
```

**21:37:11 · assistant**

I have the full picture. Now I'll implement. Go side first: the blank door's server-side scaffold rendering.

**21:37:18 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/go/scaffold/scaffold.go`

**21:37:18 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/go/scaffold/scaffold.go has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:37:21 · assistant**

Now split `render` so `Sample` shares the template execution.

**21:37:30 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/go/scaffold/scaffold.go`

**21:37:30 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/go/scaffold/scaffold.go has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:37:33 · assistant**

Now the idecmd side: the `--host-package` flag and the scaffold route. First the flag and site plumbing in ide.go.

**21:37:45 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide.go`

**21:37:45 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide.go has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:37:49 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide.go`

**21:37:49 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide.go has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:37:54 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide.go`

**21:37:54 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide.go has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:37:56 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide.go`

**21:37:56 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide.go has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:38:04 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide.go`

**21:38:04 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide.go has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:38:09 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide.go`

**21:38:09 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide.go has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:38:15 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide.go`

**21:38:15 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide.go has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:38:18 · assistant**

Now the scaffold route, a new file go/idecmd/scaffold.go.

**21:38:28 · assistant**

→ **Write** `/home/garym/devel/sheafdb-workspace/uireg/go/idecmd/scaffold.go`

**21:38:28 · tool result**

```
File created successfully at: /home/garym/devel/sheafdb-workspace/uireg/go/idecmd/scaffold.go (file state is current in your context — no need to Read it back)
```

**21:38:33 · assistant**

→ **Bash** `grep -n "siteOver" /home/garym/devel/sheafdb-workspace/uireg/go/idecmd/*.go`

**21:38:33 · tool result**

```
/home/garym/devel/sheafdb-workspace/uireg/go/idecmd/build_test.go:92:	return siteOver(fstest.MapFS{}, clientTo(t, "http://127.0.0.1:8099"), nil)
/home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide_test.go:54:// holds them. The tests drive siteOver directly, so they do not
/home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide_test.go:85:		s   = siteOver(builtSite(), clientTo(t, "http://127.0.0.1:8099"), nil)
/home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide_test.go:113:		s   = siteOver(fsys, clientTo(t, "http://127.0.0.1:8099"), log.New(io.Discard, "", 0))
/home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide_test.go:130:		s   = siteOver(fstest.MapFS{}, clientTo(t, "https://reg.example:8448"), nil)
/home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide_test.go:163:	s = siteOver(fstest.MapFS{}, clientTo(t, reg.URL), nil)
/home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide_test.go:190:	s = siteOver(fstest.MapFS{}, clientTo(t, reg.URL), log.New(io.Discard, "", 0))
/home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide.go:257:		return siteOver(nil, cl, hostPackage, logger)
/home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide.go:259:	return siteOver(fsys, cl, hostP …
```

**21:38:41 · assistant**

→ **Bash** `cd /home/garym/devel/sheafdb-workspace/uireg/go/idecmd && sed -i 's/siteOver(builtSite(), clientTo(t, "http:\/\/127.0.0.1:8099"), nil)/siteOver(builtSite(), cli …`

**21:38:42 · tool result**

```
build_test.go:92:	return siteOver(fstest.MapFS{}, clientTo(t, "http://127.0.0.1:8099"), scaffold.DefaultHostPackage, nil)
ide_test.go:54:// holds them. The tests drive siteOver directly, so they do not
ide_test.go:85:		s   = siteOver(builtSite(), clientTo(t, "http://127.0.0.1:8099"), scaffold.DefaultHostPackage, nil)
ide_test.go:113:		s   = siteOver(fsys, clientTo(t, "http://127.0.0.1:8099"), scaffold.DefaultHostPackage, log.New(io.Discard, "", 0))
ide_test.go:130:		s   = siteOver(fstest.MapFS{}, clientTo(t, "https://reg.example:8448"), scaffold.DefaultHostPackage, nil)
ide_test.go:163:	s = siteOver(fstest.MapFS{}, clientTo(t, reg.URL), scaffold.DefaultHostPackage, nil)
ide_test.go:190:	s = siteOver(fstest.MapFS{}, clientTo(t, reg.URL), scaffold.DefaultHostPackage, log.New(io.Discard, "", 0))
```

**21:38:46 · assistant**

→ **Bash** `cd /home/garym/devel/sheafdb-workspace/uireg/go/idecmd && sed -n '1,20p' build_test.go`

**21:38:47 · tool result**

```
package idecmd

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"
	"testing/fstest"
	"time"
)

// tinySet is a virtual file set in the shape the page's Solid
```

**21:38:50 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/go/idecmd/build_test.go`

**21:38:50 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/go/idecmd/build_test.go has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:38:51 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide_test.go`

**21:38:52 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide_test.go has been updated successfully. (note: the file had been modified on disk since you last read it — the edit applied cleanly, but the file contains other changes not in your context. Read it before edits that depend on surrounding content.)
```

**21:39:12 · assistant**

→ **Write** `/home/garym/devel/sheafdb-workspace/uireg/go/idecmd/scaffold_test.go`

**21:39:12 · tool result**

```
File created successfully at: /home/garym/devel/sheafdb-workspace/uireg/go/idecmd/scaffold_test.go (file state is current in your context — no need to Read it back)
```

**21:39:15 · assistant**

→ **Bash** `cd /home/garym/devel/sheafdb-workspace/uireg/go && go test ./idecmd/... ./scaffold/... 2>&1 | tail -20`

**21:39:18 · tool result**

```
ok  	uireg/idecmd	0.246s
ok  	uireg/scaffold	0.025s
```

**21:39:27 · assistant**

Go side green. Now the web side. First the bundled sample ASTs — check the playground's ADL sources to copy.

**21:39:29 · assistant**

→ **Bash** `cat /home/garym/devel/sheafdb-workspace/uireg/web/playground/samples/adl/demo.adl /home/garym/devel/sheafdb-workspace/uireg/web/playground/samples/adl/ui_date.a …`

**21:39:29 · tool result**

```
// The wide sample: one struct that reaches a vector, a union, a
// Maybe, a default, a label annotation and a docstring, so the walk
// shows every shape it draws on one screen.
module demo {

import common.ui.FormLabel;
import sys.types.Maybe;

/// Where an order goes.
struct Address {
  @FormLabel "Street and number"
  String street;
  String city;
  String postcode = "3000";
};

/// One line of an order.
struct Line {
  String sku;
  /// How many of it.
  Word32 count = 1;
};

/// How the order travels.
union Dispatch {
  Void pickup;
  Address courier;
};

/// An order: the shapes the walk draws, in one type.
struct Order {
  String reference;
  Vector<Line> lines;
  Dispatch dispatch;
  Maybe<String> note;
};

};
// The type the datepicker example renders. example/datepicker/adl
// declares the same module, so a seeded registry answers this
// sample's type too.
module ui_date {

import common.ui.CustomRenderer;

/// Three numbers. The generic form is three boxes, and nobody reads
/// a month as 11; the datepicker draws a month instead.
@CustomRenderer "datepicker"
struct Date {
  Int32 year;
  Int32 month;
  Int32 day;
};

};
// The type the geoloc example renders. example/g …
```

**21:39:35 · assistant**

→ **Bash** `mkdir -p /home/garym/devel/sheafdb-workspace/uireg/web/ide/samples/adl/common && cp /home/garym/devel/sheafdb-workspace/uireg/web/playground/samples/adl/common/ …`

**21:39:35 · tool result**

```
/home/garym/devel/sheafdb-workspace/uireg/web/ide/samples:
adl

/home/garym/devel/sheafdb-workspace/uireg/web/ide/samples/adl:
common
demo.adl
ui_cust_comp.adl
ui_date.adl

/home/garym/devel/sheafdb-workspace/uireg/web/ide/samples/adl/common:
ui.adl
```

**21:39:38 · assistant**

Now the two ASTs the IDE needs that the playground does not have: the seed's `ui_hello` and the blank door's `ui_sample`.

**21:39:40 · assistant**

→ **Write** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/samples/adl/ui_hello.adl`

**21:39:40 · tool result**

```
File created successfully at: /home/garym/devel/sheafdb-workspace/uireg/web/ide/samples/adl/ui_hello.adl (file state is current in your context — no need to Read it back)
```

**21:39:43 · assistant**

→ **Write** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/samples/adl/ui_sample.adl`

**21:39:43 · tool result**

```
File created successfully at: /home/garym/devel/sheafdb-workspace/uireg/web/ide/samples/adl/ui_sample.adl (file state is current in your context — no need to Read it back)
```

**21:39:49 · assistant**

→ **Write** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/samples/generate.sh`

**21:39:49 · tool result**

```
File created successfully at: /home/garym/devel/sheafdb-workspace/uireg/web/ide/samples/generate.sh (file state is current in your context — no need to Read it back)
```

**21:39:52 · assistant**

→ **Bash** `cd /home/garym/devel/sheafdb-workspace/uireg/web/ide/samples && sh generate.sh && ls -la *.json`

**21:39:54 · tool result**

```
samples: wrote ui_hello-ast.json
samples: wrote ui_sample-ast.json
samples: wrote ui_cust_comp-ast.json
samples: wrote ui_date-ast.json
samples: wrote demo-ast.json
-rw-r--r-- 1 garym users 26712 Nov 28 21:39 demo-ast.json
-rw-r--r-- 1 garym users  7020 Nov 28 21:39 ui_cust_comp-ast.json
-rw-r--r-- 1 garym users  7600 Nov 28 21:39 ui_date-ast.json
-rw-r--r-- 1 garym users  6470 Nov 28 21:39 ui_hello-ast.json
-rw-r--r-- 1 garym users  7049 Nov 28 21:39 ui_sample-ast.json
```

**21:40:00 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/package.json`

**21:40:00 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/web/ide/package.json has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:40:03 · assistant**

→ **Bash** `cd /home/garym/devel/sheafdb-workspace/uireg/web && pnpm install --silent && echo ok`

**21:40:04 · tool result**

```
ok
```

**21:40:06 · assistant**

Now the shims and the import map.

**21:40:09 · assistant**

→ **Write** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/src/shims/solid-js.ts`

**21:40:09 · tool result**

```
File created successfully at: /home/garym/devel/sheafdb-workspace/uireg/web/ide/src/shims/solid-js.ts (file state is current in your context — no need to Read it back)
```

**21:40:10 · assistant**

→ **Write** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/src/shims/solid-js-web.ts`

**21:40:10 · tool result**

```
File created successfully at: /home/garym/devel/sheafdb-workspace/uireg/web/ide/src/shims/solid-js-web.ts (file state is current in your context — no need to Read it back)
```

**21:40:11 · assistant**

→ **Write** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/src/shims/solid-js-store.ts`

**21:40:11 · tool result**

```
File created successfully at: /home/garym/devel/sheafdb-workspace/uireg/web/ide/src/shims/solid-js-store.ts (file state is current in your context — no need to Read it back)
```

**21:40:21 · assistant**

→ **Write** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/vite.config.ts`

**21:40:21 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/web/ide/vite.config.ts has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:40:24 · assistant**

→ **Write** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/index.html`

**21:40:24 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/web/ide/index.html has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:40:32 · assistant**

Now the web/ide source modules. First `vfs.ts` gains a path-ordering helper for door-driven file sets.

**21:40:38 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/src/vfs.ts`

**21:40:38 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/web/ide/src/vfs.ts has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:41:14 · assistant**

→ **Write** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/src/doors.ts`

**21:41:14 · tool result**

```
File created successfully at: /home/garym/devel/sheafdb-workspace/uireg/web/ide/src/doors.ts (file state is current in your context — no need to Read it back)
```

**21:41:23 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/src/doors.ts`

**21:41:23 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/web/ide/src/doors.ts has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:41:32 · assistant**

Now the manifest model and pane.

**21:41:48 · assistant**

→ **Write** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/src/manifest.ts`

**21:41:48 · tool result**

```
File created successfully at: /home/garym/devel/sheafdb-workspace/uireg/web/ide/src/manifest.ts (file state is current in your context — no need to Read it back)
```

**21:42:01 · assistant**

→ **Write** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/src/ManifestPane.tsx`

**21:42:01 · tool result**

```
File created successfully at: /home/garym/devel/sheafdb-workspace/uireg/web/ide/src/ManifestPane.tsx (file state is current in your context — no need to Read it back)
```

**21:42:19 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/src/ManifestPane.tsx`

**21:42:19 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/web/ide/src/ManifestPane.tsx has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:42:30 · assistant**

Now the preview module — the loader chain over the built members plus the form assembly.

**21:43:00 · assistant**

→ **Write** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/src/preview.ts`

**21:43:00 · tool result**

```
File created successfully at: /home/garym/devel/sheafdb-workspace/uireg/web/ide/src/preview.ts (file state is current in your context — no need to Read it back)
```

**21:43:16 · assistant**

→ **Write** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/src/PreviewPane.tsx`

**21:43:16 · tool result**

```
File created successfully at: /home/garym/devel/sheafdb-workspace/uireg/web/ide/src/PreviewPane.tsx (file state is current in your context — no need to Read it back)
```

**21:43:21 · assistant**

→ **Bash** `sed -n '1,60p' /home/garym/devel/sheafdb-workspace/uireg/web/adl-ui/src/solid/AdlForm.tsx`

**21:43:21 · tool result**

```
// The form: the one component an application mounts.
//
// It owns the editing state. The editor derived from the type is
// pure -- `update` takes a state and gives a state -- so the whole
// of the form's reactivity is one signal here, and every input
// below reads a thunk of a slice of it.

import { Show, createEffect, createSignal, on, type JSX } from 'solid-js';
import type { OVEditor, Validated } from '../model/veditor';
import type { SolidElement } from './SolidFactory';
import styles from './adlui.module.css';

export interface AdlFormProps<T> {
  /** The editor, from `createVEditor` or `createVEditorFor`. */
  veditor: OVEditor<T, SolidElement>;

  /** The value the form opens on. Absent means the empty form. */
  value?: T;

  /** Called whenever the state changes, with the value or the errors. */
  onChange?: (v: Validated<T>) => void;
}

/**
 * A form over one ADL type.
 *
 * Changing `veditor` rebuilds the form: a different type is a
 * different set of inputs, and nothing of the old state belongs to
 * the new type.
 */
export function AdlForm<T>(props: AdlFormProps<T>): JSX.Element {
  return (
    <Show when={props.veditor} keyed>
      {(veditor) => <FormBody ved …
```

**21:43:24 · assistant**

Now TypePicker gains the manifest's rendered types as extra choices.

**21:43:34 · assistant**

→ **Write** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/src/TypePicker.tsx`

**21:43:34 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/web/ide/src/TypePicker.tsx has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:43:44 · assistant**

Now the Editor learns to follow an outside change to the file set (a door opening, a manifest-pane edit).

**21:43:49 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/src/Editor.tsx`

**21:43:49 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/web/ide/src/Editor.tsx has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:44:19 · assistant**

Now the App rework — the four panes, the doors, the preview loop.

**21:44:58 · assistant**

→ **Write** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/src/App.tsx`

**21:44:59 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/web/ide/src/App.tsx has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:45:06 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/src/App.tsx`

**21:45:06 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/web/ide/src/App.tsx has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:45:10 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/src/App.tsx`

**21:45:10 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/web/ide/src/App.tsx has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:45:12 · assistant**

Now the CSS additions for the new panes and doors.

**21:45:15 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/src/ide.module.css`

**21:45:15 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/web/ide/src/ide.module.css has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:45:21 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/src/ide.module.css`

**21:45:21 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/web/ide/src/ide.module.css has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:45:26 · assistant**

→ **Bash** `grep -rn "theme.css\|adlui.module" /home/garym/devel/sheafdb-workspace/uireg/web/playground/src /home/garym/devel/sheafdb-workspace/uireg/web/playground/index.h …`

**21:45:30 · tool result**

```
Scope: all 4 workspace projects
✓ Lockfile at ../pnpm-lock.yaml passes supply-chain policies (verified 5m ago)
Done in 108ms using pnpm v12.9.0
$ tsc --noEmit -p tsconfig.json
```

**21:45:36 · assistant**

Typecheck passes. Now run the existing web/ide tests to see what the rework broke.

**21:45:37 · assistant**

→ **Bash** `cd /home/garym/devel/sheafdb-workspace/uireg/web/ide && pnpm test 2>&1 | tail -40`

**21:45:41 · tool result**

```
Scope: all 4 workspace projects
✓ Lockfile at ../pnpm-lock.yaml passes supply-chain policies (verified 5m ago)
Done in 122ms using pnpm v12.9.0
$ vitest run

 RUN  v4.1.12 /home/garym/devel/sheafdb-workspace/uireg/web/ide

 ❯ |ide| test/app.test.tsx (0 test)

⎯⎯⎯⎯⎯⎯ Failed Suites 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  |ide| test/app.test.tsx [ test/app.test.tsx ]
Error: Denied ID /home/garym/devel/sheafdb-workspace/uireg/example/datepicker/src/index.tsx?raw
  File: /home/garym/devel/sheafdb-workspace/uireg/example/datepicker/src/index.tsx?raw
 ❯ loadAndTransform ../node_modules/.pnpm/vite@7.3.8_@types+node@26.6.11/node_modules/vite/dist/node/chunks/config.js:22864:33
 ❯ doTransform ../node_modules/.pnpm/vite@7.3.8_@types+node@26.6.11/node_modules/vite/dist/node/chunks/config.js:22841:17
 ❯ fetchModule ../node_modules/.pnpm/vite@7.3.8_@types+node@26.6.11/node_modules/vite/dist/node/chunks/config.js:34243:15

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed | 4 passed (5)
      Tests  23 passed (23)
   Start at  21:45:39
   Duration  2.28s (transform 2.08s, setup 154ms, import 2.33s, tests 914ms, environment 2.33s …
```

**21:45:48 · assistant**

Vite's fs allowlist blocks the example sources in tests. Extend it in vitest.config.ts.

**21:45:52 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/vitest.config.ts`

**21:45:52 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/web/ide/vitest.config.ts has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:45:55 · assistant**

→ **Bash** `cd /home/garym/devel/sheafdb-workspace/uireg/web/ide && pnpm test 2>&1 | tail -60`

**21:46:02 · tool result**

```
[33mclass[39m=[32m"cm-announced"[39m
                  [36m/>[39m
                  [36m<div[39m
                    [33mclass[39m=[32m"cm-scroller"[39m
                    [33mtabindex[39m=[32m"-1"[39m
                  [36m>[39m
                    [36m<div[39m
                      [33maria-hidden[39m=[32m"true"[39m
                      [33mclass[39m=[32m"cm-gutters cm-gutters-before"[39m
                      [33mstyle[39m=[32m"min-height: 602px; position: sticky;"[39m
                    [36m>[39m
                      [36m<div[39m
                        [33mclass[39m=[32m"cm-gutter cm-lineNumbers"[39m
                      [36m>[39m
                        [36m<div[39m
                          [33mclass[39m=[32m"cm-gutterElement"[39m
                          [33mstyle[39m=[32m"height: 0px; visibility: hidden; pointer-events: none;"[39m
                        [36m>[39m
                          [0m99[0m
                        [36m</div>[39m
                        [36m<div[39m
                          [33mclass[39m=[32m"cm-gutterElement cm-activeLineGutter"[39m
                          [33mstyle[39m=[32 …
```

**21:46:37 · assistant**

Expected failures — those tests assert the phase-2 shell. First, patch test/setup.ts for WebCrypto (the preview's digest needs `crypto.subtle`, which jsdom lacks).

**21:46:41 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/test/setup.ts`

**21:46:41 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/web/ide/test/setup.ts has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:47:07 · assistant**

→ **Write** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/test/doors.test.ts`

**21:47:07 · tool result**

```
File created successfully at: /home/garym/devel/sheafdb-workspace/uireg/web/ide/test/doors.test.ts (file state is current in your context — no need to Read it back)
```

**21:47:11 · assistant**

→ **Bash** `grep -n "HOST_API" /home/garym/devel/sheafdb-workspace/uireg/web/adl-ui/src/model/host.ts | head -5`

**21:47:11 · tool result**

```
20:// reason to raise `HOST_API`. Adding a member is not: an older
46:export const HOST_API = '1';
58:   * loader compares it with `HOST_API`.
94:  /** The contract this host implements, as `HOST_API`. */
141:    api: HOST_API,
```

**21:47:31 · assistant**

→ **Write** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/test/preview.test.ts`

**21:47:31 · tool result**

```
File created successfully at: /home/garym/devel/sheafdb-workspace/uireg/web/ide/test/preview.test.ts (file state is current in your context — no need to Read it back)
```

**21:47:37 · assistant**

Now rework app.test.tsx for the four panes and add the fork→edit→preview flow.

**21:48:27 · assistant**

→ **Write** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/test/app.test.tsx`

**21:48:27 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/web/ide/test/app.test.tsx has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:49:01 · assistant**

→ **Bash** `cd /home/garym/devel/sheafdb-workspace/uireg/web/ide && pnpm test 2>&1 | tail -50`

**21:49:09 · tool result**

```
Scope: all 4 workspace projects
✓ Lockfile at ../pnpm-lock.yaml passes supply-chain policies (verified 8m ago)
Done in 93ms using pnpm v12.9.0
$ vitest run

 RUN  v4.1.12 /home/garym/devel/sheafdb-workspace/uireg/web/ide

 ❯ |ide| test/app.test.tsx (14 tests | 1 failed) 4159ms
     × offers the draft's renders first, then the bound types 71ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  |ide| test/app.test.tsx > the builder page > offers the draft's renders first, then the bound types
AssertionError: expected [ 'ui_hello.Hello' ] to deeply equal [ 'ui_hello.Hello', …(2) ]

- Expected
+ Received

  [
    "ui_hello.Hello",
-   "ui_cust_comp.Geoloc",
-   "ui_date.Date",
  ]

 ❯ test/app.test.tsx:130:49
    128|     const el = select as unknown as HTMLSelectElement;
    129|     // The seed's manifest renders ui_hello.Hello; the bound follow.
    130|     expect([...el.options].map((o) => o.value)).toEqual([
       |                                                 ^
    131|       'ui_hello.Hello',
    132|       'ui_cust_comp.Geoloc',

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed | 6 passed (7) …
```

**21:49:13 · assistant**

One race in a test — the select appears from the extras before the bindings resolve. Wait for all three options.

**21:49:19 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/web/ide/test/app.test.tsx`

**21:49:19 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/web/ide/test/app.test.tsx has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:49:22 · assistant**

→ **Bash** `cd /home/garym/devel/sheafdb-workspace/uireg/web/ide && pnpm test 2>&1 | tail -12`

**21:49:30 · tool result**

```
✓ Lockfile at ../pnpm-lock.yaml passes supply-chain policies (verified 9m ago)
Done in 95ms using pnpm v12.9.0
$ vitest run

 RUN  v4.1.12 /home/garym/devel/sheafdb-workspace/uireg/web/ide


 Test Files  7 passed (7)
      Tests  60 passed (60)
   Start at  21:49:24
   Duration  6.06s (transform 3.93s, setup 418ms, import 5.83s, tests 5.08s, environment 3.45s)
```

**21:49:35 · assistant**

All 60 web/ide tests pass. Now the full gates and the page build.

**21:49:36 · assistant**

→ **Bash** `task test 2>&1 | tail -8`

**21:49:37 · assistant**

→ **Bash** `task web:typecheck 2>&1 | tail -8`

**21:49:39 · tool result**

```
ok  	uireg/registry	(cached)
ok  	uireg/registry/upstream	(cached)
ok  	uireg/scaffold	(cached)
ok  	uireg/seed	(cached)
ok  	uireg/servecmd	0.143s
ok  	uireg/server	(cached)
ok  	uireg/store	(cached)
task: [test] go vet ./...
```

**21:49:47 · tool result**

```
adl-runtime typecheck$ tsc --noEmit -p tsconfig.json
adl-runtime typecheck: Done
adl-ui typecheck$ tsc --noEmit -p tsconfig.json
adl-ui typecheck: Done
ide typecheck$ tsc --noEmit -p tsconfig.json
playground typecheck$ tsc --noEmit -p tsconfig.json
playground typecheck: Done
ide typecheck: Done
```

**21:49:50 · assistant**

→ **Bash** `task web:test 2>&1 | tail -12`

**21:49:51 · assistant**

→ **Bash** `cd /home/garym/devel/sheafdb-workspace/uireg/web/ide && pnpm build 2>&1 | tail -25`

**21:50:01 · tool result**

```
playground test:       Tests  44 passed | 3 skipped (47)
playground test:    Start at  21:49:54
playground test:    Duration  2.01s (transform 2.16s, setup 0ms, import 3.20s, tests 380ms, environment 2.54s)
playground test: 
playground test: Done
ide test: 
ide test:  Test Files  7 passed (7)
ide test:       Tests  60 passed (60)
ide test:    Start at  21:49:54
ide test:    Duration  6.26s (transform 4.11s, setup 488ms, import 5.91s, tests 5.18s, environment 3.44s)
ide test: 
ide test: Done
```

**21:50:16 · tool result**

```
Scope: all 4 workspace projects
✓ Lockfile at ../pnpm-lock.yaml passes supply-chain policies (verified 9m ago)
Done in 112ms using pnpm v12.9.0
$ vite build
vite v7.3.8 building client environment for production...
transforming...
[plugin vite:resolve] Module "assert" has been externalized for browser compatibility, imported by "/home/garym/devel/sheafdb-workspace/uireg/web/node_modules/.pnpm/@babel+helper-module-imports@7.18.6/node_modules/@babel/helper-module-imports/lib/import-injector.js". See https://vite.dev/guide/troubleshooting.html#module-externalized-for-browser-compatibility for more details.
[plugin vite:resolve] Module "assert" has been externalized for browser compatibility, imported by "/home/garym/devel/sheafdb-workspace/uireg/web/node_modules/.pnpm/@babel+helper-module-imports@7.18.6/node_modules/@babel/helper-module-imports/lib/import-builder.js". See https://vite.dev/guide/troubleshooting.html#module-externalized-for-browser-compatibility for more details.
✓ 327 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                        1.20 kB │ gzip:   0.53 kB
dist/assets/index-1Qubm2yE.css         5.84 kB │ gzip:   1.75 kB
di …
```

**21:50:27 · assistant**

→ **Bash** `cd /home/garym/devel/sheafdb-workspace/uireg/web/ide/dist && head -c 400 shims/solid-js.js; echo; grep -o 'from"[^"]*"' assets/index-*.js | sort -u | head; echo …`

**21:50:28 · tool result**

```
let et=1,we=!1,be=!1,X=[],$=null,xe=null,tt=5,he=0,nt=300,Pe=0,ye=null,re=null;const rt=1073741823;function st(){const e=new MessageChannel,n=e.port1,r=e.port2;if(typeof n.unref=="function"&&n.unref(),typeof r.unref=="function"&&r.unref(),ye=()=>r.postMessage(null),n.onmessage=()=>{if(re!==null){const t=performance.now();he=t+tt,Pe=t+nt;try{re(t)?r.postMessage(null):re=null}catch(s){throw r.postMe
from","
from":g.moduleKeyword,"
from"../shims/solid-js.js"
from"../shims/solid-js-store.js"
from"../shims/solid-js-web.js"
---
```

**21:50:34 · assistant**

The page and the shims share one Solid — the index chunk imports from `../shims/solid-js.js`. Now stage the embedded page so a hand pass is one command away.

**21:50:36 · assistant**

→ **Bash** `task ide:site 2>&1 | tail -3 && cd go && go build ./... && echo build-ok`

**21:50:55 · tool result**

```
task: [ide:site] echo "ide:site: the page is in go/idecmd/site/page; the build task puts it in the binary"

ide:site: the page is in go/idecmd/site/page; the build task puts it in the binary
build-ok
```

**21:51:00 · assistant**

Quick smoke of the served routes with the embedded page.

**21:51:04 · assistant**

→ **Bash** `cd /home/garym/devel/sheafdb-workspace/uireg/go && (go run ./cmd/uireg-ide --addr 127.0.0.1:8131 &>/tmp/ide.log & echo $! >/tmp/ide.pid) && sleep 3 && curl -s - …`

**21:51:08 · tool result**

```
Exit code 144
page 200
{"name":"ui_sample.Sample","files":{"adl/ui_sample.adl":"// The types this component draws. The registry stores this file and\n// serves it, and never compiles it: the page compiles it beside the\n// 
bad name 400
```

**21:51:24 · assistant**

Routes answer correctly. Now the docs: plan tick, 010 PRD status line, 002 annotations.

**21:51:34 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/docs/features/010-ide-mcp/plan.md`

**21:51:34 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/docs/features/010-ide-mcp/plan.md has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:51:40 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/docs/features/010-ide-mcp/prd.md`

**21:51:40 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/docs/features/010-ide-mcp/prd.md has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:51:43 · assistant**

Now the 002 annotations.

**21:51:46 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/docs/features/002-component-builder/prd.md`

**21:51:46 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/docs/features/002-component-builder/prd.md has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:51:49 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/docs/features/002-component-builder/prd.md`

**21:51:49 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/docs/features/002-component-builder/prd.md has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:51:56 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/docs/features/002-component-builder/prd.md`

**21:51:56 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/docs/features/002-component-builder/prd.md has been updated successfully. (file state is current in your context — no need to Read it back)
```

**21:52:07 · assistant**

Final gate runs across the board.

**21:52:09 · assistant**

→ **Bash** `task test 2>&1 | grep -E "FAIL|ok  |vet" | tail -25`

**21:52:10 · assistant**

→ **Bash** `task web:typecheck 2>&1 | tail -4 && task web:test 2>&1 | grep -E "Test Files|Tests " | tail -8`

**21:52:12 · tool result**

```
ok  	uireg/client	(cached)
ok  	uireg/cmd/uireg	(cached)
ok  	uireg/cmd/uireg-registry	(cached)
ok  	uireg/feedback	(cached)
ok  	uireg/feedbackcmd	(cached)
ok  	uireg/fetch	(cached)
ok  	uireg/idecmd	0.279s
ok  	uireg/keys	(cached)
ok  	uireg/pack	(cached)
ok  	uireg/playgroundcmd	(cached)
ok  	uireg/registry	(cached)
ok  	uireg/registry/upstream	(cached)
ok  	uireg/scaffold	(cached)
ok  	uireg/seed	(cached)
ok  	uireg/servecmd	(cached)
ok  	uireg/server	(cached)
ok  	uireg/store	(cached)
task: [test] go vet ./...
```

**21:52:30 · tool result**

```
ide typecheck$ tsc --noEmit -p tsconfig.json
playground typecheck$ tsc --noEmit -p tsconfig.json
playground typecheck: Done
ide typecheck: Done
adl-ui test:  Test Files  5 passed (5)
adl-ui test:       Tests  82 passed | 1 skipped (83)
playground test:  Test Files  4 passed | 1 skipped (5)
playground test:       Tests  44 passed | 3 skipped (47)
ide test:  Test Files  7 passed (7)
ide test:       Tests  60 passed (60)
```

**21:52:35 · assistant**

→ **Bash** `git grep -n -i -E 'sheafdb|mcomp|mstate|mproj|stagecraft' -- . | grep -v '.prompts/' | head; echo "grep done"; git status --short | grep -v '.prompts' | head -4 …`

**21:52:35 · tool result**

```
README.md:214:`valueFromState` says which box and what the bound is; it does not
README.md:1198:host's value pane shows what the component's `valueFromState`
docs/tutorial.md:256:      valueFromState: (s) => { /* each channel, then the errors */ },
example/datepicker/src/index.tsx:209:    // and the month's own length is checked in valueFromState: a
example/datepicker/src/index.tsx:226:      valueFromState: (state) => {
example/datepicker/test/component.test.tsx:121:    expect(editor.valueFromState(state)).toEqual({
example/datepicker/test/component.test.tsx:134:    const got = editor.valueFromState(state);
example/datepicker/test/component.test.tsx:147:    const got = editor.valueFromState(state);
example/datepicker/test/component.test.tsx:152:    expect(editor.valueFromState(ok).isValid).toBe(true);
example/datepicker/test/component.test.tsx:159:    expect(editor.valueFromState(state)).toEqual({
grep done
 M docs/features/002-component-builder/prd.md
 M docs/features/010-ide-mcp/plan.md
 M docs/features/010-ide-mcp/prd.md
 M go/idecmd/build_test.go
 M go/idecmd/ide.go
 M go/idecmd/ide_test.go
 M go/scaffold/scaffold.go
 M web/ide/index.html
 M web/ide/package.json
 M web/ide/src/ …
```

**21:53:08 · assistant**

Phase 3 is done: all gates green, plan ticked, nothing staged or committed. Branch verified as `010-ide-mcp`.

## What landed

**The decision you asked me to make (fork door).** A published package carries only built members — `manifest.json`, `component.js`, `component.css`, `adl/*.adl` (`go/pack/pack.go`); no `src/` travels. So the fork door forks the **bundled example sources** shipped with the page (datepicker, geoloc), imported `?raw` at build time from `example/`. The plan bullet and 002's annotated tick record the cut.

**Go** (`task test` + vet green):
- `go/scaffold/scaffold.go` — new `Sample(Params)` renders the editable four in memory; `render` split into `renderBytes` so `uireg new` and the route share one template path.
- `go/idecmd/scaffold.go` (new) — `GET /v1/scaffold.json`: the blank door, default name `ui_sample.Sample`, `?name=` override, bad name = 400 via the registry's own check.
- `go/idecmd/ide.go` — `--host-package` flag landed (env `UIREG_HOST_PACKAGE`), threaded into the site; route registered.
- `go/idecmd/scaffold_test.go` (new) — four members, name override, 400, host-package in the rendered source. Test call sites updated.

**Web** (`task web:typecheck`, `task web:test` green; ide 60/60):
- `web/ide/src/App.tsx` — the four panes of 002 §1: editor (+ doors row, drop target), preview, manifest-as-a-form, build output (status, errors, sizes, hashes). Door open replaces the set (`reconcile`), resets tabs/pick/preview, arms the build.
- `web/ide/src/doors.ts` (new) — blank (service route), fork (bundled sources), paste (`fileSetFromEntries` pure half + `webkitGetAsEntry` traversal; keeps `src/` sources, `adl/`, `uireg.json`; strips the dropped dir name).
- `web/ide/src/preview.ts` (new) — the standard loader on the IDE's origin: SHA-256 digest check kept, blob import (injectable), styles replaced per build, contract checks (`default` export, `veditor`, `api === HOST_API`), then the picked type's form via `CustomRegistry`/`solidFactory`/`makeHost` — the playground's path. `web/ide/src/PreviewPane.tsx` draws it; a failed build keeps the last good form marked stale.
- `web/ide/samples/` (new) — compiled ADL ASTs the preview draws from (`ui_hello`, `ui_sample`, `ui_date`, `ui_cust_comp`, `demo`; `generate.sh` + committed JSON, playground pattern). The page has no ADL compiler, so a type outside them gets a named `no-ast` state.
- `web/ide/src/manifest.ts` + `ManifestPane.tsx` (new) — `uireg.json` as a form; edits rewrite the whole text (unknown keys like `"//"` survive); unparsable text points at the editor instead of overwriting.
- `web/ide/src/TypePicker.tsx` — the draft's own `renders` listed before the bound types; `Editor.tsx` now follows outside file-set changes (doors, manifest pane) without caret churn; `vfs.ts` gained `pathsOf` tab ordering; shims + import map (`index.html`, `vite.config.ts`, `src/shims/`) so one Solid serves page and preview — verified the built index chunk imports `../shims/solid-js.js`.
- Tests: `test/doors.test.ts`, `test/preview.test.ts` (digest refusal imports nothing, api refusal, no-ast, styles), reworked `test/app.test.tsx` with the full loop.

## Automation vs the hand pass
`app.test.tsx` runs fork→build→preview→edit→preview-follows with the **real** transform, debounce, and digest check against a stubbed build route answering true hashes; the blob import is injected (jsdom cannot import a blob URL). Done-when ticked `[x]` with the note: **the browser hand pass remains** for the blob import and the import map themselves (`task ide:site` has run; `go run ./cmd/uireg-ide` against `task serve` is the pass). Routes smoke-tested over the real embed: page 200, scaffold 200/400.

## Decisions to review
1. Fork door forks bundled sources, not a registry fetch (no source in packages) — annotated in 002.
2. Preview reloads per build (value state resets); 002's swap-in-place end stays open.
3. 002's page lives on the IDE service, not `/builder/` of the registry binary — 002's status paragraph now says so; its "where the builder lives" tick left untouched for you.
4. Picker = manifest renders first, then bound types (the seed/blank would otherwise preview nothing).
5. `web/ide/samples/` restates three ADL files (playground, seed, scaffold template) — small, commented drift risk.

## Deferred
Draft store, publish/bind flow (phase 4); binding refresh after publish; AGENTS/README rows for the new routes (phase 7).

Docs: plan phase 3 ticked, 010 PRD status line added, 002 ticks annotated "(built in the 010 run)" and its status paragraph updated — the draft-store tick untouched. Everything is in the working tree, nothing staged.
