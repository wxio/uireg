# The playground: implementation plan

The checklist for [prd.md](prd.md). A bullet is ticked in the commit
that lands it.

## Legend

- `[ ]` not started
- `[~]` in progress — the bullet says what is missing
- `[x]` done and tested

## Before starting

- [x] The store column of phase 3 waits on 005 phase 4. Everything
      else here stands alone.
- [x] Read `web/adl-ui`'s exports and the proof page's loader: the
      page is a composition of the two.

## Phase 1 — the page [1, 2, 4]

- [x] `web/playground`: a third package of the web workspace. Panes:
      source (read-only, with the sample picker), form, value.
- [x] The samples: ADL modules in this repository, compiled by `adlc`
      at build time; the AST output committed, so a checkout without
      `adlc` builds. Three: the two example types, and `demo.Order`;
      `pnpm samples` regenerates.
- [x] The form pane's three states, PRD section 2, kept in the code
      even while the waiting state cannot show.
- [x] Tests: the walk draws each sample; the value pane follows the
      form; the does-not-compile state renders its line.

**Done when**

- [x] `pnpm build` and `pnpm test` pass in `web/playground`;
      `task web:typecheck` passes.

## Phase 2 — the service [3]

- [x] `go/cmd/uireg-playground`: serves the built page by `go:embed`;
      `--addr` and `--registry`; `?registry=` override. The binary
      serves the base at `/config.json`, and the page reads it; the
      URL's `?registry=` wins over it, then the fallback stands.
- [x] The page states the warning of PRD section 3 on its face.
- [x] `task build` builds it; `task playground:site` builds the page
      into the embed directory, as `task site` does for the tutorial.
      An unbuilt page answers 503 and a committed placeholder.

**Done when**

- [x] `task test` passes; the hand pass, scripted: the service up,
      the page and its bundle answered with the warning and the
      sample ASTs in them, `/config.json` carried `--registry`. A
      browser pass of the full loop rides with phase 3's.

## Phase 3 — the loader and the bar [5]

- [x] The loader: resolve, fetch, digest, blob, import — the proof
      page's chain, hash check kept. `src/loader.ts`; the import map
      and the shim entries hand a component the page's own Solid.
- [x] The bar: registry base, one line per loaded component — type,
      component, version, store. Store blank against an index without
      the field. `src/RegistryBar.tsx`.

**Done when**

- [x] A hand pass against a seeded registry: the bundled example
      answers its type, the bar names it; a flipped digest refuses
      loudly. Scripted: `web/playground/test/handpass.sh` seeds a
      fresh registry and runs `test/live.test.ts` against it; the
      bar's render is a jsdom test, and the blob import's evidence
      is `proof/`.

## Phase 4 — the close

- [x] `docs/overview.md`: the playground beside the services, and the
      feature's row in the section 5 table.
- [x] `README.md` and `AGENTS.md`: the layout rows for
      `web/playground`; `go/cmd` holds the three mains.
- [x] The feature's line in `docs/features/README.md` is still right.
      The line stands; the paragraph above it now counts 008 built.

## Not in any phase

- The in-tab compiler: waits on the adl-go release, 005 blocker 0.1.
- Publish and bind from the page.
- The feedback recorder across origins: named in PRD section 6, not
  filled.
