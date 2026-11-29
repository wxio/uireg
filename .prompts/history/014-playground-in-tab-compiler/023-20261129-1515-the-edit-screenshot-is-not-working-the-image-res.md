# 023 — the Edit screenshot is not working, the image reset as soon as the tool as the m

- **When:** 2026-11-29 15:15:06 AEDT
- **Branch:** `014-playground-in-tab-compiler`  ·  **HEAD:** `4764839`
- **Model:** `gemini-4-neon-high`
- **Wall clock:** 8m 23s
- **Tokens:** 18,414 output  ·  ~357,438 peak context
- **Agents:** 0
- **Session:** `0d34852b-5d2d-4e3c-bfac-b3aeeb8baf24`

## Phases

| # | Phase | Duration | Assistant steps | Tool calls | Output tokens |
|---|-------|---------:|----------------:|-----------:|--------------:|
| 1 | Researching | 46s | 2 | 7 | 3,178 |
| 2 | Editing | 55s | 1 | 5 | 4,299 |
| 3 | Researching | 13s | 1 | 2 | 255 |
| 4 | Editing | 54s | 1 | 8 | 3,849 |
| 5 | Executing | 1m 11s | 1 | 4 | 385 |
| 6 | Editing | 17s | 1 | 1 | 501 |
| 7 | Executing | 1m 23s | 1 | 4 | 395 |
| 8 | Editing | 31s | 1 | 2 | 2,858 |
| 9 | Executing | 1m 17s | 1 | 3 | 215 |
| 10 | Editing | 39s | 2 | 5 | 1,625 |
| 11 | Thinking | 16s | 1 | 0 | 854 |
| | **Total** | **8m 23s** | **13** | **41** | **18,414** |

## Prompt

```
the Edit screenshot is not working, the image reset as soon as the tool as the mouse is let go, and the tool always jumps back to `Box`.
Please fix, and make the tool seletion sticky

Also, where is the bugreports saved to, ie where is `/.bugreports/`?
Add a volume mount to the docker compose to `pwd`/.bugreports.

update the prd, plan and implement.
```

## What was done

**Files written/edited this turn:**

- `web/playground/src/feedback/ShotEditor.tsx`
- `deploy/compose.yaml`
- `Taskfile.yml`
- `docs/features/015-new-and-improved_source/prd.md`
- `docs/features/015-new-and-improved_source/plan.md`
- `deploy/README.md`
- `web/playground/test/feedbackUi.test.tsx`
- `.prompts/output/20261129-1514__014-playground-in-tab-compiler__fix-shot-editor-and-bugreports-mount.md`

**Commands run:**

- `repo-tools md-table-fmt docs/features/015-new-and-improved_source/prd.md docs/features/015-new-and-i`
- `task web:typecheck`
- `task web:test`
- `task web:test`
- `task playground:site`
- `task test`
- `repo-tools md-table-fmt -n docs/features/015-new-and-improved_source/prd.md docs/features/015-new-an`
- `task web:test`
- `task web:typecheck`
- `task build`
- `git status --short`
- `date +%Y%m%d-%H%M`

**Worktree status after turn:**

```
 M Taskfile.yml
 M deploy/README.md
 M deploy/compose.yaml
 M docs/features/015-new-and-improved_source/plan.md
 M docs/features/015-new-and-improved_source/prd.md
 M web/playground/src/feedback/ShotEditor.tsx
 M web/playground/test/feedbackUi.test.tsx
```

**Summary:**

The `ShotEditor` reset bug is fixed, tool selection is sticky, and `deploy/compose.yaml` now bind-mounts `<repo-root>/.bugreports` into `uireg-playground`. All changes are in the working tree; nothing is staged.

### 1. Why `ShotEditor` reset on mouse release

In [ShotEditor.tsx](file:///home/garym/devel/sheafdb-workspace/uireg/web/playground/src/feedback/ShotEditor.tsx#L167-L219), the shot-initialization `createEffect` called `redraw()`, which read `draft()`. In a browser (where `canvas.getContext('2d')` is non-null), that subscribed the initialization effect to `draft()`. Every `pointerup` updated `draft()`, re-ran the initialization effect, reset the marks/image, and forced `tool` back to `Box`.

- Wrapped the initialization effect in `on(() => props.shot, ...)` so mark edits never re-run it.
- Removed `setTool('rect')` from the effect so the chosen tool stays sticky across strokes and across re-opening the editor.
- Added a regression test in [feedbackUi.test.tsx](file:///home/garym/devel/sheafdb-workspace/uireg/web/playground/test/feedbackUi.test.tsx#L531-L640) with a stub 2D canvas context so `redraw()` executes through `draft()` and `drawMark` in Vitest.

### 2. Where `.bugreports/` lives and the Docker Compose mount

- **Local run (`./bin/uireg-playground` from repo root):** `--feedback-dir` defaults to `.bugreports`, so reports save to `<repo-root>/.bugreports/` (ignored by `.gitignore`'s `/.bugreports/`).
- **Docker Compose (`deploy/compose.yaml`):** Because the image uses `FROM scratch` with default `WORKDIR /`, `.bugreports` previously wrote to `/.bugreports/` inside the container's ephemeral layer.
- Updated [compose.yaml](file:///home/garym/devel/sheafdb-workspace/uireg/deploy/compose.yaml#L155-L195) to pass `--feedback-dir /bugreports` and mount `../.bugreports:/bugreports` (`<repo-root>/.bugreports`, which is `$(pwd)/.bugreports` when run from the repository root).
- Updated [Taskfile.yml](file:///home/garym/devel/sheafdb-workspace/uireg/Taskfile.yml#L448-L449) so `task deploy:up` runs `mkdir -p .bugreports` first (creating it under your user instead of root).
- Updated [prd.md](file:///home/garym/devel/sheafdb-workspace/uireg/docs/features/015-new-and-improved_source/prd.md), [plan.md](file:///home/garym/devel/sheafdb-workspace/uireg/docs/features/015-new-and-improved_source/plan.md) (Phase 7), and [deploy/README.md](file:///home/garym/devel/sheafdb-workspace/uireg/deploy/README.md).

### Verification

- `task web:typecheck`, `task web:test` (`playground` 119 passed), `task playground:site`, `task test`, `task build`, and `repo-tools md-table-fmt -n`: all passed.

20261129 - 15:14 **Next**: Run `task deploy:up` (or `./bin/uireg-playground`), test editing a screenshot in the browser, and confirm reports appear in `.bugreports/`.
