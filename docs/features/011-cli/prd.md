# 011-cli: one CLI for the component's whole loop

This feature specifies **the CLI**: generate a component from a
template, build it, test it, publish it, bind it — one command-line
tool that works against any registry, local or remote, service or
embedded. `uireg new`, `publish` and `bind` exist today inside the
one binary; this feature is their home once the services split (the
2026-11-27 breakup of the proof-of-concept host): the CLI is its own
deliverable, and a person who never runs a service still scaffolds,
tests and ships a component with it.

**Status.** Reserved 2026-11-27, as a stub, in the breakup of the
proof-of-concept host; the host-package decision below moved in from
the host repository's feature docs the same day, already landed. The
PRD and [plan.md](plan.md) were written later that day. **Built: all
three phases landed 2026-11-28.** Phase 1, the audit: the CLI
packages are client-only, and an import test holds them to it. Phase
2, the docs: `README.md` and the tutorial name the CLI as the
deliverable and `serve` as the local registry beside the deployed
services, and the tests stance of section 3 stands where the tutorial
documents the component's loop. Phase 3 is a record of what arrived
from elsewhere: `--ca` and `UIREG_CA` landed with
[007](../007-registry-service/prd.md) phase 2, in `go/client`, and a
second template waits for a second shape.

## Decisions at a glance

### the binary

- [x] **`uireg` is the CLI** (section 1): it keeps its name and its
      subcommands, and `serve` stays on board as the local registry —
      the dev loop's one process. The deployed services are
      [007](../007-registry-service/prd.md),
      [008](../008-playground/prd.md) and
      [010](../010-ide-mcp/prd.md)'s binaries
- [ ] a new `uireg-cli` beside the services: a rename that breaks
      every script and teaches nothing
- [ ] the CLI loses `serve`: the tutorial's first line is
      `uireg serve`, and a person's first registry should not need a
      deploy

### the protocol

- [x] **`/v1/` alone** (section 2): every subcommand that speaks to a
      registry goes through `go/client`, so a URL is all it needs —
      `serve`, the registry service, or a host's embedded adapter
      alike. This is true today; the plan's audit keeps it true
- [ ] direct store access for a local root: faster offline, and a
      second code path to keep true against the first

### tests

- [x] **the CLI adds no test runner** (section 3): the generated
      directory carries its own loop — Vitest, run by `pnpm test`,
      pinned by the scaffold's own flake — and a `uireg test` would
      wrap a toolchain this binary does not hold
- [ ] `uireg test` shells to pnpm: the door to revisit when the IDE's
      checks ([010](../010-ide-mcp/prd.md)) want one entry point

### the templates

- [x] **one component template, grown on demand** (section 4): a new
      shape is a new template directory carrying the same three
      load-bearing files; the host-package parameter works as landed
- [ ] a template per framework now: speculation ahead of a second
      framework

### what a generated component imports

- [x] **a `--host-package` flag** on `new`, and one on `serve` that
      the scaffold defaults from (section 5): the templates and the
      examples hold a neutral placeholder, and a host passes its own
      specifier. Landed while the CLI lived inside the one binary
- [ ] a literal host specifier in the templates: correct while the
      repository is private, and a leak of a host's name on the day
      it is not
- [ ] a types package of `uireg`'s own: a third copy of types the
      host owns

## 1. The subcommands and their homes

| subcommand                        | home, after the split       |
|-----------------------------------|-----------------------------|
| `new`, `pack`, `publish`, `bind`  | the CLI, client-only        |
| `unbind`, `list`, `show`, `fetch` | the CLI, client-only        |
| `resolve`                         | the CLI, client-only        |
| `feedback render`                 | the CLI; registry-less      |
| `serve`                           | the CLI: the local registry |

The services take nothing from this table; they are other binaries.
`serve` staying is the deliberate overlap: it is the registry a
person gets by typing one word, and 005 holds it to "one assembly of
the library" so it stays cheap to carry.

## 2. The protocol

The rule: **a subcommand that speaks to a registry speaks `/v1/`
through `go/client`, and nothing else.** `--registry` names the
base, `UIREG_URL` stands in where the flag is absent, and `--json` on
every subcommand but `serve` prints the one typed answer. The CLI's
imports of `go/store` today are value helpers alone — the name rules
and the binding constructors — and 005 phase 1 moves those into the
library's shared home, after which the CLI does not link the disk
store. The audit in the plan is the check that keeps the rule true as
subcommands grow.

One addition arrives from outside: `--ca` and `UIREG_CA`, the CA file
that trusts a self-signed registry service, land with
[007](../007-registry-service/prd.md) phase 2, in `go/client`, and
every subcommand gets them for free.

## 3. Tests

The component's test loop belongs to the component's directory: the
scaffold writes a Vitest suite, `pnpm test` runs it, and the
directory's own flake pins the toolchain. The CLI wraps none of that,
because a wrapper either pins a second copy of the toolchain or
breaks when the directory's one moves. The runner-up — `uireg test`
shelling to pnpm — is revisited when the IDE's checks want one entry
point, and not before.

## 4. The templates

One template today, and one is right: a second shape is added when a
second shape exists, as a sibling template directory. Whatever is
added, the three load-bearing files travel: `package.json`'s peer
rule, `vite.config.ts`'s externals, and the directory's `AGENTS.md` —
the rules that make the output a publishable unit. The scaffold's
parameters (`name`, `renders`, `api`, the host package) are the
template contract, and a new template takes the same ones.

## 5. The host package

A generated component imports its types from **the host page's import
map key** and never installs them: the component resolves the
specifier at run time, in the page. The scaffold's `AGENTS.md` says a
value import from that package is a defect, and `vite.config.ts`
marks the entries external. The specifier is a parameter:

| where         | what it holds                                   |
|---------------|-------------------------------------------------|
| `serve`       | `--host-package`, default `@host/adl-ui`        |
| `new`         | `--host-package`, defaulting from the server    |
| the templates | the placeholder, rendered from the flag         |
| the examples  | the placeholder, built with the flag            |
| a host        | its own specifier, passed where it runs `serve` |

## 6. Not in this feature

A subcommand that drives the library in-process instead of over
`/v1/`. Auth credentials: they arrive with the auth feature, in
`go/client`, as `--ca` does. Registration by source pointer:
[012](../012-source-modules/prd.md). The IDE's one-entry-point
checks: [010](../010-ide-mcp/prd.md)'s to raise.
