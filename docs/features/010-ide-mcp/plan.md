# The IDE and the MCP server: implementation plan

The checklist for [prd.md](prd.md). A bullet is ticked in the commit
that lands it. Each phase names the PRD that argues it: 001, 002 and
003 hold the arguments; this plan holds their work.

## Legend

- `[ ]` not started
- `[~]` in progress — the bullet says what is missing
- `[x]` done and tested

## Before starting

- [x] Read 001, 002 and 003 whole: their decisions are this plan's
      inputs, and two of 001's are open. Read whole 2026-11-28, before
      phase 1; their ticks stand as written.
- [x] 001's Solid-transform open (its section 3.2) is settled inside
      phase 2, in its order to try — done 2026-11-28, on the first
      rung. Tests-in-the-loop settled 2026-11-28, in phase 5, one
      phase after the door it was to precede: no test runner in the
      edit loop; the checks route and the preview carry the contract.
      001's tick holds the reasons, marked "(settled in the 010 run;
      review)".

## Phase 1 — the skeleton [prd 1]

- [x] `go/cmd/uireg-ide`: flags, the loopback refusal, the embedded
      page shell from `web/ide`, the registry client wired.
      `go/idecmd` is the package; `--host-package` waits for the
      phase that scaffolds the blank door.
- [x] The type picker reads the registry's bindings, so the page
      knows what a component could answer. The page asks the
      service's own `GET /v1/bindings.json`, which reads through the
      registry client — the page never asks the registry (prd 4).

**Done when**

- [x] `task test` and the web checks pass; the shell serves and names
      its registry.

## Phase 2 — the harness [001]

- [x] The editor: CodeMirror 6 over the virtual file set, 001
      sections 2 and 5. `web/ide/src/Editor.tsx`: file tabs, one
      file in the view, the build's errors as squiggles.
- [x] `POST /v1/build`: esbuild in Go, 001 section 3; the Solid
      transform settled in 001's order to try, and 001's tick moved
      with the evidence. The first rung held: `@babel/standalone`
      plus `babel-preset-solid` in the page, esbuild in the binary.
- [x] The error shape: file, line, column, message — one shape for
      the squiggles and for 003's agent. Both counts 1-based;
      `go/idecmd/build.go` and `web/ide/src/build.ts` each hold it.
- [x] 001's questions 1 and 2 answered and recorded there:
      byte-stable output, and the loop's cost in milliseconds.

**Done when**

- [x] The bundled example builds byte-stably through the route;
      `task test` passes. Both bundled examples, as transformed
      fixtures under `go/idecmd/testdata/build/`, with a drift gate
      in `web/ide/test/fixture.test.ts`.

## Phase 3 — the builder page [002]

- [x] The four panes of 002 section 1; the three doors of its
      section 2. Panes: editor, preview, manifest-as-a-form, build
      output. Doors: blank is `GET /v1/scaffold.json`, the scaffold's
      templates rendered server-side (`--host-package` landed with
      it); paste is a directory dropped on the editor pane. **The
      fork door forks the bundled example sources shipped with the
      page**: a published package carries built members —
      component.js, the ADL, the manifest — and no `src/`, so there
      is no source to fetch back from the registry. The day a
      package carries source, the door reads the registry instead.
- [x] The preview: debounced build, the standard loader, the picked
      type — 002 section 3, on the IDE's origin. The hash check
      kept, a blob import, one Solid through the import map
      (`web/ide` carries the playground's shim entries). The picker
      lists the draft's own renders first, then the bound types. A
      failed build keeps the last good form, marked stale. The pane
      reloads per build; 002's swap-in-place end stays open. The
      preview draws a type whose compiled AST ships with the page
      (`web/ide/samples/`) — the page has no ADL compiler — and says
      so for any other type.

**Done when**

- [x] A hand pass: fork the bundled example, edit, see the preview
      follow. Automated at the logic level in
      `web/ide/test/app.test.tsx`: fork the bundled datepicker, the
      real transform and debounce run, the stubbed build route
      answers true hashes, the digest is checked, and an edit moves
      the preview to the next build — with the blob import injected,
      because jsdom cannot import a blob URL. (The browser hand pass
      remains: the blob import and the import map themselves.)

## Phase 4 — the drafts and the publish flow [002, prd 2]

- [x] The draft store under `--root`: one directory per draft, the
      file set plus the last build. Landed 2026-11-28, as plain files
      in `uireg pack`'s own layout — the set, `dist/`, `draft.json` —
      so a draft is inspectable with ls and packs unchanged. `--root`
      defaults to `./drafts`, made by the first write.
- [x] The routes: CRUD, build, artifacts. Last-write-wins with a
      change counter, PRD section 2: a write carries the counter it
      read, always wins, and is told `stale: true` where it raced.
      The draft's build route persists the result under `dist/`.
- [x] Publish and bind through the service's client — the existing
      `/v1/` routes, 002 section 5 — as one explicit operation.
      `POST /v1/drafts/{id}/publish` packs the draft with go/pack,
      posts it, and binds the bare key per rendered type, as `uireg
      publish` does. The page's publish button walks save → build →
      publish and names what landed.
- [x] 002's question 2 answered there: fork-edit-publish round-trips
      byte-stably. Recorded in 002's PRD, 2026-11-28.

**Done when**

- [x] Tests over the draft routes; the round-trip proven on the two
      bundled components. `go/idecmd/drafts_test.go` holds the CRUD,
      the counter conflict, the build persistence and the artifacts;
      `go/idecmd/publish_test.go` proves the round trip against a
      real registry over httptest; `web/ide/test/drafts.test.ts`
      drives the page's flow.

## Phase 5 — the agent surface [003]

- [x] The routes of 003 section 2 over the drafts: files, build,
      errors, render, checks, context, the served rules. Landed
      2026-11-28 in `go/idecmd/agent.go`; files, build and artifacts
      were phase 4's routes already. The open shapes chosen small,
      noted in 003 section 2 "As built": errors is the last build's
      list in 001's one shape; render answers the declared renders
      and the build's state with `dom: null` — the binary runs no JS;
      checks is the static contract — manifest, api, build, a veditor
      text check, a pack rehearsal — and no test runner, per 001's
      settled tick; context is `/v1/context.json`; the rules are the
      scaffold's AGENTS.md at `/v1/rules.md`.
- [x] The release operation apart, denied by default.
      `POST /v1/drafts/{id}/release` answers 403 before it looks the
      draft up, unless the service runs with `--allow-release`. The
      page's publish door does not read the flag. The denial is
      tested both ways in `go/idecmd/agent_test.go`.

**Done when**

- [x] 003's question 1 is attempted and recorded there: an
      off-the-shelf harness takes the blank to publishable, and what
      it lacked is listed. Attempted 2026-11-28, scripted and not
      model-driven — `TestAgentScriptedHarness` plays the harness
      over the real routes — and recorded under 003's question 1,
      with the lacks listed: a Solid transform, a render signal with
      a DOM, test execution.

## Phase 6 — the MCP transport [prd 3]

- [x] `/mcp`, streamable HTTP, each tool one route's handler
      in-process. Landed 2026-11-28 in `go/idecmd/mcp.go`, over the
      official Go SDK (`modelcontextprotocol/go-sdk` v1.8.0): eleven
      tools — the agent surface, plus the separated release — each
      tool the route's own handler, called through an in-process
      recorder. The release tool reads the same `--allow-release`
      gate the route reads, because it is the route.
- [x] The cost recorded: 003's question 3, bytes and dependencies.
      Recorded 2026-11-28 under that question: +3,142,283 bytes
      (+12.3%), one direct module and six new indirect ones.

**Done when**

- [x] An MCP client lists the tools, edits a draft, builds, and is
      refused release by default. Proven in `go/idecmd/mcp_test.go`,
      with the SDK's own client over the streamable HTTP transport
      against httptest: the eleven tools listed, create from the
      scaffold's blank, write, build, errors clean — release refused
      without the flag, and with it, landed in a real registry.

## Phase 7 — the close

- [x] The security lines of PRD section 4 land in README.md's list.
      Landed 2026-11-28: four lines under "This is not a sandbox",
      one per hole of section 4.
- [x] `docs/overview.md`, `README.md`, `AGENTS.md`: the service and
      the `web/ide` rows. Landed 2026-11-28: the fourth assembly
      beside the other three in all three pages; `go/cmd` holds five
      mains; `web/` holds four packages, two of them pages.
- [x] The feature's line in `docs/features/README.md` is still right.
      Checked 2026-11-28; the status paragraph now counts 010 among
      the built, and 001 to 003 built as its phases.

## Not in any phase

- Auth; a sandbox; an embedded agent loop.
- stdio MCP: the door opens when a harness needs it.
- Moving 002's draft tick: phase 4's evidence is in, and the tick
  still moves with the user, not with this plan.
