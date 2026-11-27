# The registry as a library: implementation plan

The checklist for [prd.md](prd.md). That document is the argument;
this one is the work. A bullet is ticked in the commit that lands it.

**The plan is a skeleton.** The feature is not started, and the PRD's
numbered sections are stubs. Fill a phase's bullets when its section
is written; review the phase list and each phase's shape now.

## Legend

- `[ ]` not started
- `[~]` in progress — the bullet says what is missing
- `[x]` done and tested

## Before starting

- [ ] Read `go/store`, `go/server` and `go/client`: the seam of phase
      1 cuts between them.
- [ ] The PRD's browser-side store decision is open. Phase 5 writes
      the analysis before any tick moves.

## Phase 1 — the seam [1]

**No behaviour changes in this phase.** The binary before and after
answers the same requests the same way.

- [ ] `go/registry`: the operations — publish, bind, resolve, index —
      behind one interface, extracted from `go/server`.
- [ ] `go/store`: today's content-addressed store implements the
      store side of the interface. It becomes the **database store**.
- [ ] `go/server`: the HTTP routes become one adapter over
      `go/registry`, mountable on a caller's mux.
- [ ] `go/servecmd`: `serve` is one assembly — the database store,
      the adapter, a listener.

**Done when**

- [ ] `task test` passes, and the example publish walkthrough runs
      against the rebuilt binary unchanged.

## Phase 2 — the built-in store [2]

- [ ] `go/registry`: a store over an `fs.FS`, read-only, for
      components a host embeds at build time.
- [ ] A test host in `go/registry`'s tests embeds one example
      component and resolves it.

## Phase 3 — the dynamic store [2]

- [ ] `go/registry`: a store fed at run time — the host hands an
      archive (base64 zip of a packed component) and a binding; the
      store verifies and serves it.
- [ ] The packing and hash rules are `go/pack`'s, unchanged: one
      verifier for every store.

## Phase 4 — the resolution order [3]

- [ ] `go/registry`: a resolver over an ordered list of stores; the
      first answer wins; the answer names its store.
- [ ] The index route reports per store, so a page can say which
      store answered.

## Phase 5 — the browser-side store, the analysis [4]

**This phase decides; it may build nothing.**

- [ ] `docs/kb/browser-store.md`: where the split sits — a client
      resolver over the server's, or one protocol both ends speak;
      what the page says about side-loaded code; what a host may turn
      off.
- [ ] Move the PRD's open tick, with the user.
- [ ] Build what the decision says, in this phase or a new one.

## Phase 6 — the upstream store [5]

- [ ] `go/registry`: a read-only store over another instance's `/v1/`
      routes, with the client's hash verification.
- [ ] No publish and no bind crosses to an upstream.

## Phase 7 — the close

- [ ] `docs/overview.md` and `docs/tutorial.md`: the library, the
      stores, the one assembly that is `serve`.
- [ ] `README.md` and `AGENTS.md`: the layout rows for `go/registry`.
- [ ] The feature's line in `docs/features/README.md` is still right.

## Not in any phase

- The assemblies over this library: the registry service
  ([007](../007-registry-service/prd.md)), the playground
  ([008](../008-playground/prd.md)), the wasm module
  ([009](../009-wasm-registry/prd.md)), the IDE and MCP
  ([010](../010-ide-mcp/prd.md)), and the CLI
  ([011](../011-cli/prd.md)). 009 starts when this plan ends; the
  rest wait.
- Registration by source pointer:
  [012](../012-source-modules/prd.md).
- Write federation to an upstream.
- Auth on the mutating routes: open, recorded in the PRD.
