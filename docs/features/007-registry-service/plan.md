# The registry service: implementation plan

The checklist for [prd.md](prd.md). A bullet is ticked in the commit
that lands it.

## Legend

- `[ ]` not started
- `[~]` in progress — the bullet says what is missing
- `[x]` done and tested

## Before starting

- [ ] 005 phase 1 is done: the adapter stands over the library.
- [ ] The store column of the admin page is 005 phase 4's; phase 3
      below does not wait for it.

## Phase 1 — the binary [1]

- [ ] `go/cmd/uireg-registry`: the assembly of PRD section 1. The
      flags are `serve`'s minus `--host-package`; the loopback
      refusal is unchanged.
- [ ] The tutorial is not served; the landing page of phase 3 is not
      built yet — this phase serves `serve`'s landing as-is.
- [ ] `task build` builds both binaries.

**Done when**

- [ ] `task test` passes, and the tutorial's publish walkthrough runs
      against `uireg-registry` over HTTP on loopback, answering as
      `serve` does.

## Phase 2 — TLS [2]

- [ ] First start writes `tls/cert.pem` and `tls/key.pem` under the
      root, logs the fingerprint, serves HTTPS. Restart reuses the
      pair.
- [ ] `--cert`/`--key` take a real pair, together or not at all.
- [ ] `--http` serves plain, for a terminating proxy.
- [ ] `go/client`: a CA file — `--ca` on every registry subcommand,
      `UIREG_CA` where the flag is absent.

**Done when**

- [ ] The walkthrough runs over HTTPS with the generated pair, the
      CLI trusting it by `--ca`. Tests cover the pair's generation
      and reuse, and the flag refusals.

## Phase 3 — the pages [3]

- [ ] The landing page trimmed: admin, and feedback where on; no
      tutorial link.
- [ ] The admin page rides unchanged.

**Done when**

- [ ] `task test` passes; a hand pass over the two pages against the
      running service.

## Phase 4 — the deploy [5]

- [ ] The image carries both binaries; the compose file names
      `uireg-registry`, one volume for the root, one port.
- [ ] `deploy/README.md` documents both services.

**Done when**

- [ ] A hand pass: `docker compose up`, the page answers over HTTPS,
      one publish lands and survives a restart.

## Phase 5 — the close

- [ ] `docs/overview.md`: the service beside `serve`.
- [ ] `README.md` and `AGENTS.md`: the layout row for `go/cmd`.
- [ ] The feature's line in `docs/features/README.md` is still right.

## Not in any phase

- Auth on the mutating routes: deferred, PRD section 4.
- The store column on the admin page: 005 phase 4.
- The playground, the IDE, the CLI: their own features.
