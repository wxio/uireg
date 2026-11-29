# New and improved source pane and playground feedback: implementation plan

The checklist for [prd.md](prd.md). Tick each bullet in the commit
that lands it. No phase accesses the network or installs an uncached
npm package.

## Legend

- `[ ]` not started
- `[~]` in progress — the bullet says what is missing
- `[x]` done and tested

## Phase 1 — CodeMirror 6 editor and Helix-style ADL highlighting [1, 2]

Replace the plain source textarea foundation with a CodeMirror 6
editor component and ADL syntax highlighting.

- [x] Add already-locked CodeMirror 6 packages (`codemirror`,
      `@codemirror/state`, `@codemirror/view`, `@codemirror/lint`,
      `@codemirror/language`, `@lezer/highlight`) to
      `web/playground/package.json` and link offline with
      `pnpm --dir web install --offline`.
- [x] Add `web/playground/test/setup.ts` (jsdom `Range` rect stubs,
      `requestAnimationFrame`, and `crypto.subtle`) and wire it in
      `web/playground/vitest.config.ts`.
- [x] Build `web/playground/src/adlLang.ts`: CodeMirror 6
      `StreamLanguage` for ADL covering keywords, all 19 primitives,
      user types, `@Annotation` attributes, `///` doc comments, `//`
      line comments, JSON strings/numbers/booleans/`null`, field names,
      and punctuation, paired with a light/dark CSS-variable
      `HighlightStyle` mapped to Helix capture categories, plus
      `diagnosticsFromCompileError`.
- [x] Build `web/playground/src/SourceEditor.tsx`: CodeMirror 6
      component matching `web/ide/src/Editor.tsx`, keeping one
      `EditorState` per module id, inline lint squiggles, and clean
      external document sync.
- [x] Add unit tests in `web/playground/test/adlLang.test.ts` and
      `web/playground/test/sourceEditor.test.tsx`.

**Done when**

- [x] `task web:typecheck`, `task web:test`, and `task web:build` pass
      offline.

## Phase 2 — custom modules, source pane upgrade, and declaration picker [1, 3]

Wire `SourceEditor` into the playground and let the user create new
modules and pick any renderable declaration.

- [x] Add `web/playground/src/modules.ts`: module workspace state
      holding the three built-in samples plus user-created modules,
      valid module name helper, starter ADL skeleton generator,
      sample reset, custom module delete, and per-module chosen
      declaration.
- [x] Update `web/playground/src/App.tsx` and
      `web/playground/src/playground.module.css`:
      - mount `SourceEditor` in `the source` pane with ADL syntax
        highlighting and live compile error squiggles;
      - add **New module** button and inline module-name creation row
        (`data-part="new-module"`, `data-part="new-module-name"`),
        creating and immediately compiling a new editable ADL module;
      - add **Reset** (for modified samples) and **Delete** (for
        custom modules) buttons;
      - render `<select data-part="decl-picker">` whenever at least
        one renderable declaration exists, remembering the chosen
        declaration per module;
      - add light/dark CSS custom properties for ADL syntax tokens.
- [x] Update `web/playground/test/playground.test.tsx` and add
      `web/playground/test/modules.test.ts` covering CodeMirror live
      edits, creating new modules, switching between modules without
      losing edits, resetting samples, deleting custom modules, and
      choosing declarations.

**Done when**

- [x] `task web:typecheck`, `task web:test`, `task web:build`,
      `task playground:site`, and `task build` pass.

## Phase 3 — feedback backend in `uireg-playground` [6]

Add folder-per-report feedback routes to `go/playgroundcmd` with no
audio/voice support.

- [x] Add `go/playgroundcmd/feedback.go`:
      - `--feedback-dir` flag (`UIREG_PLAYGROUND_FEEDBACK_DIR`,
        default `.bugreports`; empty disables routes);
      - `"feedback": true|false` in `GET /config.json`;
      - `POST /api/feedback` (8 MiB cap, slugged folder creation under
        mutex with `os.Mkdir` + `O_EXCL`, strict `partNames` allowlist
        excluding `.wav` and `report.md`, repo-relative path answer);
      - `POST /api/feedback/part?report=<name>&name=<file>` (16 MiB
        cap, max 64 parts, PNG signature check, JSON validation,
        `O_EXCL` 409 on duplicate);
      - `GET /api/feedback` and `GET /api/feedback/{name}/{file}` with
        directory-entry lookup (no path traversal);
      - startup warning when `--feedback-dir` is enabled on a
        non-loopback `--addr`.
- [x] Add `.bugreports/` to `.gitignore`.
- [x] Add `go/playgroundcmd/feedback_test.go` covering report save,
      part uploads (PNG and JSON), bad slugs/paths, rejected `.wav`,
      bad PNG magic bytes, caps, 409 conflicts, listing, member reads,
      disabled mode, and non-loopback warning.

**Done when**

- [x] `task test` and `task build` pass.

## Phase 4 — state-change recorder, screenshots, and sink [4, 5]

Build the pure TypeScript recording, screenshot, annotation, report
rendering, and upload/download modules under
`web/playground/src/feedback/`.

- [x] `web/playground/src/feedback/recording.ts`: opening/ending
      playground snapshots and capped (2,000) chronological
      state-change log (`module-create`, `module-select`,
      `module-reset`, `module-delete`, `source-edit`, `compile`,
      `decl-select`, `form-value`, `registry-load`, `screenshot`,
      `fault`) with `gaps`. No voice/audio types.
- [x] `web/playground/src/feedback/report.ts`: agent-ready Markdown
      renderer with aligned tables, screenshots, state changes,
      opening/ending sources and form values, faults, gaps, and
      reading list, plus `recording.json` serialization.
- [x] `web/playground/src/feedback/screenshot.ts`: zero-dependency DOM
      capture via SVG `<foreignObject>` + `<canvas>` PNG export and
      `isScreenshotKey` (`Alt+Shift+S`).
- [x] `web/playground/src/feedback/windowShot.ts`: `getDisplayMedia`
      capture (`dom`, `window`, `window-sticky`), `canCapture`, stream
      lifecycle, and frame capture.
- [x] `web/playground/src/feedback/shotEdit.ts`: pure crop + mark
      model (rect, arrow, pen, text) and canvas renderer.
- [x] `web/playground/src/feedback/reportSink.ts`: posts `report.md`
      to `/api/feedback` and parts to `/api/feedback/part`, with
      `NotSavedError` and local file download fallback.
- [x] Add unit tests in `web/playground/test/feedback.test.ts` and
      `web/playground/test/screenshot.test.ts`.

**Done when**

- [x] `task web:typecheck` and `task web:test` pass.

## Phase 5 — feedback toolbar, dialog, and screenshot editor UI [4, 5]

Wire state-change recording, screenshots, annotation editor, and
submission dialog into the playground UI.

- [x] Build `web/playground/src/feedback/ShotEditor.tsx`: native
      `<dialog>` canvas editor for crop, rect, arrow, pen, text,
      `Ctrl+Z` undo, and caption editing.
- [x] Build `web/playground/src/feedback/FeedbackDialog.tsx`: native
      `<dialog>` with kind (`bug`, `idea`, `question`), title,
      description, screenshot thumbnails with captions/edit/remove,
      **Keep recording**, **Discard**, **Download**, **Submit**, saved
      path, and **Copy prompt**. No voice controls.
- [x] Build `web/playground/src/feedback/FeedbackBar.tsx`: header
      controls for **Record Feedback** / live `● MM:SS · N changes ·
      Finish`, **Screenshot** button, and capture mode selector.
- [x] Wire recording hooks, `Alt+Shift+S` window listener, `window`
      fault listeners, and `pagehide` stream cleanup into
      `web/playground/src/App.tsx` and `playground.module.css`.
- [x] Add end-to-end UI tests in
      `web/playground/test/feedbackUi.test.tsx` covering recording
      state changes, taking and editing screenshots, submitting to
      mock `/api/feedback` + `/api/feedback/part`, download fallback,
      and confirming absence of any voice/audio controls.

**Done when**

- [x] `task web:typecheck`, `task web:test`, `task web:build`,
      `task playground:site`, and `task build` pass.

## Phase 6 — the close

Update documentation, record any additional critical decisions
encountered during implementation, and run the full verification
suite.

- [x] Update `web/playground/README.md`: document CodeMirror 6 ADL
      highlighting, creating custom modules, the declaration picker,
      and state-change + screenshot feedback recording and flags.
- [x] Update `docs/overview.md` and `docs/features/README.md` with
      feature 015's status.
- [x] Update `docs/features/015-new-and-improved_source/prd.md` status
      paragraph and section 7 critical decisions table with any
      findings from implementation.
- [x] Run `md-table-fmt -n` over all changed Markdown files and
      confirm no file in `uireg` names a closed-source project or a
      path above this repository root.

**Done when**

- [x] `task test`, `task web:typecheck`, `task web:test`,
      `task web:build`, `task playground:site`, and `task build` all
      pass.

## Phase 7 — hand-pass fixes: sticky ShotEditor and compose `.bugreports` mount [5, 6]

Fix the `ShotEditor` draft/tool reset found during browser testing and
bind-mount `<repo-root>/.bugreports` in `deploy/compose.yaml`.

- [x] Fix `web/playground/src/feedback/ShotEditor.tsx`: wrap the
      `props.shot` initialization effect in `on(() => props.shot, ...)`
      so `redraw()`'s read of `draft()` never subscribes the init
      effect to mark updates, and remove `setTool('rect')` so the
      selected annotation tool stays sticky across strokes and opens.
- [x] Add a regression test in `web/playground/test/feedbackUi.test.tsx`
      with a mocked 2D canvas context so `redraw()` executes through
      `draft()` and `drawMark`, proving marks survive pointer release
      and tool selection stays sticky across strokes and reopens.
- [x] Update `deploy/compose.yaml` (`--feedback-dir /bugreports` and
      `../.bugreports:/bugreports`), `Taskfile.yml` (`mkdir -p
      .bugreports` in `deploy:up`), and `deploy/README.md`.
- [x] Update `docs/features/015-new-and-improved_source/prd.md` and
      `plan.md`.

**Done when**

- [x] `task web:typecheck`, `task web:test`, `task playground:site`,
      `task test`, `task build`, and `repo-tools md-table-fmt -n` pass.

## The hand pass — in a real browser

- [ ] Start `task serve` and `./bin/uireg-playground`.
- [ ] Confirm CodeMirror 6 renders `the source` with coloured ADL
      syntax highlighting and inline lint squiggles on syntax errors.
- [ ] Click **New module**, create a custom module with two structs,
      and switch between them using the declaration picker.
- [ ] Click **Record Feedback**, edit ADL, change declarations, press
      **Screenshot** (`Alt+Shift+S`) in DOM and window modes, edit a
      screenshot in the annotation editor, and click **Finish** ->
      **Submit**.
- [ ] Open the saved folder under `.bugreports/` and confirm
      `report.md`, `recording.json`, `shot-1.png` (and
      `shot-1-edited.png` if edited) are complete and readable.

## Not in any phase

- Voice recording, WAV upload, or audio transcription.
- Network access or fetching external npm/GitHub packages.
- Server-side storage of custom ADL modules.
- In-browser ZIP archive generation for download fallback.
