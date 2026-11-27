# The browser-side store: one library, or a second resolver

**The wasm registry ([009](../features/009-wasm-registry/prd.md)) is
the browser-side store.** One Go library compiles to the binary and
to the page, so one protocol both ends speak — shape (b) of
[005's PRD section 4](../features/005-embeddable-library/prd.md). A
client resolver in TypeScript — shape (a) — writes the resolution
rule, the digest check and the unpack a second time, and a second
registry to keep true is the one cost this repository always refuses.
On this analysis, feature 005 builds nothing in the browser. This
page costs the two shapes; the decision lives in 005's PRD, not here.

The world calls a side-loaded component a **local override** — Chrome
DevTools' "Local Overrides", single-spa's
[`import-map-overrides`](https://github.com/single-spa/import-map-overrides)
— and calls code that runs unchanged on the server and in the page
**isomorphic** or **universal**. This tree says "side-load" for the
first and "one protocol both ends speak" for the second.

Written 2026-11-27. Sources read the same day: the
`import-map-overrides` README (main branch), the
[Go wiki's WebAssembly page](https://go.dev/wiki/WebAssembly), and
009's PRD and plan. It decides nothing; the decision is 005's PRD
section 4's.

## 1. The question

A side-loaded package lives in the page's own storage and never
reaches a server. The resolver's order puts it first, so an override
beats every published binding. The store therefore lives where the
page is, not behind the Go interface, and the resolver spans the
wire. Two shapes can hold it:

- **(a) a client resolver over the server's**: a small TypeScript
  resolver holds the local store and falls back to `/v1/resolve`.
- **(b) one protocol both ends speak**: the store interface and the
  resolver of `go/registry`, present in the page, with the server as
  one more store.

## 2. Shape (a): a client resolver over the server's

**What it buys.** It is small — a few hundred lines of TypeScript —
and it ships against the service that runs today. The page pays a few
kilobytes, not a wasm module. The order is local-then-server, fixed,
and that order is right for the override use.

**What it costs.** The small resolver is not small logic. It must
hold, in a second language:

- the resolution rule: the key order within a store, and the store
  order over the key order (005 section 3);
- the digest rule: SHA-256 per member, the archive refused whole on a
  mismatch (`go/pack`'s rule, `registry.CheckMembers`);
- the unpack: the tarball reader with its caps and its path guards,
  which 005 phase 3 moved into `go/registry` precisely so there is
  one.

The wire types already exist in TypeScript — the protocol generates
both ends — so the duplication is the logic, not the types. Each rule
then has two homes. A fix lands twice, the tests double, and the two
drift. 009's own glance names this cost and refuses it for the whole
registry; shape (a) accepts it for the hardest third.

**The precedent is thinner than it looks.**
`import-map-overrides` is shape (a) at the import-map layer:
overrides in `localStorage`, a dev-tool UI, and its README calls it
"a developer experience enhancement and dev tool". It works because
an import-map override is a URL swap with no verification. A `uireg`
side-load carries a manifest, members and digests, so the client half
is a registry, not a URL swap.

## 3. Shape (b): one protocol both ends speak

**009 already is this shape.** The module compiles `go/registry` with
`GOOS=js GOARCH=wasm`, composes the local, dynamic and built-in
stores where the page is, and takes an upstream registry as one more
read-only store — `net/http` under `js` rides the page's own `fetch`
(the Go wiki documents the bridge). The glue feeds the local store
from the page's storage through the same `add` the dynamic store
uses. The resolution rule, the digest rule and the unpack run as the
same compiled code on both ends. There is one registry to keep true.

**What it costs.** Weight and wait. A minimal standard-toolchain
module is about 2 MB raw, and 10 MB+ is common with libraries (the Go
wiki's numbers); 009 phase 5 measures the real figure, and TinyGo is
the named runner-up if it offends. And the shape ships with 009, not
today — though 009 is next in the implementation order, so the wait
is short, and shape (a) would buy weeks at the price of a permanent
second implementation.

**The server case wants the same shape, loaded lazily.** 005 section
4 asks whether a server-backed page wants shape (b) or a smaller one.
Side-loading is off by default (section 6), so a production page
never fetches the module; a page pays the module's weight only when a
person turns the dev surface on. If 009's measured number offends
even there, a client resolver can open later — as a cache over a
settled protocol, with the Go library as the reference to test
against, not as a second source of truth.

## 4. The storage under the store

The store's contract does not name the storage; the glue chooses it
(009 section 4). The facts that bound the choice:

- [`localStorage`](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage)
  holds strings only, about 5 MiB per origin, read synchronously on
  the main thread. Base64 adds a third to every archive. It is enough
  for a dev override of tens of kilobytes and wrong for megabytes.
- IndexedDB holds bytes, asynchronously, under a far larger quota. A
  page that side-loads large archives wants it.

Whichever holds the bytes, the digest is checked before a byte is
served. Storage is not trusted: a stale or edited entry fails the
same check a wire fetch does.

## 5. What the page says about a side-load

A side-loaded component is untrusted by design and runs with the
page's full authority. README.md's "This is not a sandbox" already
says this of every component, and a side-load skips even the publish
step. So the page says it plainly: the bar marks `local` on every hit
the local store answers, and the page draws the mark, not the
component. The hash check catches corruption, not hostility.

## 6. What a host may turn off, and the default

Side-loading is a development surface. **The default is off.** A host
page composes the local store only when it asks for it at
initialisation, and off is a legal, expected configuration — the
`import-map-overrides` README takes the same stance for the same
surface. Two things do not turn off while the store is on: the digest
check, and the `local` mark on the bar.

## 7. The costs, side by side

| cost                  | (a) client resolver        | (b) one protocol, via 009    |
|-----------------------|----------------------------|------------------------------|
| code 005 writes       | a TS resolver and verifier | nothing                      |
| second implementation | the rule, digest, unpack   | none                         |
| bytes on the page     | a few kB of TS             | ~2 MB wasm; 009 measures     |
| ships                 | now, over `/v1/resolve`    | with 009, next in order      |
| composes              | local-then-server, fixed   | local, dynamic, built-in, up |
| no server at all      | no                         | yes                          |
| a fix lands           | twice                      | once, tested once            |
