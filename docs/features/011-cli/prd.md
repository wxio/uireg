# 011-cli: one CLI for the component's whole loop

This feature specifies **the CLI**: generate a component from a
template, build it, test it, publish it, bind it — one command-line
tool that works against any registry, local or remote, service or
embedded. `uireg new`, `publish` and `bind` exist today inside the
one binary; this feature is their home once the services split (the
2026-11-27 breakup of the proof-of-concept host): the CLI is its own
deliverable, and a person who never runs a service still scaffolds,
tests and ships a component with it.

**The scope to settle when it starts**: which of today's subcommands
move as they are; what `test` runs (the scaffold writes a Vitest
suite today); whether the CLI drives the registry through `/v1/`
alone, so it needs nothing but a URL; and what the templates grow —
more component shapes, and the host-package parameter as it works
today.

**Status.** Reserved 2026-11-27, as a stub, in the breakup of the
proof-of-concept host; the host-package decision below moved in from
the host repository's feature docs the same day, already landed. Not
started, and not scheduled: the implementation order is 005, then
009, then the host repository's embedding work; this feature follows
on demand.

## Decisions at a glance

### what a generated component imports

- [x] **a `--host-package` flag** on `new`, and one on `serve` that
      the scaffold defaults from (section 1): the templates and the
      examples hold a neutral placeholder, and a host passes its own
      specifier. Landed while the CLI lived inside the one binary
- [ ] a literal host specifier in the templates: correct while the
      repository is private, and a leak of a host's name on the day
      it is not
- [ ] a types package of `uireg`'s own: a third copy of types the
      host owns

## 1. The host package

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
