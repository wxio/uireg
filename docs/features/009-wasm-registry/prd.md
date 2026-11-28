# 009-wasm-registry: the registry as a wasm module

This feature specifies **the registry compiled to WebAssembly, as a
standalone module a host page embeds**. A host application loads the
module in its page, hands it the stores it wants — a built-in set
packed at build time, archives the host supplies at run time (a
base64 zip is the working form), the page's browser local storage for
side-loading — and resolves components with no server route at all.
An upstream registry, when the host names one, is a fetch from inside
the module, read-only and hash-verified.

**The module is one more assembly of 005's library**, in the sense
`serve` is: the store interface and the resolver are 005's; this
feature is the wasm build, the JS API the host calls, and the fences
— what a module in a page may not do (no filesystem, no listener),
and what it must verify before it serves a byte.

**Status.** Reserved 2026-11-27, as a stub, in the breakup of the
proof-of-concept host; the PRD and [plan.md](plan.md) written later
the same day. Phase 1 of the plan is built, 2026-11-27: the
`go/cmd/uireg-wasm` stub main, `task wasm`, and the codec round-trip
under Node. Phase 2 is built the same day: the constructor and the
six methods of section 2 over the three fed slots, tested under Node.
Phase 3 is built the same day too: `config.upstream` wires 005 phase
6's store as the last slot, proven under Node against a live registry
by `task wasm:test:upstream`. Phase 4 is built the same day: the
glue's local-storage feed and the proof page `proof-wasm/`, the feed
proven under Node by `task wasm:test:glue`; the browser hand pass is
the one open check. Phase 5 is built 2026-11-28: the four numbers of
section 5 are measured and recorded there, and the docs close the
feature — **the feature is built**. It followed
[005](../005-embeddable-library/prd.md)'s store interface directly —
phases 1 to 4 of 005's plan, and phase 6 for the upstream — and the
host repository's embedding feature follows it. A host repository's
page embedding this module is that host's own feature, not this
one's. The decisions below were defaults to review; section 5 now
holds what they measured.

## Decisions at a glance

### the toolchain

- [x] **the standard Go toolchain, `GOOS=js GOARCH=wasm`**
      (section 1): correctness first, the toolchain is pinned
      already, and `net/http` under `js` rides the page's own
      `fetch`, so the upstream store of 005 works inside the module
      with no new code
- [ ] TinyGo: smaller output, but the generated codecs and the
      stdlib must be proven there first; it is the iteration if the
      measured bytes offend, not the starting point — and section 5
      item 1 measured them as tolerable, so the door stays closed
      today
- [ ] a TypeScript rewrite: a second registry to keep true, which is
      the one cost this repository always refuses

### the API's boundary

- [x] **ADL JSON text in, ADL JSON text out; members as bytes**
      (section 2): the wire of `adl/uireg.adl` is the one codec, and
      a `Uint8Array` is the one honest shape for a member
- [ ] structured JS objects: a second codec, drifting from the first
- [ ] a worker and a message protocol: a transport the host should
      choose, not the module; the API must not preclude it

### how components reach the module

- [x] **as data, at run time: every store is fed through the API**
      (section 3). One prebuilt `uireg.wasm` ships; a "built-in" set
      is archives the host's page bundles and hands over at init
- [ ] by `go:embed` at the host's own wasm build: every host then
      runs a Go toolchain to change a component
- [ ] upstream only, no local stores: the module is then a verifying
      proxy, and the offline case — the module's whole point — dies

### the local storage store

- [x] **the glue feeds it** (section 4): a small JS module beside the
      wasm reads the page's storage and hands each side-load through
      the same call the dynamic store uses. The module itself touches
      no DOM and no storage
- [ ] the module reads `localStorage` through `syscall/js`: a fence
      broken for no gain
- [ ] wait for 005 section 4's analysis: that open end is about a
      page against a server, and here there is no wire — waiting
      would block the module's point. The build here informs that
      analysis

### the fences

- [x] **the module touches nothing it is not handed** (section 4):
      no filesystem, no listener, no DOM, no storage; the one network
      call is the named upstream; every member's digest is checked
      before its bytes cross the API
- [ ] trust the page: true — the page already runs with full
      authority — and beside the point; the fence is what keeps the
      module auditable

## 1. The build

A new main package, `go/cmd/uireg-wasm`, compiled with
`GOOS=js GOARCH=wasm` by a `task wasm` target. The build's output is
three files, landing where the host's page can copy them:

| file            | what it is                                       |
|-----------------|--------------------------------------------------|
| `uireg.wasm`    | the module: 005's stores and resolver, the API   |
| `wasm_exec.js`  | the Go runtime's glue, copied from the toolchain |
| `uireg-wasm.js` | this feature's glue: load, API, storage feed     |

The module's tests run under the same `GOOS=js` with Node as the
runner, which the dev shell holds, so the wasm build is tested in CI
and not only by hand.

## 2. The API

The glue exports one constructor; everything after it is a method on
the registry it returns. Values cross as ADL JSON text — the wire of
`adl/uireg.adl`, one codec — and members cross as bytes:

```js
import { createRegistry } from './uireg-wasm.js';

const reg = await createRegistry({
  upstream: 'https://registry.example:8099',  // optional
});
await reg.add('built-in', archiveBytes, bindingsJson);
const answer = JSON.parse(await reg.resolve(askJson));
const bytes  = await reg.member(name, version, path);
await reg.remove('built-in', name, version);
const index  = JSON.parse(await reg.index());
```

- **`add` names its store**: `'local'`, `'dynamic'` or `'built-in'`,
  the three fed slots. The order among them is fixed — local, then
  dynamic, then built-in, then the upstream, the order 005's
  composition decision names — so a host cannot accidentally bury its
  own override. The Go library lets a host order stores freely; this
  assembly deliberately does not.
- **`resolve` answers hits with an empty base.** There is no URL to
  fill; the page's loader reads members through `member` and builds
  blob URLs, and must not join the base.
- **`member` answers bytes only after the digest check**, the same
  rule every store keeps (005 sections 2 and 5).
- **`index` carries the store field** of 005 phase 4, so a bar in the
  host's page names the store that answered, as the service's bar
  does.

## 3. The stores, as data

005's four stores map onto the module like this:

| 005's store   | in the module                                    |
|---------------|--------------------------------------------------|
| database      | none: a page has no disk                         |
| built-in      | archives the page bundles, `add`ed at init       |
| dynamic       | archives the host app hands as its model changes |
| local storage | archives the glue feeds from the page's storage  |
| upstream      | a URL at init; 005 phase 6's store, unchanged    |

An archive is one packed component — the package the publish route
reads — with the bindings it answers, and the verifier is `go/pack`'s
digest rule, the same one every store keeps. The working form at this
boundary is a zip, base64 where it travels as text; the archive
settles its final wrapper in 005 phase 3, and this feature inherits
the answer.

## 4. The glue and the fences

The glue, `uireg-wasm.js`, does three jobs and no more: load and
start the module, expose the API of section 2, and feed the local
store — read the page's storage at init, hand each side-load through
`add('local', …)`, and write back when the page side-loads or
removes one.

The fences, stated as what the module may not do:

- **No filesystem, no listener.** The module serves bytes to its
  caller and nothing else.
- **No DOM, no storage.** The glue owns the page; the module owns the
  registry. A module that reaches into the page cannot be audited by
  reading its API.
- **One network destination.** The named upstream, or nothing. Every
  other byte arrives through `add`.
- **No unverified byte crosses the API.** `add` refuses an archive
  whose digests do not match; `member` re-checks before it answers.

What the fences do not claim: a sandbox. A component the page loads
from this module runs with the page's full authority, exactly as one
loaded from the service does — README.md's "This is not a sandbox"
travels with the module, and the host page's bar says where each
component came from.

## 5. What this feature must answer

Measured 2026-11-28, in phase 5, on the public fixture
`go/registry/testdata/components/widget` — the package the glue tests
and the upstream harness seed. The runner is the dev shell's Node
v24.22.2, on one developer machine; each number's method sits beside
it.

1. **The module's bytes: 13,447,392 raw, 3,454,248 gzipped** — the
   `task wasm` build as it ships, by `stat` and `gzip -9`. Trimming
   does not pay: `-trimpath -ldflags="-s -w"` saves 2.3% raw and
   1.8% gzipped, so the task stays plain. Phase 1 reported 2.0 MB
   and phase 4 reported 13 MB, and both were real: the phase 1
   commit's stub main — the runtime and `syscall/js`, no API —
   builds to 2,024,758 bytes with the same toolchain today, and the
   growth is the API, not a flag. A probe that adds 005's resolver
   and dynamic store builds to 3.95 MB; one that adds the upstream
   client — `net/http` and `crypto/tls` — to 8.93 MB; the full
   module, with the archive reader, the digest check and the codecs,
   is the 13.4 MB above. **The number does not open the TinyGo door
   today.** The module is fetched once per page and served immutable,
   and 3.4 MB gzipped is tolerable for the offline and development
   surface it serves. A maintainer who needs it on a narrow link
   reopens the TinyGo task of [plan.md](plan.md), knowing that about
   five of the thirteen megabytes are the upstream's `net/http` and
   `crypto/tls`.
2. **Init to first resolve: about 147 ms, cold.** Five cold Node
   processes, each timing `createRegistry` over the module's bytes,
   one `add` of the widget archive into built-in, and the first
   resolve: 136 to 186 ms end to end, median 147 ms. The medians
   split as 131 ms to instantiate and start the module, 13 ms for
   the add, 2.5 ms for the first resolve.
3. **A resolve answers in 0.40 ms and a member read in 0.26 ms —
   under half the service's same numbers.** Warm medians of 200
   calls each in the module, against `uireg serve` on loopback
   answering the same resolve and the same member over HTTP from
   Node's fetch: 0.93 ms and 0.76 ms. The member is the fixture's
   81-byte `component.js`, the same bytes on both sides, so the
   comparison is the call path and not the payload.
4. **Yes: the codec round-trips byte-for-byte with the native
   build.** Two proofs. `codec_test.go` drives one value of every
   `adl/uireg.adl` type across the js boundary — encode, JSON.parse,
   JSON.stringify, decode, re-encode — and the bytes match at every
   step, green in `task wasm:test`. And one value of every type,
   encoded by a native build and by a `GOOS=js` build of the same
   probe, diffs clean: 1,315 bytes, identical.

## 6. Not in this feature

The host page's embedding — the loader, the bar, the import map —
which is the host repository's own feature. A service of any kind.
Write federation: `add` is the only door in, and publish does not
cross to the upstream. The IDE and the CLI. Any change to the store
interface: the module is a consumer of 005, and a need it finds there
goes back as a 005 change, not a fork here.
