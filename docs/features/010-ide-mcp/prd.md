# 010-ide-mcp: the web IDE, and the MCP server

This feature specifies **the IDE service**: a web-based place to
develop a component end to end — files, build, preview, publish — and
**an MCP server over the same operations**, so an agent develops a
component through the tools a person uses through the page.

**It stands on three features that predate the breakup**, and is
their service: [001](../001-embed-coding-harness/prd.md) chose the
editor and the build that run inside the app,
[002](../002-component-builder/prd.md) is the builder page over them,
and [003](../003-agent-harness/prd.md) is the agent's tool surface.
This feature packages the three as one service of its own — beside
the registry service ([007](../007-registry-service/prd.md)) and the
playground ([008](../008-playground/prd.md)) — and adds the MCP
transport over 003's tools. Their arguments are settled there, not
here; their work lands here, as this plan's phases.

**Status.** Reserved 2026-11-27, as a stub, in the breakup of the
proof-of-concept host; the PRD and [plan.md](plan.md) written later
the same day. The implementation
order is 005, then 009, then the host repository's embedding work;
this service follows on demand. Phase 1 (the skeleton) landed
2026-11-28: `uireg-ide` serves the embedded shell from `web/ide`,
names its registry, and answers the binding table through its own
client. Phase 2 (the harness) landed 2026-11-28: the CodeMirror
editor over the virtual file set, `POST /v1/build` over esbuild in
the binary, the one error shape, and 001's questions 1 and 2
answered in its PRD. Phase 3 (the builder page) landed 2026-11-28:
002's four panes and three doors — the fork door forks the bundled
example sources, because a published package carries built members
and no `src/` — and the preview over the standard loader on the
IDE's origin, the last good build kept through a failed one. Phase 4
(the drafts and the publish flow) landed 2026-11-28: the draft store
under `--root` (`./drafts` by default), one directory per draft as
plain files in the pack's own layout, with the change counter of
section 2; the draft routes — CRUD, build with the result persisted,
artifacts; and `POST /v1/drafts/{id}/publish`, which packs the draft
with go/pack and publishes and binds through the service's client,
with the page's publish button over it. 002's question 2 is answered
there: fork-edit-publish round-trips byte-stably on both bundled
components. Phase 5 (the agent surface) landed 2026-11-28: the routes
of 003 section 2 over the drafts — errors, render, checks,
`/v1/context.json`, the served rules at `/v1/rules.md` — and the
release operation apart as `POST /v1/drafts/{id}/release`, denied by
default and opened by `--allow-release`; the page's publish door is
unchanged. 003's question 1 is attempted and recorded there
(scripted, not model-driven), and 001's tests-in-the-loop open
settled in 001: no test runner in the loop, the checks route is the
stance. Phase 6 (the MCP transport) landed 2026-11-28: `/mcp` on the
service's port, streamable HTTP through the official Go SDK, eleven
tools that are the agent surface's own handlers called in-process,
with release behind `--allow-release` exactly as the route holds it;
003's question 3 — the transport's cost in bytes and dependencies —
is measured and recorded there. Phase 7 (the close) landed
2026-11-28: the four security lines of section 4 in README.md's "This
is not a sandbox" list, and the service beside the other assemblies
in README.md, docs/overview.md, AGENTS.md and the features index.
**Built: all seven phases landed 2026-11-28.** Open at the close:
002's draft tick moves with the user; 003's questions 2 and 4; and
the browser hand pass of phase 3's preview — the blob import and the
import map themselves, which jsdom cannot run. The decisions below
are defaults to review, not settled. Two open decisions it inherited settled where
they are argued, each in the phase that met it: the Solid JSX
transform (001 section 3.2, settled in the 010 run — its first rung
held) and tests in the loop (001, settled in the 010 run). One
decision below proposes an answer to 002's open draft-store end;
002's tick moves with the user, not with this page.

## Decisions at a glance

### what the service is

- [x] **its own binary, `go/cmd/uireg-ide`** (section 1): the builder
      page, the build route, the draft surface and the MCP endpoint,
      against a registry named by `--registry`
- [ ] routes of the registry service: the IDE builds and runs
      arbitrary code; a registry should not carry that surface
- [ ] a desktop app: the browser is where the preview is, and the
      page is the deliverable 002 argued

### where the drafts live

- [x] **the IDE service's own root**: a directory of drafts, beside
      nothing else (section 2). It survives machines and browser
      profiles, and 003's agent reads it where the person's page
      does. This proposes the answer to 002's open end at the service
      altitude; 002's tick moves with the user
- [ ] the registry: the registry holds publishable, immutable things;
      a draft is neither
- [ ] the browser's localStorage: dies with the profile, and an agent
      cannot see it

### the MCP transport

- [x] **HTTP, on the service's own port** (section 3): the service is
      already a server, and an agent harness points at a URL. The
      tools are 003's; the transport alone is this feature's
- [ ] stdio, as a subcommand proxying to the service: the door to add
      when a harness speaks nothing else, not the first transport
- [ ] MCP only, no plain routes: 003 ticked the routes as the truth
      and MCP as the wrapper

### the preview's origin

- [x] **the IDE's own origin, never the registry's** (section 4): the
      breakup narrows the old same-origin hole. A previewed component
      reaches the IDE's surface, not the registry's publish route;
      the release right crosses only through the service's client,
      which is the separation 003 asked for
- [ ] an iframe of the registry's origin: rebuilds the hole the split
      just closed

## 1. The assembly

| part              | argued in | what it is here                     |
|-------------------|-----------|-------------------------------------|
| editor and build  | 001       | CodeMirror panes; `POST /v1/build`  |
| the builder page  | 002       | panes, doors, preview, publish flow |
| drafts            | 002, here | the store under the service's root  |
| the agent surface | 003       | routes over the drafts              |
| MCP               | 003, here | the transport over those routes     |

The flags: `--addr`, `--registry` (the `/v1/` base it publishes to
and resolves against), `--root` (the drafts), `--host-package` (the
blank door scaffolds, so the parameter lives here too). The loopback
refusal applies: the service builds and runs what a caller sends, and
holds a client that can publish, so a non-loopback listen needs the
insecure flag, same name, same warning.

The page lives in `web/ide`, a package of the web workspace, built
and embedded as the playground's page is
([008](../008-playground/prd.md) section 3).

## 2. The drafts

One directory per draft under `--root`: the virtual file set of 001
section 5, plus the last build's result. The routes are CRUD over
that — list, read, write, delete a draft's files; build; read the
errors and artifacts — and the resolve path never sees a draft, as
002 section 4 holds. Publishing a draft is one explicit operation,
apart (003's publish-rights tick), and it goes out through the
service's registry client.

**Concurrency is the open corner**: a page and an agent editing one
draft is 003's question 4. The first cut is last-write-wins with a
change counter the page polls; the counter makes the race visible,
and a merge story waits for evidence it is needed.

## 3. The MCP endpoint

`/mcp` on the service's port, speaking the streamable HTTP transport.
The tools are 003 section 2's list — draft file operations, build,
errors, the serialized render, the checks, the registry context, the
served rules — plus the separated release operation, which is denied
by default and allowlisted per 003's tick. The MCP layer holds no
logic: each tool is one route's handler called in-process, so the
routes and the tools cannot drift.

## 4. Security

The holes 001 to 003 named, restated at this altitude, each a line
for README.md's list when built:

- **The service builds and runs unreviewed code.** The preview is the
  point, and it is not a sandbox.
- **The preview runs on the IDE's origin.** A previewed component can
  reach the IDE's own surface — the drafts, the build route — but not
  the registry's publish route directly; release crosses only through
  the client, behind the separate operation.
- **The agent's input is attacker content.** Forked sources, shared
  drafts and registry descriptions all enter the context; the
  iterate/release split is the one mitigation this service owns.
- **An MCP endpoint is a new caller for a no-auth service.** The
  loopback refusal is the whole of the defence, as everywhere.

## 5. Not in this feature

Settling 001's open ticks — the Solid transform's shape and tests in
the loop — which settle in their own PRD as the phases meet them.
Auth. A sandbox. An embedded agent loop or API key: the agent is the
person's, pointed at the surface. The registry itself: this service
is a client of one, local or remote.
