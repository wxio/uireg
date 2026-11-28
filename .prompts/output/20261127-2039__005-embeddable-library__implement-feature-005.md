Feature 005, the embeddable library, is built: all seven phases
landed on branch `005-embeddable-library`, one commit per phase,
`task test` green after each. Written retroactively at the run's end,
with the final commit's time.

## What landed, phase by phase

1. **The seam** (f79aa0f) — `go/registry`: the `Store`/`Writer`
   interfaces, the value rules (`CheckName`, `CheckVersion`, `KeyOf`,
   `BindingOf`, `SelectorOf`), and the resolution rule as
   `registry.Resolve`. The disk store implements both interfaces; the
   server calls the interfaces. No behaviour change.
2. **The built-in store** (0eca521) — `FSStore` over an `fs.FS`, the
   `--components` layout, every digest checked at open; a test host
   embeds the fixture with `go:embed` and reads it byte-for-byte.
3. **The dynamic store** (68397ec) — `DynStore.Add`/`Remove`;
   `CheckMembers` is the one digest verifier for every store;
   `Unpack` moved from `go/server` to `go/registry`. The archive
   wrapper settled: the publish route's gzip tarball, no zip reader.
4. **The resolver** (a2fddec) — ordered named stores; the first store
   with a hit wins; hits and errors answered apart; `index.json`
   gains a parallel `stores` array; the admin page shows the column.
5. **The browser-store analysis** (aa48d39) —
   `docs/kb/browser-store.md` costs the two shapes. **The open
   decision moved**: one protocol both ends speak, realized by 009's
   wasm module; 005 builds nothing in the browser. Decided in the
   run; flagged in the PRD for review.
6. **The upstream store** (e4a0d85) — `go/registry/upstream`,
   read-only over another instance's `/v1/` through `go/client`;
   `uireg serve --upstream <url>` is the first composed assembly. The
   phase-4 open closed: a down store no longer 500s
   `/v1/bindings.json`.
7. **The close** (aa81b35) — the library in README.md, AGENTS.md,
   overview.md and the tutorial; the PRD status says built.

## The decisions to review

- The browser-store call (phase 5) is the one that was yours: the
  PRD carries "Decided 2026-11-27 by the implementation run; review
  this call."
- `server.Config` carries `Store` and `Writer` apart, so a read-only
  assembly can exist.
- Store renames `Put`→`Publish`, `File`→`Member`; the moved names
  left no aliases behind.
- A duplicate name+version in two stores shows twice in the index,
  per PRD section 3.

Everything is committed on the feature branch; nothing further is
staged.

20261127 - 20:39 **Next**: review the browser-store decision in the 005 PRD.
