# 005-embeddable-library: the registry as a library

This feature specifies **the registry as an embeddable library**, in
addition to the web service it is today. An application embeds the
registry: it serves components to its own page, from stores it
chooses, and may speak to upstream `uireg` instances or stand alone.
`uireg serve` becomes one assembly of the library — the one that
stores in a database directory and listens on a port — and loses
nothing. The proof that the interfaces hold is the set of assemblies
built on nothing but this library: the registry service
([007](../007-registry-service/prd.md)), the playground
([008](../008-playground/prd.md)) and the wasm module
([009](../009-wasm-registry/prd.md)).

[`../../overview.md`](../../overview.md) is the argument for the
registry; this feature is the argument for its shape.

**Status.** Not started. Written 2026-11-27, as a stub. **First in
the implementation order**: this feature, then the wasm module
([009](../009-wasm-registry/prd.md)); after 009 the work moves to the
host repository's embedding feature, and the other assemblies follow
on demand. The decisions below are defaults to review, not settled;
the storage concern and the federation concern each carry an open
end.

## 0. Blockers

**0.1 The in-browser ADL compiler cannot live in this repository.**
The research page that compiles ADL text in the tab builds
`adlc.wasm` from an unreleased adl-go branch, `port-adlc-to-golang`,
through a `replace` to a checkout beside it. A clone of this
repository must build what it holds, and there is no released version
to pin, so that page stays outside this repository. It blocks no
phase of this feature; it bounds the playground
([008](../008-playground/prd.md)), whose page loads an AST built by
`adlc` at build time — the flake pins `adlc` already. **The fix:**
adl-go releases the port; the in-tab compiler then moves in, as a
feature of its own. Recorded 2026-11-27, on the first feature in the
implementation order.

## Decisions at a glance

### what the library is

- [x] **a Go package the binary is one caller of** (section 1): the
      registry's operations — publish, bind, resolve, index — behind
      an interface, with the HTTP routes as one adapter over it. A
      host application mounts the routes on its own mux, or calls the
      operations directly
- [ ] a second binary the host shells out to: a process boundary where
      the host wanted a function call
- [ ] the HTTP service alone, and every host runs it as a sidecar: the
      answer today, and the reason this feature exists

### the component storage model

- [x] **a pluggable store interface, with four implementations**
      (section 2):
      **built-in** — components embedded in the host's binary at build
      time;
      **dynamic** — components the host application supplies at run
      time, from its own model or rules, as an archive it hands over
      (a base64 zip is the working form);
      **browser local storage** — side-loaded components the page
      holds locally, which never reach a server;
      **database** — the content-addressed store the web service uses
      today
- [ ] the database store alone, and every host runs a database: the
      store today, and a cost an embedded host should not pay
- [ ] a filesystem convention instead of an interface: it answers the
      built-in case and none of the others

### where the stores compose

- [x] **a resolution order the host configures** (section 3): the page
      asks one resolver; the resolver asks its stores in the host's
      order — local storage first for a side-loaded override, then
      dynamic, then built-in, then an upstream registry. The bar on
      the page names the store that answered
- [ ] one store at a time, chosen at start-up: no side loading over a
      built-in set, which is the main embedded use
- [ ] the page merges stores itself: four stores' logic in every host
      page

### the browser-side store

- [ ] **open**: the local-storage store lives in the page, not behind
      the Go interface, so the resolver spans the wire. Where the
      split sits — a client resolver over a server resolver, or one
      protocol both ends speak — needs its own analysis before the
      tick (section 4)

### federation, the upstream registry

- [x] **an upstream is one more store, read-only** (section 5): a
      resolver entry that answers from another `uireg` instance's
      `/v1/` routes, with the same verification the loader does today.
      Publish does not federate in this feature
- [ ] two-way sync with an upstream: a distributed-systems feature
      wearing a library feature's number
- [ ] none: an embedded registry is an island, and side loading is the
      only way in

### what this feature does not change

- [x] **the component contract and the wire** (section 6): a component
      built for the service today loads from any store unchanged. The
      scaffold, the templates and the examples are untouched
- [ ] revise the contract while the ground is open: two migrations for
      the price of two

## 1. The library and the binary

To write when the work starts. The seam to cut along: the store, the
operations over it, the HTTP adapter, and the serve command's wiring,
in that order.

## 2. The four stores

To write when the work starts. Each store's page: what it holds, who
writes it, what survives a restart, and what the bar on the page says
when it answered.

## 3. The resolution order

To write when the work starts.

## 4. The browser-side store, the open half

To write before the tick moves. The side-loaded store holds untrusted
code by design; what the page says about that, and what a host may
turn off, is the heart of this section.

## 5. The upstream store

To write when the work starts.

## 6. What holds still

To write when the work starts.
