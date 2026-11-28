# 003-agent-harness: an agent develops a component

This feature specifies **the tool surface an agent uses to develop a
component against a running `uireg`**: the operations of the builder
([002](../002-component-builder/prd.md)) as an API an agent can drive
— read and write the draft's files, build, read structured errors,
inspect the preview, run the checks, and publish when told. It makes
`uireg` "cradle to grave" for an agent as 002 makes it for a person:
one binary a person points an agent at, and the agent iterates a
component where the registry is.

[`../../overview.md`](../../overview.md) section 3.4 is the argument;
[`../../kb/in-app-code-harness.md`](../../kb/in-app-code-harness.md)
surveys how the world's tools wire this loop.

**Status.** Written 2026-11-26, as a stub; the shape below leans on
the kb's survey. The HTTP half of the surface landed 2026-11-28, as
phase 5 of [010-ide-mcp](../010-ide-mcp/plan.md): the routes of
section 2 over the IDE service's drafts, with the release operation
apart and denied by default (`--allow-release` opens it; the builder
page's own publish door is separate and unaffected). Question 1 below
is attempted and recorded (attempted in the 010 run; scripted).
The MCP wrapper landed 2026-11-28, as 010's phase 6: `/mcp` on the
IDE service, streamable HTTP through the official Go SDK, each tool
one route's handler in-process. Question 3 is measured and recorded
below (measured in the 010 run). Questions 2 and 4 stay open.

## Decisions at a glance

### what kind of surface

- [x] **HTTP routes over the draft store, same protocol style as
      `/v1/`, plus a thin MCP server in the binary that wraps them**
      — the routes are the truth, the MCP wrapper is how today's
      agent harnesses connect (section 2)
- [ ] HTTP routes only; the person wires their own tools
- [ ] MCP only
- [ ] a CLI mode (`uireg agent ...`) that shells out, no server part

### where the agent runs

- [x] **outside: any agent harness the person already has, pointed at
      the surface** — `uireg` ships no model, no key, no loop
      (section 3)
- [ ] inside: the binary embeds an agent loop and takes an API key
- [ ] both, the embedded loop as a later feature

### what the agent can see of the preview

- [x] **structured first: the build result, the test result, and a
      serialized render (the DOM of the preview pane as text)**;
      a screenshot is an open extension, costed in section 4
- [ ] screenshots first, via a browser the person runs
- [ ] build errors only

### publish rights

- [x] **the agent publishes only through an explicit, separate
      operation the person triggers or allowlists** — the surface
      separates "iterate the draft" from "release" (section 5)
- [ ] the agent has whatever the routes have, as every caller does

## 1. The loop this enables

A person opens the builder, writes intent; an agent (their own —
Claude Code, or any MCP client) connects to the registry's surface
and iterates: write files → build → read errors → adjust → check the
render against the intent → hand back. The person watches in the
builder page, because the draft the agent edits is the draft the page
shows. 002's draft store is what makes this concurrent view cheap.

## 2. The surface

Over a draft: list/read/write/delete files, build (001's route),
fetch the last build's errors and artifacts, run checks, read the
serialized render, read the registry context (which types exist, what
the host contract offers — the documents an agent needs in context to
write a correct component). The scaffold's `AGENTS.md` content —
the rules a component must not break — is served as part of the
surface, so every agent reads the same rules the generated directory
carries.

**As built (010 phase 5).** The files, the build and the artifacts
are the draft routes the builder page already drives; the rest is
`go/idecmd/agent.go`. Where this section left a shape open, the
smallest stands, each noted to review:

| route                           | the shape chosen                                      |
|---------------------------------|-------------------------------------------------------|
| `GET …/drafts/{id}/errors.json` | the last build's list, 001's one shape; `[]` if clean |
| `GET …/drafts/{id}/render.json` | the declared renders and the build's state; `dom` is  |
|                                 | null — the binary runs no JS (question 2 open)        |
| `GET …/drafts/{id}/checks.json` | static contract checks: manifest, api, build,         |
|                                 | a veditor text check, a pack rehearsal. No test       |
|                                 | runner: 001's tests-in-the-loop tick holds the why    |
| `GET /v1/context.json`          | registry, host package, api, Solid range, the bound   |
|                                 | type names (best effort), the rules path              |
| `GET /v1/rules.md`              | the scaffold's `AGENTS.md`, rendered server-side      |
| `POST …/drafts/{id}/release`    | 403 unless the service runs with `--allow-release`    |

The release denial answers before the draft is looked up, so a caller
without the right learns nothing about the store. The page's publish
route does not read the flag: a person's button is the person's
trigger, which is the allowlist split this feature's last decision
asked for.

## 3. The holes this opens

Each goes to the host PRD's section 13 when built, named here first:

- **The agent's input is attacker content.** A forked component's
  source, a draft a colleague shared, and the registry's own
  descriptions all enter an agent's context; any of them can carry
  instructions. The surface cannot close prompt injection; it can
  separate release from iteration (the publish-rights decision) so an
  injected "publish yourself" needs a right the loop does not hold.
- **The surface is same-origin with everything else.** 13.9's note
  covers it: a loaded component could call the agent surface. The
  draft/release split is the mitigation this feature owns.
- **An MCP endpoint on a tailnet port** is a new kind of caller for
  the same no-auth service; the exposure statement of the host PRD's
  section 18.2 widens to it.

## 4. What this feature must answer

1. Can an off-the-shelf agent harness, given only the surface and the
   served rules, take the scaffold's blank to a publishable component
   — and what did it need that the surface lacked?

   **Attempted 2026-11-28 (attempted in the 010 run; scripted).** The
   harness was a scripted client, not a model:
   `TestAgentScriptedHarness` in `go/idecmd/agent_test.go` plays the
   loop over the real routes and a real registry — rules → context →
   the blank → a draft → build → read the errors → fix → checks pass
   → release denied → release with the flag, landed and bound. No LLM
   ran, so this is the floor under the question, not its answer: a
   model-driven attempt remains to run against the same surface.

   What worked, end to end: the served rules and the context give the
   constraints up front; the draft CRUD, the build and the one error
   shape carry the iterate loop; the checks name the publish door's
   refusals before the door; the release denial held both ways.

   What the surface lacked, found by the script:

   1. **A Solid transform.** The blank's `src/index.tsx` cannot build
      through the surface alone: the build route refuses an
      untransformed `.tsx` by design (001 section 3.2 — the transform
      is `@babel/standalone` + `babel-preset-solid`, in the page). An
      agent harness must run the transform itself, which means Node
      at hand, or author pre-transformed JavaScript against the
      refusal's sentence. The script stood the page's transform in
      with the committed fixtures. This is the one step between the
      blank and publishable that the surface does not carry.
   2. **A render signal.** `render.json` answers the declared renders
      and the build's state, and no DOM — the binary runs no
      JavaScript. A harness that wants to see what it drew must drive
      the page or a browser; question 2 is still the open question.
   3. **Test execution.** The checks are static; the scaffold's own
      `test/component.test.tsx` runs only where Node is (001's
      tests-in-the-loop tick holds the reasoning).
2. Is a serialized render enough signal for visual iteration, or does
   the loop stall without a screenshot?
3. What does the MCP wrapper cost in the binary, in bytes and in
   dependency surface?

   **Measured 2026-11-28 (measured in the 010 run).** The transport is
   the official Go SDK, `github.com/modelcontextprotocol/go-sdk`
   v1.8.0, speaking streamable HTTP at `/mcp` on the IDE service's own
   port. `uireg-ide` was built before and after the wrapper, same
   tree, same Go (1.27.3):

   - **Bytes**: 25,578,118 before, 28,720,401 after — the wrapper
     costs 3,142,283 bytes, about 3.0 MiB, +12.3%.
   - **Dependencies**: one direct module,
     `github.com/modelcontextprotocol/go-sdk` v1.8.0, and six new
     indirect ones — `google/jsonschema-go`, `segmentio/encoding`,
     `segmentio/asm`, `yosida95/uritemplate/v3`, `golang.org/x/oauth2`,
     `golang.org/x/time` — with `golang.org/x/sys` upgraded from a
     2022 pseudo-version to v0.41.0.

   The wrapper itself holds no logic: each tool is one route's handler
   called in-process (`go/idecmd/mcp.go`), so the cost above is the
   whole cost — the transport and its schema machinery, and no second
   implementation of the surface.
4. Where does the draft's concurrency model land when a page and an
   agent edit the same draft?

## 5. Not in this feature

An embedded model or agent loop. Auth — but this feature's
publish-rights split is designed so that when auth lands, "iterate"
and "release" are already separate rights. Any sandbox.
