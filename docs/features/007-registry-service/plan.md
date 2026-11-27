# The registry service: implementation plan

The checklist for [prd.md](prd.md). A bullet is ticked in the commit
that lands it.

## Legend

- `[ ]` not started
- `[~]` in progress — the bullet says what is missing
- `[x]` done and tested

## Before starting

- [x] 005 phase 1 is done: the adapter stands over the library.
- [x] The store column of the admin page is 005 phase 4's; phase 3
      below does not wait for it. It landed with 005 phase 4.

## Phase 1 — the binary [1]

- [x] `go/cmd/uireg-registry`: the assembly of PRD section 1. The
      flags are `serve`'s minus `--host-package`; the loopback
      refusal is unchanged. `servecmd.RegistryCmd` shares `serve`'s
      flags and run.
- [x] The tutorial is not served; the landing page of phase 3 is not
      built yet — this phase serves `serve`'s landing as-is.
- [x] `task build` builds both binaries.

**Done when**

- [x] `task test` passes, and the tutorial's publish walkthrough runs
      against `uireg-registry` over HTTP on loopback, answering as
      `serve` does. `TestRegistryWalkthrough` in `go/servecmd` is the
      scripted form.

## Phase 2 — TLS [2]

- [x] First start writes `tls/cert.pem` and `tls/key.pem` under the
      root, logs the fingerprint, serves HTTPS. Restart reuses the
      pair. `servecmd.TLSFlags` in `go/servecmd/tls.go` is the whole
      of it; the flags are `uireg-registry`'s alone.
- [x] `--cert`/`--key` take a real pair, together or not at all.
- [x] `--http` serves plain, for a terminating proxy.
- [x] `go/client`: a CA file — `--ca` on every registry subcommand,
      `UIREG_CA` where the flag is absent. `client.New` takes the
      pair of sources and reads the file once.

**Done when**

- [x] The walkthrough runs over HTTPS with the generated pair, the
      CLI trusting it by `--ca`. Tests cover the pair's generation
      and reuse, and the flag refusals. `TestRegistryWalkthrough` in
      `go/servecmd` is the scripted form, now over HTTPS;
      `go/servecmd/tls_test.go` holds the rest.

## Phase 3 — the pages [3]

- [x] The landing page trimmed: admin, and feedback where on; no
      tutorial link. `landingData.Tutorial` draws the tutorial's card
      for `serve` alone; `NoTutorial` takes the card and the route in
      one move.
- [x] The admin page rides unchanged.

**Done when**

- [x] `task test` passes; a hand pass over the two pages against the
      running service. The pass was a scripted curl: the registry's
      landing and admin over HTTPS with the generated pair, no
      tutorial link; `serve`'s landing keeps it.

## Phase 4 — the deploy [5]

- [x] The image carries both binaries; the compose file names
      `uireg-registry`, one volume for the root, one port. The image's
      entry is now CMD, so the service's command names its binary. The
      fix beside it: `Dockerfile.dockerignore` takes `go/registry`
      back in, which `**/registry` had dropped from the context.
- [x] `deploy/README.md` documents both services.

**Done when**

- [x] A hand pass: `docker compose up`, the page answers over HTTPS,
      one publish lands and survives a restart. Scripted 2026-11-27:
      the generated certificate survives the restart too, and the CLI
      published over HTTPS with `--ca`.

## Phase 5 — the close

- [x] `docs/overview.md`: the service beside `serve` in section 1,
      and the feature's row in the section 5 table.
- [x] `README.md` and `AGENTS.md`: `go/cmd` holds the two mains, and
      `go/servecmd` both assemblies; the service's paragraph closes
      "The registry as a library".
- [x] The feature's line in `docs/features/README.md` is still right.
      The line stands; the paragraph above it now counts 007 built.

## Not in any phase

- Auth on the mutating routes: deferred, PRD section 4.
- The store column on the admin page: 005 phase 4.
- The playground, the IDE, the CLI: their own features.
