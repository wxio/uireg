All six features are built: 005, 007, 008, 009, 010 and 011 — 31
commits on six stacked branches, every phase one agent and one
commit, every gate green at every step. Each feature also has its own
output file in `.prompts/output/` (written per your mid-run
instruction, the first three retroactively with their final commits'
times).

## The branches

Each branch was cut from the previous feature's tip, so later
features see the code they build on. `plan` → `005-embeddable-library`
(7 commits) → `007-registry-service` (6) → `008-playground` (4) →
`009-wasm-registry` (5) → `010-ide-mcp` (7) → `011-cli` (3, one an
empty phase-3 record). Merging `011-cli` gets everything.

## What exists now

- **005**: `go/registry` is the library — Store/Writer, the value
  rules, FSStore, DynStore, one digest verifier, the ordered
  resolver with a `stores` column on index.json, and the upstream
  store; `serve --upstream` is the first composed assembly.
- **007**: `uireg-registry`, the deployable service — serve minus the
  tutorial, HTTPS by default from a generated pair, client
  `--ca`/`UIREG_CA`; the deploy image carries both binaries and the
  compose smoke ran for real.
- **008**: `uireg-playground` + `web/playground` — samples, form and
  value panes, the loader with the digest check, the registry bar.
- **009**: `uireg.wasm` — the registry in the page: three fed slots
  plus an upstream, the localStorage glue, `proof-wasm/`, and the
  four numbers measured (3.45 MB gzipped; TinyGo stays closed).
- **010**: `uireg-ide` + `web/ide` — the builder (001+002+003 built):
  CodeMirror, esbuild build route, drafts in pack layout, the publish
  door, the agent surface with release denied by default, and `/mcp`
  with eleven tools on the official SDK.
- **011**: the CLI audited client-only, an import test guarding it,
  and the docs naming the CLI as the deliverable.

## The decisions you should review first

1. **The browser-store open (005 phase 5) — I moved your tick.** One
   protocol both ends speak, realized by 009's wasm module; 005
   builds nothing in the browser. Flagged in the PRD as "Decided
   2026-11-27 by the implementation run; review this call."
2. **001's two opens settled inside 010**: the Solid transform
   (babel-preset-solid on the page, esbuild in Go — rung one of 001's
   own order) and tests-in-the-loop (no test runner in the loop; the
   checks route carries the static contract). Both annotated
   "(settled in the 010 run; review)".
3. **One sequencing miss, caught**: 010's publish door shipped one
   phase before tests-in-the-loop settled; phase 5 settled it.
4. **A supply-chain near-miss, blocked and fixed**: a phase-2 agent
   let pnpm write a release-age exclusion for a day-old
   @babel/standalone; the commit was refused and the dependency is
   now pinned to 7.29.15 inside the policy. No exception is in the
   tree.
5. **HTTPS defaults (007)**: 2-year self-signed pair, half a pair on
   disk refused; beyond the PRD, `UIREG_CERT`/`UIREG_KEY` env vars
   exist — drop if unwanted. serve's compose volume was renamed, so
   an existing deploy's old volume would attach to the new service.
6. **Committed generated artifacts**: adlc AST JSON for
   playground/ide samples, and transformed example fixtures under
   `go/idecmd/testdata/` with a drift gate. The latter brushes the
   "no built JS committed" note — your call.
7. **009's Node-fetch shim** leans on an undocumented Go detection
   detail (go.dev/issue/57613), named in the script.
8. **003's question 1 was attempted scripted, not model-driven** — no
   LLM ran; the PRD says so.
9. **Pre-existing, not from this run**: committed transcripts under
   `.prompts/history/000-meta-aliases/` contain workspace paths;
   review before anything goes public.

Still with you: 002's draft tick (evidence is in), 003's question 2
(no DOM render signal), and three browser hand passes (playground
pixels, proof-wasm checks 1–6, the IDE preview).

The full 96-entry decision log is in the per-feature output files;
nothing is staged; the working tree is clean but for `.prompts/`.

20261128 - 22:56 **Next**: review decision 1 (the browser-store call), then say which branches to merge.
