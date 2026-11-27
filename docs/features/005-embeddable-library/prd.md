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

**Status.** Built: all seven phases of [plan.md](plan.md) landed
2026-11-27. `go/registry` holds the interfaces, the value rules, the
resolution rule, the built-in and dynamic stores and the resolver;
`go/registry/upstream` is the read-only store over another instance;
`uireg serve --upstream <url>` is the first composed assembly, and
`serve` without it answers unchanged. The browser-side store builds
nothing here: the wasm module ([009](../009-wasm-registry/prd.md))
realizes it. Written 2026-11-27 as a stub; sections 1 to 6 written
later the same day, and [plan.md](plan.md)'s phases filled with them.
**First in the implementation order**: this feature, then the wasm
module ([009](../009-wasm-registry/prd.md)); after 009 the work moves
to the host repository's embedding feature, and the other assemblies
follow on demand. The decisions below are defaults to review; the
browser-side store (section 4), the one that stayed open, was decided
2026-11-27 by the implementation run on
[kb/browser-store.md](../../kb/browser-store.md)'s analysis — the one
call flagged for the maintainer's review.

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
      (the gzip tarball `uireg pack` writes; base64 is the caller's
      wrapper);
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

- [x] **one protocol both ends speak, realized by the wasm module
      ([009](../009-wasm-registry/prd.md))** (section 4): the Go
      library compiled to the page is the browser-side store — the
      local store fed by 009's glue, the server one upstream entry —
      so this feature builds nothing in the browser.
      [kb/browser-store.md](../../kb/browser-store.md) is the
      analysis. Decided 2026-11-27 by the implementation run; review
      this call.
- [ ] a client resolver over the server's: small and first to ship,
      but it writes the resolution rule, the verifier and the unpack
      a second time, in TypeScript; open it later as a cache over the
      settled protocol if 009's measured weight offends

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

The cut makes four packages of today's three, each with one job:

| package       | after the cut                                       |
|---------------|-----------------------------------------------------|
| `go/registry` | the interfaces, the resolver, the shared rules      |
| `go/store`    | the disk tree, unchanged: the **database store**    |
| `go/server`   | the HTTP adapter: read, call the registry, answer   |
| `go/servecmd` | one assembly: flags, loopback refusal, seed, listen |

The seam is already visible in the code. `go/store` holds the
operations — `Resolve`, `Put`, `Bind`, `Unbind`, `Index`, `Get`,
`File` — and `go/server` is a thin layer that reads a request, calls
one method, and writes the answer. This feature names the seam as two
interfaces in `go/registry`, so a second store can stand where the
disk store stands today:

```go
// Store is the read side every store answers. The reads return
// errors because a store may cross the network (section 5).
type Store interface {
	Index() ([]Component, error)
	Bindings() ([]uireg.Binding, error)
	Manifest(name, version string) (uireg.Manifest, error)
	Member(name, version, path string) ([]byte, error)
	Resolve(ask uireg.Ask) (uireg.Answer, error)
}

// Writer is the write side only some stores have. A read-only store
// does not implement it, so a publish to one is refused by the
// compiler, not at run time.
type Writer interface {
	Publish(m uireg.Manifest, files map[string][]byte) error
	Bind(b uireg.Binding) error
	Unbind(k keys.Key) (bool, error)
}
```

Five rules the cut follows:

- **The resolution rule is written once**, in `go/registry`, as a
  function over a store's own bindings and versions. Every local
  store answers `Resolve` through it; the upstream store is the one
  that answers remotely (section 5), which is why `Resolve` is on the
  interface and not only on the resolver.
- **`Answer.base` stays the adapter's.** A store answers hits with no
  base: the store does not know the URL it is served at, and an
  embedded host may have no URL at all — it reads `Member` and hands
  bytes to its page (009 is that host).
- **The shared value rules move with the interfaces.** `CheckName`,
  `CheckVersion`, `KeyOf`, `BindingOf` and `SelectorOf` are rules of
  the protocol, not of the disk; they move to `go/registry`, and the
  CLI packages read them there. No behaviour changes.
- **The adapter mounts on a caller's mux.** `server.New` already
  returns an `http.Handler`; it keeps doing so, over a
  `registry.Store` instead of a `*store.Store`. The caps, the CORS
  stance, the ETags, the pages and the feedback routes are the
  adapter's and do not move.
- **The binary keeps its manner.** `serve` builds the database store,
  wraps it, listens; the flags, the seed and the loopback refusal are
  untouched. Phase 1's done-when is the publish walkthrough answering
  unchanged.

## 2. The four stores

| store         | holds                             | written by     | survives a restart |
|---------------|-----------------------------------|----------------|--------------------|
| database      | the tree under `--root`           | publish, seed  | yes, on disk       |
| built-in      | an `fs.FS` fixed at build time    | the host build | yes, in the binary |
| dynamic       | packages handed over at run time  | the host app   | no                 |
| local storage | side-loaded packages, in the page | the person     | in that browser    |

**The database store** is today's content-addressed tree, renamed in
speech alone: blobs, one directory per version, `bindings.json`. It
is the one store `serve` assembles, and the only one with a disk.

**The built-in store** is read-only, over an `fs.FS` a host embeds
with `go:embed`. Its layout is the `--components` convention the seed
already documents: one unpacked package per directory, `manifest.json`
beside the members. Its bindings are the bare keys the manifests name,
as the seed binds them; a `bindings.json` beside the packages
overrides, for a host that wants ranges or scoped keys. Every
member's digest is checked when the store opens, so a broken embed
fails in the host's tests, not at the first resolve.

**The dynamic store** takes one packed component at a time, at run
time: the members the publish route reads — `manifest.json` and the
files it names — with the bindings the store should answer. The
wrapper was settled in the plan's phase 3 (2026-11-27): the archive is
the gzip tarball the publish route reads. `uireg pack` writes that
tarball already, and nothing in this repository writes a zip, so a zip
reader would be a second parser with no producer; the glance's "zip as
the working form" is corrected above. One reader serves every caller —
the unpack moved from `go/server` to `go/registry` with its caps and
its path guards, and the publish route, `uireg fetch` and `Add` all
read through it. The verifier is `go/pack`'s digest rule, checked
whole before a byte is served, the archive refused whole on a
mismatch, with the member named. The store takes bytes; base64 is the
caller's wrapper where the boundary is text, which is the wasm host of
009. A restart empties it, and that is its contract: the host's model
is the durable copy, and the host re-hands what it wants served.

**The local storage store** is the page's, not Go's, and section 4
holds it apart. It was the open half of this feature; the wasm module
of [009](../009-wasm-registry/prd.md) realizes it (section 4).

## 3. The resolution order

The host gives the resolver an ordered list of stores. For each type
in the ask, the resolver walks the list; **the first store that
answers a hit wins**, and the walk ends for that type.

**The store order outranks the key order.** A side-loaded bare
binding beats a built-in `user:` binding, because an override that
can lose to a stronger key is not an override. The key order of the
protocol — `user:`, `role:`, `flag:`, bare — holds within one store,
as it does today within the only one.

**The wire does not change.** `Answer` and `Hit` stay as
`adl/uireg.adl` writes them. The store's name travels on the index:
`GET /v1/index.json` is the one route whose body is the store's own
shape and not the ADL wire — it is an object, not a bare list, for
exactly this day — so each version entry gains the store that holds
it, and the bar on a page joins the resolve to the index to name the
store. A registry that predates the field answers an index without
it, and the bar's store column is blank, not wrong.

**Member reads walk the same order.** The adapter's file route asks
the stores in order for `name/version/member`, and the first that
holds the version answers. One name and version held by two stores is
a configuration defect, not a supported state: the index shows the
duplicate, and the digests in the winning manifest guard the page —
bytes from the wrong store fail the loader's hash check loudly. The
holes section of the plan names it.

**A store that errors is skipped, apart.** The library answers the
hits and the errors as two lists; a down upstream must not hide a
built-in's answer, and must not be hidden either. The HTTP adapter
logs the errors and answers the hits — the wire has no error field,
and does not grow one.

## 4. The browser-side store

**Decided 2026-11-27**: one protocol both ends speak, realized by the
wasm module ([009](../009-wasm-registry/prd.md)). The Go library
compiled to the page composes the stores where the page is, 009's
glue feeds the local store from the page's storage, and a server is
one read-only upstream entry — so this feature builds nothing in the
browser, and side-loading is off by default.
[kb/browser-store.md](../../kb/browser-store.md) is the analysis the
tick moved on. Decided 2026-11-27 by the implementation run; review
this call. The frame the analysis filled stands below.

**What it is.** A side-loaded package lives in the page's own storage
and never reaches a server. Its use is the override: run my build of
the datepicker against the real page, without publishing anything
anywhere. The resolver's order (section 3) puts it first.

**Where the split could sit.** Two shapes, and the analysis costs
them:

- **A client resolver over the server's.** A small resolver in the
  page holds the local store and falls back to the origin's
  `/v1/resolve`. The order is local-then-server, fixed; the server
  needs nothing. Small, and it ships first.
- **One protocol both ends speak.** The store interface of section 1
  mirrored in TypeScript, stores composed in the page, the server
  just one entry in the page's own list. It is 009's shape already —
  the wasm module composes stores where the page is — so the analysis
  must say whether the server case wants the same shape or a smaller
  one.

**What the page must say.** Side-loaded code is untrusted by design
and runs with the page's full authority — README.md's "This is not a
sandbox" already says so of every component, and a side-load skips
even the publish step. The bar marks `local` on every hit the store
answers, and the mark is drawn by the page, not by the component.

**What a host may turn off.** Side-loading is a development surface.
A host page decides whether its loader composes the local store at
all; off is a legal and expected configuration, and the analysis says
what the default is.

## 5. The upstream store

A read-only `Store` over another `uireg` instance's `/v1/` routes,
through `go/client`:

| method     | the route it reads                             |
|------------|------------------------------------------------|
| `Resolve`  | `POST /v1/resolve`, the ask forwarded whole    |
| `Index`    | `GET /v1/index.json`                           |
| `Bindings` | `GET /v1/bindings.json`                        |
| `Manifest` | the member route's `manifest.json`             |
| `Member`   | the member route, **the digest checked first** |

Four rules:

- **The verification moves inside.** `Member` answers bytes only
  after their SHA-256 matches the manifest's `FileRef` — the check
  the page's loader does today, now done where an embedded host gets
  it without a page.
- **Read-only by type.** The upstream store has no `Writer`; publish
  does not federate in this feature, and the compiler holds the line.
- **No cache in the first cut.** A version is immutable, so a member
  cache is safe to add later; the first cut fetches and says so. The
  bindings and the index are never cached: a binding is mutable.
- **A down upstream is an error, apart** (section 3), bounded by the
  client's timeout.

One note for 009: under `GOOS=js` the Go `net/http` transport rides
the page's own `fetch`, so this store works inside the wasm module
with no new code. The upstream entry is what makes an embedded
registry more than an island.

## 6. What holds still

- **The component contract.** One ES module, externals bare, values
  on `host`. A component built for the service today loads from any
  store unchanged; phase 2's test loads a fixture package from the
  built-in store through the same loader rules to prove it.
- **The ADL wire.** `adl/uireg.adl` does not change. The index route
  is the one answer that grows a field, and it is not on the wire.
- **The scaffold, the templates, the examples.** Untouched.
- **The pages, the feedback recording, the seed.** Untouched; they
  ride the adapter as before.
- **The CLI.** Untouched here beyond the moved value rules of section
  1; its own feature is [011](../011-cli/prd.md).
- **`uireg serve`.** Same flags, same answers. The one addition this
  feature allows itself is `--upstream <url>` in phase 6: the first
  assembly that composes two stores, and the cheapest end-to-end
  proof the resolver holds.
