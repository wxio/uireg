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

**Status.** Not started. Written 2026-11-26, as a stub. The shape
below leans on the kb's survey; the first decision — what kind of
surface — is the one to settle first, and the kb's findings may move
its tick.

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
2. Is a serialized render enough signal for visual iteration, or does
   the loop stall without a screenshot?
3. What does the MCP wrapper cost in the binary, in bytes and in
   dependency surface?
4. Where does the draft's concurrency model land when a page and an
   agent edit the same draft?

## 5. Not in this feature

An embedded model or agent loop. Auth — but this feature's
publish-rights split is designed so that when auth lands, "iterate"
and "release" are already separate rights. Any sandbox.
