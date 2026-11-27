# 007-registry-service: the registry as its own service

This feature specifies **the registry service**: one assembly of the
library of [005](../005-embeddable-library/prd.md) — the database
store, the HTTP adapter, a listener — with HTTPS, its own deploy, and
nothing else on board. Today's `uireg serve` carries the registry,
the tutorial and the admin page in one binary; this feature is the
split's registry half, serving `/v1/` and the pages a registry needs.
The playground is [008](../008-playground/prd.md)'s service, and the
IDE is [010](../010-ide-mcp/prd.md)'s: **one service, one job**.

**Status.** Reserved 2026-11-27, as a stub, in the breakup of the
proof-of-concept host; the PRD and [plan.md](plan.md) written later
the same day. Phases 1 and 2 — the binary, then TLS (section 2) —
landed 2026-11-27; the rest is not scheduled: the implementation order is 005, then 009, then the host
repository's embedding work; this service follows on demand. It builds on 005's phase 1 — the
adapter over the library — and its store column (section 3) on 005's
phase 4. The decisions below are defaults to review, not settled.

## Decisions at a glance

### what the service is

- [x] **its own main package, `go/cmd/uireg-registry`** (section 1):
      a second small binary of this repository, linking the library
      and nothing else; `task build` builds both
- [ ] a subcommand of `uireg`: the split's point is a service with
      nothing else on board, and the CLI
      ([011](../011-cli/prd.md)) should not grow a deploy
- [ ] replace `uireg serve`: `serve` stays the local assembly — the
      dev loop's one process — and this service is the deployed one

### HTTPS

- [x] **HTTPS by default, from a pair the service generates** under
      its root at first start; `--cert`/`--key` take a real pair;
      `--http` serves plain, for a terminating proxy that sends
      `X-Forwarded-Proto` (section 2)
- [ ] HTTP by default, as `serve` is: a deployed registry crosses
      machines, and plain HTTP across machines is the wrong default
- [ ] HTTPS only when a pair is given: the first run is then HTTP,
      and the operator learns it from the browser

### the pages

- [x] **the landing page and the admin page ride; the tutorial does
      not** (section 3): a registry needs its own controls and
      nothing else. The tutorial stays with `uireg serve`
- [ ] all three pages: the tutorial teaches authoring, which is the
      CLI's and the IDE's half of the lifecycle
- [ ] no pages: the admin page is how a binding is moved by hand;
      `--no-pages` is kept for the headless deploy

### auth on the mutating routes

- [x] **not in this feature** (section 4): the loopback refusal and
      `--insecure-anyone-may-publish` carry over unchanged. Auth
      changes every caller at once — the CLI, the admin page, the
      recorder — and is a feature of its own when a deploy needs one
- [ ] a bearer token on publish and bind: small on the server, wide
      on the callers; the runner-up to pick up when auth starts

### the deploy

- [x] **the one image grows the second binary; the compose file
      names the service** (section 5). `deploy/README.md` stays the
      page
- [ ] a second image: two images of one repository to keep patched

## 1. The assembly

The binary links the library and the adapter, and assembles one
registry:

| on board                  | not on board                     |
|---------------------------|----------------------------------|
| the database store        | the tutorial                     |
| the HTTP adapter, `/v1/`  | the scaffold and `uireg new`     |
| the landing page, admin   | the playground, the IDE, the CLI |
| the seed (`--components`) | `--host-package`                 |
| feedback, by flag         |                                  |

The flags are `serve`'s, minus `--host-package` (a deployed registry
scaffolds nothing) and plus the three of section 2: `--cert`,
`--key`, `--http`. The loopback refusal is unchanged: TLS is privacy
on the wire, not auth, so a non-loopback listen still needs
`--insecure-anyone-may-publish`, and the flag's name is still the
warning.

## 2. TLS

- **First start, no flags**: the service writes a self-signed pair
  under its root, `tls/cert.pem` and `tls/key.pem`, logs the
  certificate's fingerprint, and serves HTTPS with it. The pair is
  reused on restart; delete it to regenerate.
- **`--cert` and `--key`**: a real pair, given together. The
  generated pair is neither written nor read.
- **`--http`**: plain HTTP, for a deploy whose proxy ends the TLS.
  The adapter already reads `X-Forwarded-Proto` for the member base,
  and `--public-url` overrides it where the proxy says nothing.
- **The CLI must be able to trust the generated pair.** `go/client`
  grows one option: a CA file, `--ca` on every subcommand that speaks
  to a registry, `UIREG_CA` where the flag is absent. Without it, a
  self-signed registry refuses the CLI's first publish, and the
  walkthrough cannot run.

## 3. The pages

The landing page is trimmed: it links the admin page, and the
feedback reader where the flag is on; the tutorial link is gone. The
admin page rides unchanged — it is how a binding is moved without the
CLI — and gains nothing here; its store column is 005 phase 4's. The
tutorial stays with `uireg serve`, whose reader is a person on their
own machine with the scaffold one command away.

## 4. Security

The stance of README.md, "This is not a sandbox", carries over whole,
and this feature adds one line to it rather than closing anything:

- **There is still no auth.** Anyone who reaches the port may publish
  a component and bind a key; the loopback refusal and the insecure
  flag are the whole of the defence, as they are for `serve`.
- **TLS does not change that.** A self-signed pair keeps the wire
  private; it authenticates no caller. The help text of `--cert` says
  so in those words.
- **The feedback directory is a write surface**, exactly as 004
  section 11 states it, and the same two-flag warning applies.

## 5. The deploy

The image in `deploy/` gains the second binary; which one runs is the
compose service's command. The compose file names `uireg-registry`
with one volume for the root — the TLS pair lives under it, so a
restart keeps the certificate — and one port. `deploy/README.md`
documents both services and stays the page.

## 6. Not in this feature

Auth, argued above. Write federation. The playground
([008](../008-playground/prd.md)), the IDE
([010](../010-ide-mcp/prd.md)) and the CLI
([011](../011-cli/prd.md)). Any change to the wire or the stores:
this is an assembly, and 005 owns the seam.
