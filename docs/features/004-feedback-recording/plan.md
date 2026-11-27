# 004-feedback-recording: the plan

The checklist for [prd.md](prd.md). Each phase is one commit. A phase
ticks its own bullets in the commit that lands it, and writes its
decision in [notes-decisions.md](notes-decisions.md) when it chose
something the PRD did not say.

**Every phase keeps the project's two rules.** No file names a path
above this directory. No file names a host repository or a closed
project: write "the host page", "the host repository".

**The checks.** `cd go && go test ./... && go vet ./...`, and
`task generate` where the ADL changes. There is no gate and no
browser suite here (prd section 13).

## Phase 1 — the state, in ADL

- [x] `adl/feedback.adl`, as prd section 5 writes it.
- [x] `task generate`; `go/adl/feedback/` is generated, never edited.
- [x] `go/feedback/feedback.go`: `Decode` and `Encode` over the
      generated JSON codec, the format check, and `Slug` and
      `DirName` for a report's directory.
- [x] `go/feedback/feedback_test.go`: a value with one step of every
      branch of `What`, `Sent`, `Got` and `Outcome` round trips and is
      equal; `Slug` keeps `[a-z0-9-]` and cuts at 40; `DirName` gives
      `-2` to a taken name.

**Check.** `task generate`, then `go test ./feedback/...`.
**Commit.** `uireg/004-feedback-recording: the feedback recording, in ADL (phase 1)`

## Phase 2 — the report, and one renderer

- [x] `go/feedback/report.go`: `Report(w, Feedback)`, the sections of
      prd section 7.2, in that order.
- [x] The registry difference: components, versions and bindings added,
      moved or removed, computed from the two `Registry` values.
- [x] `go/feedbackcmd/render.go`: `uireg feedback render <file>`,
      writing `report.md` beside the file, or standard output for
      `--out -`. It calls `Report` and nothing else (prd 7.3).
- [x] The command joins `go/cmd/uireg/main.go`.
- [x] Golden tests: a full recording, an empty one, one with a failing
      stage. `-update` writes the golden files.

**Check.** `go test ./feedback/... ./feedbackcmd/...`.
**Commit.** `uireg/004-feedback-recording: the report, rendered in Go (phase 2)`

## Phase 3 — the routes

- [x] `--feedback-dir` on `serve`, with the help text of prd section
      11: the route writes files, and anyone who reaches the port may.
- [x] `Config.FeedbackDir` in `go/server`, and the routes of prd
      section 8.2 registered only where it is given.
- [x] `go/server/feedback.go`: `POST /v1/feedback` writes the
      directory and the two files; `Mkdir` and `O_EXCL`; the cap
      before the parse; each refusal of prd section 8.3.
- [x] `GET /v1/feedback` lists, newest first. `GET
      /v1/feedback/{name}/{file}` serves the two names out of a listed
      directory, and nothing else.
- [x] `go/server/feedback_test.go`: a write, a second in the same
      minute, every refusal, and a 404 for each route with no flag.

**Check.** `go test ./server/... ./servecmd/...`.
**Commit.** `uireg/004-feedback-recording: the feedback routes, under a flag (phase 3)`

## Phase 4 — the recorder

- [x] `go/server/feedback/recorder.js`: the module of prd section 9.1,
      plain JavaScript, no build.
- [x] The snapshot, with the tap suppressed (prd 6.1); the tap over
      `window.fetch` (6.2); the three marks (6.3); the gesture, status
      and fault writers (6.4); the clock (6.5); the caps and the gap
      lines (6.6).
- [x] `GET /feedback/{file}` serves it, with the pages and with no
      flag.
- [x] The module's head comment says what it records and what it never
      records.

**Check.** `go test ./server/...`; the route answers the module.
**Commit.** `uireg/004-feedback-recording: the feedback recorder, one module (phase 4)`

## Phase 5 — the control on the admin page

- [x] **Record feedback** in the header, beside the status line; it is
      start and finish, and the step count sits after it so no control
      moves.
- [x] `Alt+Shift+F` on the window does the same.
- [x] The dialog: a title, a kind, the words, and Send, Keep
      recording, Discard. Escape keeps recording.
- [x] Send posts; 404 downloads `feedback.json` and says the one
      command that renders it (prd 9.3).
- [x] `admin.js` writes a gesture in `bind`, `unbind`, `resolve` and
      `publish`, and a status step in `theStatus`.

**Check.** `go test ./server/...`; the hand pass of prd section 13
item 5.
**Commit.** `uireg/004-feedback-recording: record feedback on the admin page (phase 5)`

## Phase 6 — the reader page

- [x] `go/server/feedback/index.html`, `feedback.css`, `feedback.js`:
      the list, the steps table, the step's value.
- [x] `GET /feedback/{$}` registered only where the flag is.
- [x] The landing page gains a fourth card, a link only where the
      route is, as the testing ground's card is.

**Check.** `go test ./server/...`.
**Commit.** `uireg/004-feedback-recording: the feedback reader page (phase 6)`

## Phase 7 — the replay, and one recording

- [x] `go/feedback/replay.go`: a fresh root, the write steps applied,
      the ending compared; a publish with no blob is skipped and
      counted.
- [x] `docs/features/004-feedback-recording/recordings/unbind-miss.json`:
      the recording of prd section 10, recorded on the admin page in a
      browser and copied as the server wrote it.
- [x] `go/feedback/replay_test.go` replays every recording under
      `docs/features/*/recordings/`.

**Check.** `go test ./feedback/...`.
**Commit.** `uireg/004-feedback-recording: a recording is a test (phase 7)`

## Phase 8 — the documentation

- [x] `README.md`: one section on feedback, and the flag in a table of
      its own, since the page has no table of flags; "This is not a
      sandbox" gains the write surface. **Not staged**: the file holds
      another change's uncommitted work.
- [x] `AGENTS.md`: the Go packages under the layout table name
      `go/feedback`. **Not staged**, for the same reason.
- [x] `docs/features/README.md`: the line for 004.
- [x] `docs/overview.md`: the feature table's fourth row, and the
      sentence that puts feedback in the lifecycle.
- [x] `docs/tutorial.md`: how to send feedback, as step 13.
- [x] `notes-decisions.md`: every decision taken while building, with
      its phase.
- [x] The PRD's status paragraph, and the PRD corrected to as built:
      sections 5, 6.3, 6.7, 7.3, 8.2, 9.1 and holes 14.3, 14.4, 14.7.

**Check.** `md-table-fmt -n $(git ls-files '*.md')`.
**Commit.** `uireg/004-feedback-recording: the feedback documentation (phase 8)`

## After the phases

`notes-adl-state.md` is written when the work is done, not before: it
is the analysis of what defining more of `uireg`'s state in ADL would
have saved, and it needs the experience of phases 1 to 7 behind it.
