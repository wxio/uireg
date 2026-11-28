# The CLI: implementation plan

The checklist for [prd.md](prd.md). A bullet is ticked in the commit
that lands it. **Most of this feature holds today**; the plan is
small on purpose, and the audit is its spine.

## Legend

- `[ ]` not started
- `[~]` in progress — the bullet says what is missing
- `[x]` done and tested

## Before starting

- [x] 005 phase 1 moves the shared value rules into the library's
      home; phase 1 below reads them from there.

## Phase 1 — the audit [2]

- [x] No CLI subcommand reads a store root from disk; every registry
      word crosses `/v1/` through `go/client`. The audit found one
      service import: `listcmd` read `server.DefaultMaxUpload`. The
      constant moved to `go/registry`, and `server` forwards to it.
- [x] The CLI packages import the value rules from their 005 home,
      not from the disk store.
- [x] The rule is written where it is checked: a line in
      `go/cmd`'s package comment, and a test that walks the CLI
      packages' imports and refuses a new disk dependency
      (`go/cmd/uireg/imports_test.go`; a new subcommand package adds
      its directory to the test's list).

**Done when**

- [x] `task test` passes with the import test in; the grep over the
      CLI packages shows client-only.

## Phase 2 — the docs [1, 3]

- [x] `docs/tutorial.md` and `README.md` name the CLI as the
      deliverable and `serve` as the local registry beside the
      deployed services.
- [x] The tests stance of PRD section 3 is stated where the scaffold
      documents its loop: the tutorial's "Build and test each one",
      the step that runs `pnpm test`.

**Done when**

- [x] The pages read true against the built binary; the feature's
      line in `docs/features/README.md` is still right. The
      spot-check found two stale claims in `README.md` and fixed
      both: the CLI has eleven subcommands, not ten (`feedback` was
      missing from the table), and `feedback render` takes no
      `--json`.

## Phase 3 — follows other features

- [x] `--ca` and `UIREG_CA` land with 007 phase 2, in `go/client`;
      this plan only records that they arrived. They did, in commit
      `9e78f95`: `--ca` on every registry subcommand, `UIREG_CA`
      where the flag is absent.
- [x] A second template lands with the second shape that needs one,
      as its own task. Recorded as policy: no second shape exists
      today, so no task is open.

## Not in any phase

- `uireg test`: revisited when 010's checks want one entry point.
- Auth credentials; source registration
  ([012](../012-source-modules/prd.md)).
