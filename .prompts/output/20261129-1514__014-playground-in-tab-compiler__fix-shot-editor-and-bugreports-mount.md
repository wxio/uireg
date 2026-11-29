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
