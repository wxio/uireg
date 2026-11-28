Feature 008, the playground, is built: all four phases landed on
branch `008-playground` (cut from 007's tip), one commit per phase,
the Go and web gates green after each. Written retroactively at the
run's end, with the final commit's time.

## What landed, phase by phase

1. **The page** (295187e) — `web/playground`, the third package of
   the web workspace, in Solid like adl-ui. Three panes: source
   (read-only, sample picker), form (the PRD's three states), value.
   Three samples — `ui_cust_comp.Geoloc`, `ui_date.Date` (matching
   the example components on purpose) and `demo.Order` — compiled by
   `adlc` at build time, the AST JSON committed so a checkout without
   `adlc` builds.
2. **The service** (6efaa28) — `go/cmd/uireg-playground` serves the
   built page by `go:embed`; `--addr` and `--registry`; the binary
   serves `/config.json`, the page's `?registry=` overrides it. The
   not-a-sandbox warning is on the page's face. `task
   playground:site` builds the page into the embed directory; a
   committed placeholder answers 503 on a fresh checkout.
3. **The loader and the bar** (63c2879) — the proof page's chain:
   resolve, fetch, digest, blob, import; a registry hit plugs into
   the form through adl-ui's custom path; an import map and shim
   entries share the page's one Solid copy. The bar names type,
   component, version and store — store blank against an index
   without the field. A scripted hand pass ran end-to-end against a
   seeded registry; a flipped digest refuses loudly.
4. **The close** (3c63061) — the playground beside the services in
   the docs; `web/` holds three packages; the PRD status says built.

## The decisions to review

- Registry wiring by `/config.json`, not index.html substitution, so
  the built artifact is never mutated.
- `preserveEntrySignatures: 'allow-extension'` in the Vite config is
  load-bearing: without it the shim exports mangle and a loaded
  component cannot read `createSignal` by name.
- The resolve asks for every decl of the sample's AST (minus
  `sys.*`), so nested bound types light up too.
- Port 8100; env `UIREG_PLAYGROUND_ADDR`; `--registry` shares
  `UIREG_URL` with the CLI on purpose.
- Deferred by the PRD: the in-tab compiler (waits on the adl-go
  release); a real-browser click-through could ride a Playwright pass
  later.

Everything is committed on the feature branch; nothing further is
staged.

20261127 - 22:04 **Next**: review the loader's import-map approach in web/playground.
