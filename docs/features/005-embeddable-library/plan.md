# The registry as a library: implementation plan

The checklist for [prd.md](prd.md). That document is the argument;
this one is the work. A bullet is ticked in the commit that lands it.

**Filled 2026-11-27**, from the PRD's sections 1 to 6, written the
same day. One decision stayed open: the browser-side store, PRD
section 4. Phase 5 wrote its analysis and moved the tick on
2026-11-27, in the run; the PRD flags the call for review.

## Legend

- `[ ]` not started
- `[~]` in progress — the bullet says what is missing
- `[x]` done and tested

## Before starting

- [x] Read `go/store`, `go/server` and `go/client`: the seam of phase
      1 cuts between them.
- [x] The PRD's browser-side store decision is open. Phase 5 writes
      the analysis before any tick moves. Done in phase 5: the
      analysis first, then the tick.

## Phase 1 — the seam [1]

**No behaviour changes in this phase.** The binary before and after
answers the same requests the same way.

- [x] `go/registry`: the `Store` and `Writer` interfaces of PRD
      section 1, and the resolution rule moved from
      `go/store/resolve.go` as one exported function over a store's
      bindings and versions.
- [x] `go/registry`: the shared value rules move in — `CheckName`,
      `CheckVersion`, `KeyOf`, `BindingOf`, `SelectorOf`. The CLI
      packages read them from the new home.
- [x] `go/store`: the disk tree implements `registry.Store` and
      `registry.Writer`. It becomes the **database store**; its tests
      pass unchanged.
- [x] `go/server`: the handlers call the interfaces, not
      `*store.Store`. The caps, CORS, ETags, pages and feedback
      routes do not move.
- [x] `go/servecmd`: `serve` is one assembly — the database store,
      the adapter, a listener. No flag changes.

**Done when**

- [x] `task test` passes, and the tutorial's publish walkthrough runs
      against the rebuilt binary unchanged.

## Phase 2 — the built-in store [2]

- [x] `go/registry`: a store over an `fs.FS`, read-only. The layout
      is the `--components` convention: one unpacked package per
      directory. Bindings are the manifests' bare keys, as the seed
      binds them; a `bindings.json` beside the packages overrides.
- [x] Every member's digest is checked when the store opens; a broken
      embed fails there, with the member named.
- [x] A test host embeds a fixture package from
      `go/registry/testdata` with `go:embed` and resolves it. The
      fixture's digests follow `go/pack`'s rule.

**Done when**

- [x] `task test` passes; the test host resolves the fixture and
      reads its members byte-for-byte.

## Phase 3 — the dynamic store [2]

- [x] `go/registry`: a store fed at run time. `Add` takes one packed
      component and the bindings it answers; `Remove` takes a name
      and version. `DynStore`, in `go/registry/dynstore.go`.
- [x] The wrapper settled here, PRD section 2: the publish route's
      tarball, the glance's zip, or both behind one reader. Settled:
      the publish route's gzip tarball, and no zip reader — nothing
      in this repository writes a zip. The one reader, `Unpack`,
      moved from `go/server` to `go/registry` with its caps and its
      path guards; the publish route, `uireg fetch` and `Add` read
      through it.
- [x] The digests are `go/pack`'s rule, checked whole before a byte
      is served: one verifier for every store. A mismatch refuses the
      archive, with the member named. `registry.CheckMembers`; the
      built-in store, the database store, the seed and `Add` all
      check through it.
- [x] The store takes bytes; base64 is the caller's wrapper (009).

**Done when**

- [x] Tests: an added package resolves; a removed one misses; a bad
      digest is refused whole.

## Phase 4 — the resolution order [3]

- [x] `go/registry`: a resolver over an ordered list of stores. Per
      type, the first store with a hit wins. Store order outranks key
      order; the key order holds within one store. `Resolver` and
      `Entry`, in `go/registry/resolver.go`.
- [x] Hits and errors answered apart; the adapter logs the errors and
      answers the hits. The wire does not change. `ResolveApart` and
      `IndexApart` are the two-list reads; the `Store` methods answer
      the same hits with the errors joined.
- [x] `GET /v1/index.json`: each version entry gains the store that
      holds it — `stores[i]` names `versions[i]`'s store, and the
      field is absent from a single store, so old readers and old
      registries read unchanged. The member route walks the
      resolver's order. The index is plain Go JSON, not the ADL wire,
      so `adl/uireg.adl` did not change.
- [x] The admin page's index table shows the store column; blank
      against a registry that predates the field.

**Done when**

- [x] Tests: a two-store resolver answers the first store's hit; the
      index names each store; an erroring store hides nothing.

## Phase 5 — the browser-side store, the analysis [4]

**This phase decides; it may build nothing.**

- [x] `docs/kb/browser-store.md`: the two shapes of PRD section 4
      costed — a client resolver over the server's, or one protocol
      both ends speak; what the page says about side-loaded code;
      what a host may turn off, and the default.
- [x] Move the PRD's open tick, with the user. (decided in the run;
      flagged for review)
- [x] Build what the decision says, in this phase or a new one. The
      decision builds nothing in 005: the wasm module of 009 is the
      browser-side store, and 009 builds it.

## Phase 6 — the upstream store [5]

- [x] `go/registry`: a read-only store over another instance's
      `/v1/` routes, through `go/client`. `Member` answers only after
      the digest matches the manifest. It landed as the sub-package
      `go/registry/upstream`: the client imports the registry for the
      value rules, so the registry cannot import the client back.
- [x] No `Writer`: no publish and no bind crosses to an upstream.
- [x] No cache in the first cut; the store's doc says why a member
      cache is safe later and the bindings' never is.
- [x] `uireg serve --upstream <url>`: the first composed assembly,
      PRD section 6. The flag is optional and absent by default.
      With it, the database store answers first and the upstream
      second; writes stay in the database store. The fix rode along:
      `/v1/bindings.json` now answers the hits with the errors apart,
      so a down store does not 500 the route.

**Done when**

- [x] Test over `httptest`: a second registry as upstream; a hit from
      it names the store; a flipped byte is refused; a down upstream
      hides no local hit.

## Phase 7 — the close

- [x] `docs/overview.md` and `docs/tutorial.md`: the library, the
      stores, the one assembly that is `serve`.
- [x] `README.md` and `AGENTS.md`: the layout rows for `go/registry`.
- [x] The feature's line in `docs/features/README.md` is still right.
      Checked: the line stands, and the index paragraph now says 005
      is built.

## The holes

- **One name and version in two stores.** A configuration defect,
  PRD section 3: the index shows it, the digests guard the page, and
  nothing else resolves it.
- **Auth on the mutating routes.** Open; deferred by
  [007](../007-registry-service/prd.md) too, where the stance is
  argued.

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
- A member cache in the upstream store.
