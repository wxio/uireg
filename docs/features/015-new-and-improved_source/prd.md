# 015-new-and-improved_source: CodeMirror ADL editor, custom modules, and playground feedback

This feature upgrades the playground's **the source** pane into a
multi-module CodeMirror 6 ADL editor with Helix-inspired syntax
highlighting, and adds state-change and screenshot feedback recording
backed by `uireg-playground`. Feature
[014](../014-playground-in-tab-compiler/prd.md) made the source pane
live with `@uireg/adl-ui/compiler`, leaving two gaps for daily use:
editing still happens in a plain `<textarea>` limited to three
pre-canned samples, and the playground has no way to capture a
state-change and screenshot feedback report when a form or component
misbehaves.

**It stays wholly offline with zero new external packages.** Every
CodeMirror 6 package (`codemirror`, `@codemirror/state`,
`@codemirror/view`, `@codemirror/lint`, `@codemirror/language`,
`@lezer/highlight`) is already locked in `web/pnpm-lock.yaml` for
`web/ide`. ADL syntax highlighting runs as a CodeMirror 6
`StreamLanguage` over ADL's lexical grammar with a Helix-style token
palette, and DOM screenshot capture runs with zero npm dependencies
through SVG `<foreignObject>` and `<canvas>` alongside browser-native
`getDisplayMedia` window capture. Voice / audio narration is
explicitly excluded.

**Status.** Built across phases 1–6 (2026-11-29), ready for the
browser hand pass. Every automated check passes offline with zero new
external packages. All decisions that warrant a post-build check are
collected in section 7, **Critical decisions requiring review**.

## Decisions at a glance

### the source editor widget

- [x] **CodeMirror 6 (`basicSetup`, `lintGutter`, inline compile diagnostics)**
      matching `web/ide/src/Editor.tsx` (section 1): reuses packages
      already locked in `web/pnpm-lock.yaml`, keeps one `EditorState`
      per module so switching modules preserves undo history and
      cursor position, and draws `line:col` compile errors as inline
      squiggles
- [ ] keep the plain `<textarea>` from feature 014: no syntax
      highlighting, no line numbers, no inline error squiggles, and
      inconsistent with `web/ide`

### ADL syntax highlighting without network access

- [x] **a CodeMirror 6 `StreamLanguage` mode and light/dark
      `HighlightStyle` mapped to Helix (`hx`) Tree-sitter capture
      categories** (section 2): covers every ADL keyword, all 19
      built-in primitives, user type names, `@Annotation` attributes,
      `///` doc comments, `//` line comments, JSON literals, strings,
      numbers, booleans, `null`, and delimiters using packages already
      in `web/pnpm-lock.yaml`
- [ ] fetch `tree-sitter-adl` WASM or grammar from GitHub: forbidden
      by the offline constraint; the grammar was not present locally
      (see section 7, Decision D1)
- [ ] plain monochrome text in CodeMirror: misses the request for ADL
      colour syntax highlighting

### creating new modules and picking declarations

- [x] **in-memory module workspace beside the three built-in samples,
      plus an always-visible declaration picker when any renderable
      declaration exists** (section 3): a **New module** control
      creates a fresh ADL module with a starter `struct` skeleton,
      each module keeps its own source, `EditorState` and chosen
      declaration, modified samples can be reset, custom modules can
      be deleted, and `<select data-part="decl-picker">` lets the user
      choose which renderable declaration renders in **the form**
- [ ] replace the sample picker with one scratch buffer: loses quick
      access to the three bundled samples and breaks switching between
      multiple user modules
- [ ] persist custom modules on the server: unnecessary for a
      single-tab playground and expands server state beyond feedback

### screenshot capture without network access

- [x] **pure browser-native DOM capture (SVG `<foreignObject>` +
      `<canvas>`) as default, plus `getDisplayMedia` window capture
      (`window` and `window-sticky`) and a canvas annotation editor**
      (section 5): needs zero external npm packages, requires no
      permission prompt on plain HTTP for DOM shots, supports real
      browser pixels via `getDisplayMedia` on HTTPS/localhost, and
      provides crop/box/arrow/pen/text annotation and captions
- [ ] add an external DOM rasteriser npm package: requires network
      access to install (see section 7, Decision D2)
- [ ] `getDisplayMedia` only: unavailable on plain HTTP hosts other
      than `localhost`

### voice reporting

- [x] **excluded by requirement** (section 4): no microphone access,
      no WAV capture, no `.wav` backend acceptance, and no audio UI
      controls anywhere in the playground
- [ ] port audio narration: explicitly prohibited

### feedback backend in `uireg-playground`

- [x] **folder-per-report routes in `go/playgroundcmd`
      (`POST /api/feedback`, `POST /api/feedback/part`,
      `GET /api/feedback`, `GET /api/feedback/{name}/{file}`), gated
      by `--feedback-dir` (default `.bugreports`, empty disables)**
      (section 6): mirrors the host explorer's one-folder layout
      (`report.md`, `recording.json`, `shot-N.png`,
      `shot-N-edited.png`) with strict slug and part-name validation,
      PNG signature verification, `O_EXCL` atomic writes, size caps,
      and a local file download fallback when the server is absent or
      refuses (see section 7, Decision D3)
- [ ] reuse `uireg serve`'s `/v1/feedback` ADL-only endpoint:
      `uireg-playground` has no `/v1/` store and needs binary PNG
      screenshot parts alongside state-change reports
- [ ] download-only with no backend: fails the requirement to
      implement the backend in the playground service

## 1. CodeMirror 6 in `the source` pane

`web/playground/src/SourceEditor.tsx` replaces the `<textarea>` of
feature 014 with the same CodeMirror 6 stack `web/ide/src/Editor.tsx`
uses:

- Packages added to `web/playground/package.json` from the existing
  `web/pnpm-lock.yaml` cache (zero network): `codemirror`,
  `@codemirror/state`, `@codemirror/view`, `@codemirror/lint`,
  `@codemirror/language`, and `@lezer/highlight`.
- One `EditorState` per module id, preserved across module switches so
  undo history, cursor position, and selection stay intact.
- External source changes (resetting a sample, deleting a module)
  dispatch a clean document replacement without triggering a feedback
  loop.
- Compiler errors matching `<line>:<col>: <message>` map through
  `diagnosticsFromCompileError` into `@codemirror/lint` `Diagnostic[]`
  squiggles shown both inline and in the `lintGutter()`.
- `web/playground/test/setup.ts` supplies jsdom `Range` rect stubs,
  `requestAnimationFrame`, and `crypto.subtle` (matching
  `web/ide/test/setup.ts`) so CodeMirror mounts cleanly in Vitest.

## 2. Helix-style ADL syntax highlighting

`web/playground/src/adlLang.ts` implements an ADL language extension
over `@codemirror/language`'s `StreamLanguage` and `HighlightStyle`,
following Helix (`hx`) Tree-sitter highlight capture conventions for
ADL:

| ADL construct                                      | Helix capture category         | CodeMirror tag                 |
|----------------------------------------------------|--------------------------------|--------------------------------|
| `module`, `import`                                 | `@keyword.control.import`      | `tags.moduleKeyword`           |
| `struct`, `union`, `type`, `newtype`, `annotation` | `@keyword.storage.type`        | `tags.definitionKeyword`       |
| 19 primitives (`String`, `Vector`, `Word32`, …)    | `@type.builtin`                | `tags.standard(tags.typeName)` |
| user types (`Order`, `Maybe`, `Geoloc`, …)         | `@type`                        | `tags.typeName`                |
| annotations (`@CustomRenderer`, `@a.b.Name`)       | `@attribute`                   | `tags.attributeName`           |
| `///` docstrings                                   | `@comment.block.documentation` | `tags.docComment`              |
| `//` line comments                                 | `@comment`                     | `tags.lineComment`             |
| JSON strings and escapes                           | `@string`                      | `tags.string`                  |
| numbers (int, float, exponent)                     | `@constant.numeric`            | `tags.number`                  |
| `true`, `false`                                    | `@constant.builtin.boolean`    | `tags.bool`                    |
| `null`                                             | `@constant.builtin`            | `tags.null`                    |
| field names and module path segments               | `@variable.other.member`       | `tags.propertyName`            |
| `=`, `::`, `*`, `< >`, `{ }`, `[ ]`, `; , . :`     | `@operator`, `@punctuation.*`  | `tags.operator` / brackets     |

Colours come from CSS custom properties defined in
`playground.module.css` for both light and dark colour schemes so the
editor adapts automatically to `color-scheme: light dark`.

## 3. Custom modules and declaration choice

`web/playground/src/modules.ts` manages the editable module list:

- **Seeded with the three built-in samples** (`ui_cust_comp.Geoloc`,
  `ui_date.Date`, `demo.Order`), each marked `builtIn: true` with its
  `originalSource` preserved so modified samples offer a **Reset**
  button.
- **Create new module.** A **New module** button in **the source**
  pane opens an inline name row (`<input data-part="new-module-name">`
  with **Create** and **Cancel**). Submitting a valid ADL module name
  (e.g. `my_app` or `acme.orders`, defaulting to a unique `custom` /
  `custom2` if left blank) appends a new module entry with a starter
  ADL skeleton containing an example `struct`, selects it immediately,
  and compiles it with no debounce.
- **Delete custom module.** Custom modules expose a **Delete** button
  that removes the entry, drops its `EditorState`, and switches to an
  adjacent module.
- **Declaration picker.** `<select data-part="decl-picker">` is
  rendered whenever the compiled source exposes at least one
  renderable declaration (`typeParams.length === 0`). Each module
  remembers its selected declaration across module switches; if an
  edit removes or renames the selected declaration, the picker falls
  back to the first renderable declaration.

## 4. Feedback recording: state changes (no voice)

Inspired by the host explorer's feedback recording (without voice
narration), `web/playground/src/feedback/` records what happened in
the playground into an agent-ready report:

- **Opening and ending snapshots.** Captures URL, registry base,
  userAgent, viewport size, RFC 3339 start timestamp, every module's
  id/title/kind/ADL source, active module id, selected declaration,
  compile state, form state kind, current form value (valid ADL JSON
  or validation errors), and loaded registry components/refusals.
- **Chronological state-change stream.** Every event carries
  `at` (milliseconds from `performance.now()` since start), capped at
  2,000 events with an explicit `gaps` entry if exceeded:
  - `module-create`, `module-select`, `module-reset`, `module-delete`
  - `source-edit` (module id, character count, line count)
  - `compile` (`compiled` with declaration list, or `failed` with
    `line:col: message`)
  - `decl-select` (previous -> next declaration)
  - `form-value` (`valid` with JSON summary, or `invalid` with error
    count/messages)
  - `registry-load` (registry base, types, renderer keys, loaded
    components, refusals)
  - `screenshot` (shot index, capture mode, dimensions)
  - `fault` (`window` `error` and `unhandledrejection` with message
    and stack capped at 8 KB)
- **Markdown report (`report.md`) and `recording.json`.** `report.ts`
  renders aligned Markdown tables with heading metadata, user
  description, embedded screenshots (with captions, capture modes,
  and links to originals when edited), chronological state-change
  table, opening and ending snapshots (with fenced ADL sources and
  form values), faults, gaps, and a reading list of playground and
  compiler source files.
- **No voice reporting.** No microphone APIs, no audio buffers, no
  WAV files, no transcription, and no audio UI controls exist in
  either frontend or backend.

## 5. Screenshots and annotation editor

- **Three capture modes** (`CaptureMode = 'dom' | 'window' | 'window-sticky'`):
  - `dom` (default): pure TypeScript DOM-to-PNG capture cloning
    `document.body` into an SVG `<foreignObject>` (inlining drawn
    computed styles without `--*` custom properties, preserving
    `<input>`, `<textarea>`, `<select>`, and CodeMirror content,
    skipping closed `<dialog>`s, lifting open modal `<dialog>`s),
    rasterising onto a `<canvas>`, and returning a PNG `Blob`. Works
    over plain HTTP with zero browser permission prompts.
  - `window`: calls `getDisplayMedia({ video: { displaySurface: 'window' } })`,
    captures one frame via hidden `<video>` + `<canvas>` to PNG, and
    stops the stream immediately.
  - `window-sticky`: holds one `getDisplayMedia` stream across shots
    for the active recording and stops all tracks on finish, discard,
    `pagehide`, or browser "Stop sharing".
  - `canCapture` reports cleanly when `window` modes are unavailable
    (non-secure context or missing `mediaDevices`).
- **Capture trigger.** A **Screenshot** button and capture-mode
  selector appear while recording, and `Alt+Shift+S`
  (`ev.code === 'KeyS'`) triggers capture anywhere on the page,
  including while the feedback dialog is open.
- **Screenshot editor (`ShotEditor.tsx` + `shotEdit.ts`).** Clicking
  **Edit** on any thumbnail in the feedback dialog opens a native
  `<dialog>` canvas editor supporting crop, rectangle, arrow,
  freehand pen, text stamp, undo (`Ctrl+Z`), and caption editing.
  The selected tool is **sticky**: switching to `Crop`, `Arrow`,
  `Pen`, or `Text` stays active after mouse release and across
  re-opening the editor on later screenshots. The shot initialization
  effect tracks `props.shot` alone (`on(() => props.shot, ...)`) so
  committing a mark never resets the draft, history, or active tool.
  Keeping an edit renders `shot-N-edited.png` while preserving the
  original `shot-N.png`.
- **Feedback toolbar & dialog.** The header toolbar holds **Record
  Feedback** (becoming `● MM:SS · N changes · Finish` while active)
  and **Screenshot** + mode selector while recording. Pressing
  **Finish** pauses recording and opens a native `<dialog>` with kind
  (`bug`, `idea`, `question`), title, description, screenshot list
  (thumbnail, caption, edit, remove), **Keep recording**, **Discard**,
  **Download**, and **Submit**. After a server save, it displays the
  saved path and a **Copy prompt** button. On server failure or
  absence, it explains why and offers local file download.

## 6. Backend in `uireg-playground` (`go/playgroundcmd`)

`go/playgroundcmd/feedback.go` adds feedback storage routes to
`uireg-playground`:

- **Flag and host path.** `--feedback-dir` (env
  `UIREG_PLAYGROUND_FEEDBACK_DIR`, default `.bugreports`; empty string
  disables all feedback routes). `GET /config.json` includes
  `"feedback": true|false`.
  - When `./bin/uireg-playground` runs directly from the repository
    root, `.bugreports` resolves to `<repo-root>/.bugreports/` (which
    `.gitignore`'s `/.bugreports/` ignores).
  - Under `deploy/compose.yaml`, `uireg-playground` passes
    `--feedback-dir /bugreports` and bind-mounts
    `../.bugreports:/bugreports`, so reports land directly in
    `<repo-root>/.bugreports/` on the host instead of the container's
    ephemeral `/.bugreports/` layer. `task deploy:up` runs
    `mkdir -p .bugreports` before starting compose so the directory
    is created under the user's ownership.
- **Routes** (registered only when `FeedbackDir != ""`):
  - `POST /api/feedback`: JSON `{ title, kind?, markdown, partNames? }`
    (8 MiB body cap). Validates non-empty `markdown`, validates every
    name in `partNames` against
    `^[a-z0-9][a-z0-9.-]*\.(json|txt|md|png)$` (excluding `report.md`,
    max 64 parts, unique). Creates `<dir>/<YYYYMMDD-HHMM>__<slug>/`
    (with `-2`, `-3` collision suffix under mutex, `os.Mkdir` +
    `O_EXCL`, parent dir created lazily on first write), writes
    `report.md`, and returns `201 Created` `{ name, path, parts }`.
  - `POST /api/feedback/part?report=<name>&name=<file>`: writes one
    part (16 MiB body cap, max 64 parts per report) into an existing
    report folder with `report.md`. Validates `report` against
    `^[0-9]{8}-[0-9]{4}__[a-z0-9-]+$`, validates `name` against the
    part regex, verifies PNG magic bytes (`\x89PNG\r\n\x1a\n`) for
    `.png` and valid JSON for `.json`, writes atomically with `O_EXCL`
    (409 on conflict), and returns `201 Created` `{ path }`.
  - `GET /api/feedback`: returns `200 OK` `{ reports: [...] }` newest
    first.
  - `GET /api/feedback/{name}/{file}`: serves a report's `report.md`
    or part file by matching directory entries (no path traversal).
- **No `.wav` support.** Audio files are rejected by the part-name
  validator because voice reporting is out of scope.
- **Path reporting.** Saved paths are returned relative to the nearest
  `.git` repository root when inside one, else absolute, with forward
  slashes.

## 7. Critical decisions requiring review

Every non-trivial assumption or trade-off made while building offline
is logged here for review:

| id  | topic                    | decision taken                                             | what to review                                           |
|-----|--------------------------|------------------------------------------------------------|----------------------------------------------------------|
| D1  | `tree-sitter-adl` / `hx` | offline `StreamLanguage` mapped to Helix capture groups    | check against `tree-sitter-adl` `highlights.scm` online  |
| D2  | DOM screenshot engine    | SVG `<foreignObject>` via `data:image/svg+xml` (no taint)  | check fidelity in Chrome/Firefox vs `modern-screenshot`  |
| D3  | `--feedback-dir` default | defaults to `.bugreports`; compose mounts `../.bugreports` | confirm default-on vs opt-in for deployed compose stack  |
| D4  | download fallback format | flat files; report shot links prefixed with `<base>.`      | confirm flat download is fine without a JS ZIP library   |
| D5  | multi-module compile     | compiles active buffer (may hold multiple module blocks)   | confirm if separate custom modules should cross-import   |
| D6  | decl picker visibility   | always shown when >= 1 renderable decl exists              | confirm always-shown vs only when > 1 decl (014 default) |
| D7  | feedback modal dialogs   | sibling native `<dialog>`s; explicit dark-mode surfaces    | verify top-layer stacking and contrast in real browser   |

## 8. Security

- **No path from a client reaches the filesystem.** Report folder
  names come from `time.Now()` + a `[a-z0-9-]` slug capped at 40
  characters; part names match a strict allowlist regex with no slash
  and no `..`; `GET /api/feedback/{name}/{file}` matches directory
  entries from `os.ReadDir`.
- **Non-loopback warning.** `uireg-playground` previously mutated
  nothing. With `--feedback-dir` enabled, a remote caller on a
  non-loopback listener could write capped reports into the feedback
  directory. Startup logs a clear warning when `--feedback-dir` is set
  on a non-loopback address, and `--feedback-dir=""` disables the
  routes completely.
- **No headers or credentials recorded.** Feedback recordings contain
  only playground state, ADL text, registry resolution outcomes, and
  screenshots; no cookies or auth headers are read or written.
- **Existing component trust boundary unchanged.** Components fetched
  from a registry still execute with the page's full authority.

## 9. Not in this feature

- Voice / audio recording, WAV upload, or speech transcription.
- Tree-sitter WASM runtime inside the browser tab.
- Server-side persistence of custom ADL modules across browser reloads.
- Cross-importing between separate custom module entries (multi-module
  text inside a single editor buffer already works via `compileAdl`).
- ZIP packaging in the browser download fallback (flat file downloads
  require zero extra dependencies).
- Adding a feedback reader web page inside `uireg-playground` (reports
  are plain Markdown folders readable directly in an editor or by an
  agent, and readable via `GET /api/feedback`).
