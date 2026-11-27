# The wasm registry: implementation plan

The checklist for [prd.md](prd.md). A bullet is ticked in the commit
that lands it.

## Legend

- `[ ]` not started
- `[~]` in progress — the bullet says what is missing
- `[x]` done and tested

## Before starting

- [ ] 005 phases 1 to 4 are done: the interfaces, the built-in and
      dynamic stores, the resolver. Phase 3 below needs 005 phase 6,
      the upstream store.
- [ ] Node runs the `GOOS=js` tests: check the dev shell once.

## Phase 1 — the build [1]

- [ ] `go/cmd/uireg-wasm`: a main that registers the API and blocks.
- [ ] `task wasm`: compile, copy `wasm_exec.js` from the toolchain,
      place the three files of PRD section 1.
- [ ] A `GOOS=js` test runs under Node: the codec round-trip of PRD
      section 5 item 4 is the first case.

**Done when**

- [ ] `task wasm` builds; the js test passes in CI's environment.

## Phase 2 — the API [2, 3]

- [ ] The constructor and methods of PRD section 2: `add`, `remove`,
      `resolve`, `member`, `index`, `bindings`.
- [ ] `add` names its slot — `local`, `dynamic`, `built-in` — and the
      order among them is fixed.
- [ ] `resolve` answers an empty base; `member` re-checks the digest;
      `add` refuses a bad archive whole.
- [ ] Tests under `GOOS=js`: add, resolve, member, remove; a flipped
      byte refused.

**Done when**

- [ ] The js tests pass; the API surface is the PRD's and no wider.

## Phase 3 — the upstream [3]

- [ ] The upstream URL at init wires 005 phase 6's store; `net/http`
      rides the page's fetch.
- [ ] A js test against `httptest` is not possible in the page; the
      test runs the module under Node against a local registry
      started by the test harness.

**Done when**

- [ ] A hit from the upstream names its store; a down upstream hides
      no local hit.

## Phase 4 — the glue and the proof [4]

- [ ] `uireg-wasm.js`: load, API, and the local-storage feed of PRD
      section 4.
- [ ] A proof page beside `proof/`: no registry behind it — the
      module, one bundled archive, one side-load, one upstream line.
      The fences stated on the page.

**Done when**

- [ ] A hand pass: the proof page resolves from each slot, the hash
      check refuses a tamper, storage survives a reload.

## Phase 5 — the measurements and the close

- [ ] The four numbers of PRD section 5, measured on the public
      examples, recorded in the PRD.
- [ ] `docs/overview.md`: the module beside the assemblies.
- [ ] `README.md` and `AGENTS.md`: the layout rows for `go/cmd` and
      the wasm output.
- [ ] The feature's line in `docs/features/README.md` is still right.

## Not in any phase

- The host page's embedding: the host repository's feature.
- TinyGo: opened only if phase 5's first number offends, as its own
  task.
- Write federation; a service; the IDE; the CLI.
