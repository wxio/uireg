# 001 — create a new feature `<nnn>-playground-in-tab-compiler`

- **When:** 2026-11-29 08:04:08 AEDT
- **Branch:** `plan`  ·  **HEAD:** `5dc9c18`
- **Model:** `gemini-4-neon-high`
- **Wall clock:** 7m 17s
- **Tokens:** 41,483 output  ·  ~249,656 peak context
- **Agents:** 0
- **Session:** `94b6aabd-1153-429b-8761-231a833e087b`

## Phases

| # | Phase | Duration | Assistant steps | Tool calls | Output tokens |
|---|-------|---------:|----------------:|-----------:|--------------:|
| 1 | Executing | 20s | 2 | 8 | 1,186 |
| 2 | Researching | 3m 45s | 12 | 72 | 20,712 |
| 3 | Executing | 10s | 1 | 1 | 187 |
| 4 | Researching | 10s | 1 | 4 | 563 |
| 5 | Editing | 2m 40s | 2 | 5 | 18,069 |
| 6 | Thinking | 12s | 1 | 0 | 766 |
| | **Total** | **7m 17s** | **19** | **90** | **41,483** |

## Prompt

````
create a new feature `<nnn>-playground-in-tab-compiler`
do not acess the network.
write a prd and plan.
the feature must get ride of the playground (eg https://uireg.tailb9af6f.ts.net:8100/) the message below. Also `the value` is not updating for the demo.Order sample from the source dropdown.
```
read-only until the in-tab compiler lands; the form is drawn from the AST `adlc` compiled from this text at build time.
```
````

## What was done

**Files written/edited this turn:**

- `docs/features/014-playground-in-tab-compiler/prd.md`
- `docs/features/014-playground-in-tab-compiler/plan.md`
- `docs/features/README.md`
- `.prompts/output/20261129-0803__plan__playground-in-tab-compiler-prd-plan.md`

**Commands run:**

- `ls -la docs/features/ web/ web/playground/ web/playground/src/ go/ && git branch --show-current`
- `ls -la docs/features/ web/ web/playground/ web/playground/src/ go/ && git branch --show-current`
- `date +%Y%m%d-%H%M`

**Worktree status after turn:**

```
 M docs/features/README.md
```

**Summary:**

Created feature `014-playground-in-tab-compiler` with its PRD, implementation plan, and index entry. No network call ran, and nothing is staged or committed.

## Files written

- [prd.md](file:///home/garym/devel/sheafdb-workspace/uireg/docs/features/014-playground-in-tab-compiler/prd.md) — architecture, root cause of the `demo.Order` value-pane defect, in-tab compiler specification, and offline checks.
- [plan.md](file:///home/garym/devel/sheafdb-workspace/uireg/docs/features/014-playground-in-tab-compiler/plan.md) — five-phase checklist plus browser hand pass.
- [README.md](file:///home/garym/devel/sheafdb-workspace/uireg/docs/features/README.md#L32-L48) — added row `014` to the feature index.

## Key decisions and findings

- **Compiler choice**: Build a zero-dependency TypeScript ADL front end in `@uireg/adl-ui` (`@uireg/adl-ui/compiler`). It fits `AdlSourceEditor`'s `CompileFn` contract and avoids waiting on the unreleased 18 MB `adlc.wasm` branch. Tests check parity against committed `adlc` ASTs and live `adlc` on `PATH`.
- **Playground updates**: Replace `<pre data-part="source">` with an editable `<textarea>` and delete the read-only `<p data-part="source-note">`. Add a declaration picker, activate the `waiting` / `failed` / `form` states, and resolve registry components from compiled types.
- **Root cause of the `demo.Order` value-pane bug**: In [App.tsx](file:///home/garym/devel/sheafdb-workspace/uireg/web/playground/src/App.tsx#L58-L62), switching from a valid form (such as `example/geoloc`) to `demo.Order` updates `state()` before `createEffect` clears `value`. [ValuePane.tsx](file:///home/garym/devel/sheafdb-workspace/uireg/web/playground/src/ValuePane.tsx#L20-L30) then calls `demo.Order`'s `toJson` on the old `Geoloc` value during Solid's render pass. `vectorJsonBinding.toJson` throws before `FormBody`'s `createEffect` subscribes to `state`, so later edits never update the pane. Phase 1 binds each value to its `veditor` synchronously and guards `toJson`.

Note: the local sandbox shell was unavailable in this session, so run `md-table-fmt -n` when you next open a shell to confirm table formatting.

20261129 - 08:03 **Next**: Review [prd.md](file:///home/garym/devel/sheafdb-workspace/uireg/docs/features/014-playground-in-tab-compiler/prd.md) and confirm the TypeScript compiler decision before starting Phase 1.
