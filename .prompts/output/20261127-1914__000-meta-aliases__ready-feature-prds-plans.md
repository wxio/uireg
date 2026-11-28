All six features are ready to implement. Twelve files: six PRDs
updated, 005's plan filled, five plans written new. Nothing is
staged; the closed-source grep over the edited files finds nothing.

## What each feature got

- **005** — the six empty sections written from the code as it is:
  the `Store`/`Writer` interface pair, the four stores (built-in
  rides the `--components` convention; one digest verifier for all),
  the resolution order, the upstream store over `go/client`. The
  plan's skeleton is now concrete bullets with a done-when per phase.
  **Section 4 stays open**, as the plan requires; phase 5 writes
  `docs/kb/browser-store.md` and the tick moves with you.
- **007** — five decisions, six sections, five phases. Defaults I
  chose: its own binary `go/cmd/uireg-registry`; HTTPS by default
  from a generated self-signed pair under the root; landing and admin
  ride, the tutorial stays with `serve`; **auth deferred** with the
  reason written; one deploy image for both binaries.
- **008** — four new decisions beside the two inherited ones. The
  sharpest: **the source pane is read-only with a sample picker**
  until the in-tab compiler lands — an editable pane over a
  build-time AST would re-teach the falsehood section 1 kills. The
  page is `web/playground`, embedded in `go/cmd/uireg-playground`.
- **009** — the thin stub is now a full PRD: standard Go toolchain
  (TinyGo only if the measured bytes offend), ADL JSON at the API
  boundary, **every store fed as data so one prebuilt `uireg.wasm`
  ships**, the glue feeds localStorage, the fences stated as what the
  module may not do. Section 5 is four numbers to measure, not
  promise.
- **010** — packaging decisions over 001–003: binary
  `go/cmd/uireg-ide`, **drafts under the service's own root** (this
  proposes the answer to 002's open draft end — 002's tick is
  untouched and moves with you), MCP as streamable HTTP on the same
  port, preview on the IDE's origin. The plan's phases execute
  001→002→003 in order and settle 001's Solid-transform open inside
  phase 2.
- **011** — `uireg` keeps its name and keeps `serve`; `/v1/`-only
  through `go/client` (true today — the `go/store` imports are value
  helpers, which 005 phase 1 rehomes); no `uireg test`; one template,
  grown on demand. The plan is deliberately small: an import audit,
  docs, and two bullets that follow other features.

## The three calls to review first

1. **Separate binaries** for the services (007/008/010) while
   `uireg` stays CLI-plus-`serve`.
2. **Store order outranks key order** in 005 section 3 — an override
   that can lose is not an override — and the store's name travels on
   `index.json`, not the wire.
3. **HTTPS-by-default with a generated pair** in 007, which pulls
   `--ca`/`UIREG_CA` into `go/client`.

Everything is in the working tree, nothing is staged. One next
action: review 005's PRD sections 1 and 3 — they anchor everything
else — then say "do 005 phase 1".

20261127 - 19:14 **Next**: review 005 sections 1 and 3, then say "do 005 phase 1".
