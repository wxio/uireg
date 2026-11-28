# The wasm registry: implementation plan

The checklist for [prd.md](prd.md). A bullet is ticked in the commit
that lands it.

## Legend

- `[ ]` not started
- `[~]` in progress — the bullet says what is missing
- `[x]` done and tested

## Before starting

- [x] 005 phases 1 to 4 are done: the interfaces, the built-in and
      dynamic stores, the resolver. Phase 3 below needs 005 phase 6,
      the upstream store. Checked 2026-11-27: 005's plan ticks
      phases 1 to 6.
- [x] Node runs the `GOOS=js` tests: check the dev shell once.
      Checked 2026-11-27: go 1.27 holds `wasm_exec.js` and
      `go_js_wasm_exec` in `$(go env GOROOT)/lib/wasm/`, and a trivial
      `GOOS=js GOARCH=wasm go test` passes under Node 24 — but only
      under `env -i PATH HOME`: the wasm runtime packs argv and the
      environment into one fixed buffer, and the dev shell's
      environment alone overflows it. `task wasm:test` carries the
      trim.

## Phase 1 — the build [1]

- [x] `go/cmd/uireg-wasm`: a main that registers the API and blocks.
      Phase 1 registers the stub namespace — `ping`, `version` — and
      phase 2 fills the methods of PRD section 2. The package is
      build-tagged `js && wasm`, so plain `task test` skips it.
- [x] `task wasm`: compile, copy `wasm_exec.js` from the toolchain,
      place the three files of PRD section 1. They land in
      `go/cmd/uireg-wasm/dist/`, which `.gitignore`'s `dist/` line
      holds; the glue's source is `go/cmd/uireg-wasm/uireg-wasm.js`,
      a load-only stub until phase 4.
- [x] A `GOOS=js` test runs under Node: the codec round-trip of PRD
      section 5 item 4 is the first case. Every `adl/uireg.adl` type
      crosses `JSON.parse`/`JSON.stringify` and comes back
      byte-for-byte; `task wasm:test` wires `go_js_wasm_exec` as
      `-exec`.

**Done when**

- [x] `task wasm` builds; the js test passes in CI's environment.
      Both ran 2026-11-27 in the dev shell; `task test` passes
      unchanged, with no wasm toolchain beyond the pinned go.

## Phase 2 — the API [2, 3]

- [x] The constructor and methods of PRD section 2: `add`, `remove`,
      `resolve`, `member`, `index`, `bindings`. The module's global is
      `uireg.newRegistry(config?)`, which the glue's `createRegistry`
      passes through; every method answers a Promise, so the surface
      does not change when phase 3's fetch-backed upstream lands. An
      archive crosses as a Uint8Array; a member answers as one; every
      other value is ADL JSON text. A config that names an upstream is
      refused until phase 3 wires it.
- [x] `add` names its slot — `local`, `dynamic`, `built-in` — and the
      order among them is fixed: three dynamic stores, composed in a
      resolver in that order, the names on the index.
- [x] `resolve` answers an empty base; `member` re-checks the digest;
      `add` refuses a bad archive whole.
- [x] Tests under `GOOS=js`: add, resolve, member, remove; a flipped
      byte refused; the slot order; the refusals, the upstream's
      included.

**Done when**

- [x] The js tests pass; the API surface is the PRD's and no wider.
      Ran 2026-11-27: `task wasm:test` green, `task test` and
      `task wasm` unchanged. The global carries `newRegistry` and
      `version` alone (phase 1's `ping` is gone), and the registry
      object carries the six methods alone.

## Phase 3 — the upstream [3]

- [x] The upstream URL at init wires 005 phase 6's store; `net/http`
      rides the page's fetch. The store is the resolver's last entry,
      after built-in, named `upstream` on the index; no `add` and no
      `remove` names it. `client.New(url, "")` works under js: no CA
      crosses the config, so no file is read.
- [x] A js test against `httptest` is not possible in the page; the
      test runs the module under Node against a local registry
      started by the test harness. The harness is
      `task wasm:test:upstream`, `go/cmd/uireg-wasm/test/upstream.sh`:
      build `uireg`, serve a temporary root seeded with go/registry's
      fixture, run the js tests with `UIREG_TEST_UPSTREAM` naming it.
      One finding: under Node, `net/http` turns fetch off and rides an
      in-process fake network (go.dev/issue/57613), so the harness
      runs the tests under `test/node_exec_fetch.sh`, a `-exec` runner
      that turns fetch back on — the page's one path. Without the
      variable the live tests skip, so `task wasm:test` stays green
      offline.

**Done when**

- [x] A hit from the upstream names its store; a down upstream hides
      no local hit. Ran 2026-11-27: the harness proves the live hit,
      its store name on the index, the member digest re-check, and
      local outranking the upstream; the down upstream is an offline
      case in api_test.go, green in plain `task wasm:test`.
      `task test` and `task wasm` pass unchanged.

## Phase 4 — the glue and the proof [4]

- [x] `uireg-wasm.js`: load, API, and the local-storage feed of PRD
      section 4. The feed is off by default and turns on when the page
      hands `createRegistry` a storage; archives are kept base64 under
      one key, replayed through the same `add` at init, and a stored
      entry that fails the digest check is warned and dropped — the
      check never turns off.
- [x] A proof page beside `proof/`: `proof-wasm/`, no registry behind
      it — the module, one bundled archive into built-in, one
      side-load into local or dynamic, one upstream line. The fences
      stated on the page. `task wasm:proof` stages its `dist/` from
      the build and from go/registry's fixture, the tampered copy
      included.

**Done when**

- [~] A hand pass: the proof page resolves from each slot, the hash
      check refuses a tamper, storage survives a reload. The automated
      half ran 2026-11-27: `task wasm:test:glue` proves all three
      through the real module and the real glue under Node — each slot
      resolved and the order held, a tampered add refused with storage
      untouched, a tampered stored entry refused on replay and
      dropped, and a new instance over the same storage replaying the
      side-load, which is the reload. (hand pass: `task wasm:proof`,
      serve `proof-wasm/`, and see checks 1 to 5 pass, side-load and
      reload for check 6, and the upstream line against `task serve`.)

## Phase 5 — the measurements and the close

- [x] The four numbers of PRD section 5, measured on the public
      examples, recorded in the PRD. Measured 2026-11-28 on the
      widget fixture, under Node v24.22.2; PRD section 5 holds each
      number and its method. The trimming flags were measured and not
      applied: `-trimpath -ldflags="-s -w"` saves 2.3% raw, which
      does not pay for a non-standard build line. The size does not
      open the TinyGo task.
- [x] `docs/overview.md`: the module beside the assemblies.
- [x] `README.md` and `AGENTS.md`: the layout rows for `go/cmd` and
      the wasm output.
- [x] The feature's line in `docs/features/README.md` is still right.
      Checked 2026-11-28; the status paragraph now counts 009 among
      the built.

## Not in any phase

- The host page's embedding: the host repository's feature.
- TinyGo: opened only if phase 5's first number offends, as its own
  task.
- Write federation; a service; the IDE; the CLI.
