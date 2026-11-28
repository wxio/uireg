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
- [~] 001's Solid-transform open (its section 3.2) is settled inside
      phase 2, in its order to try — done 2026-11-28, on the first
      rung. Tests-in-the-loop is still open; it is settled before
      phase 4 ships a publish door.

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

- [ ] The four panes of 002 section 1; the three doors of its
      section 2.
- [ ] The preview: debounced build, the standard loader, the picked
      type — 002 section 3, on the IDE's origin.

**Done when**

- [ ] A hand pass: fork the bundled example, edit, see the preview
      follow.

## Phase 4 — the drafts and the publish flow [002, prd 2]

- [ ] The draft store under `--root`: one directory per draft, the
      file set plus the last build.
- [ ] The routes: CRUD, build, artifacts. Last-write-wins with a
      change counter, PRD section 2.
- [ ] Publish and bind through the service's client — the existing
      `/v1/` routes, 002 section 5 — as one explicit operation.
- [ ] 002's question 2 answered there: fork-edit-publish round-trips
      byte-stably.

**Done when**

- [ ] Tests over the draft routes; the round-trip proven on the two
      bundled components.

## Phase 5 — the agent surface [003]

- [ ] The routes of 003 section 2 over the drafts: files, build,
      errors, render, checks, context, the served rules.
- [ ] The release operation apart, denied by default.

**Done when**

- [ ] 003's question 1 is attempted and recorded there: an
      off-the-shelf harness takes the blank to publishable, and what
      it lacked is listed.

## Phase 6 — the MCP transport [prd 3]

- [ ] `/mcp`, streamable HTTP, each tool one route's handler
      in-process.
- [ ] The cost recorded: 003's question 3, bytes and dependencies.

**Done when**

- [ ] An MCP client lists the tools, edits a draft, builds, and is
      refused release by default.

## Phase 7 — the close

- [ ] The security lines of PRD section 4 land in README.md's list.
- [ ] `docs/overview.md`, `README.md`, `AGENTS.md`: the service and
      the `web/ide` rows.
- [ ] The feature's line in `docs/features/README.md` is still right.

## Not in any phase

- Auth; a sandbox; an embedded agent loop.
- stdio MCP: the door opens when a harness needs it.
- Moving 002's draft tick: with the user, when phase 4's evidence is
  in.
