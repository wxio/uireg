Feature 007, the registry service, is built: all five phases landed
on branch `007-registry-service` (cut from 005's tip), six commits
(phases 3 and 4 split), `task test` green after each. Written
retroactively at the run's end, with the final commit's time.

## What landed, phase by phase

1. **The binary** (f368df9) — `go/cmd/uireg-registry`: serve's flags
   minus `--host-package`, no tutorial, the loopback refusal kept.
   `go/servecmd` shares one `Flags` struct and one `run` between the
   two assemblies. A scripted walkthrough smoke passes against the
   real binary.
2. **TLS** (9e78f95) — first start writes `tls/cert.pem` and
   `tls/key.pem` under the root, logs the fingerprint, serves HTTPS;
   restart reuses the pair. `--cert`/`--key` take a real pair;
   `--http` serves plain. `go/client` gains `--ca` on every registry
   subcommand with `UIREG_CA` fallback. `serve` stays plain HTTP.
3. **The pages** (219a060) — the landing trimmed: the tutorial card
   renders only where the tutorial is served; the admin page rides
   unchanged.
4. **The deploy** (cb9e137) — one image, both binaries; compose runs
   `uireg` and `uireg-registry`, one volume and one port each. A real
   `docker compose up` smoke passed: HTTPS page, one publish lands
   and survives a restart. Found and fixed:
   `Dockerfile.dockerignore` was dropping `go/registry` from the
   context, so the image build had been broken since 005.
5. **The close** (ed78cf6) — the service beside `serve` in
   overview.md, README.md and AGENTS.md; the PRD status says built.

## The decisions to review

- `serve` is unchanged and keeps plain HTTP; a test pins that it
  refuses the TLS flags.
- Self-signed pair: ECDSA P-256, 2 years, SANs
  localhost/127.0.0.1/::1 plus the `--addr` host.
- Half a pair on disk is refused, not regenerated (regeneration would
  break every existing `--ca`).
- Beyond the PRD: `--cert`/`--key` also read `UIREG_CERT`/`UIREG_KEY`
  for the compose deploy — drop if unwanted.
- The serve service's compose volume renamed to `uireg-serve`; an
  existing deploy's old `uireg-registry` volume would now attach to
  the registry service.

Everything is committed on the feature branch; nothing further is
staged.

20261127 - 21:22 **Next**: review the TLS defaults (pair, SANs, env vars) in the 007 PRD.
