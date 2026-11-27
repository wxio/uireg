# 004-feedback-recording: the decisions taken while building

One section per phase. A line here is a decision the
[prd.md](prd.md) did not state, taken because the code needed an
answer. A phase that took none says so.

## Phase 1

**The ADL compiled as the PRD wrote it.** No name was refused, and no
field or branch changed. The generated package is `uireg/adl/feedback`
and it builds against `uireg/adl/uireg`.

Six decisions the PRD left open.

- **The generated package is imported as `adlfb`.** The ADL module is
  `feedback` and the package of this phase is `feedback` too, so the
  Go package cannot import the generated one by its own name. The
  alias is `adlfb` at the one import, and the package comment says
  why. The other answer, a different name for one of the two, costs
  more: the ADL module's name reaches the wire, and the plan names
  the directory `go/feedback`.
- **`Encode` lays the bytes out and ends them with a newline.** The
  ADL encoder writes one line. A person reads a report by hand, so
  `feedback.json` is indented after the encoder wrote it, as
  `go/store` indents every file it writes. The layout is not the
  content.
- **`Slug` turns every other character into a hyphen, and collapses a
  run of them.** The PRD says the slug keeps `[a-z0-9-]`. Dropping
  the other characters would join two words into one, so a space,
  a dot and a slash each become a hyphen, a run becomes one hyphen,
  and a leading or trailing hyphen is dropped.
- **A cut at 40 trims a trailing hyphen.** A title cut in the middle
  of a space would otherwise end the directory's name with `-`.
- **An empty slug is `feedback`.** A title of emoji alone, or a title
  of nothing, still gets a directory. The constant is `SlugNone`.
- **`DirName` returns a name, never a path, and the caller says what
  is taken**, through `exists func(string) bool`. The server passes a
  stat of the parent directory; a test passes a set. Nothing here
  joins a directory, which is what prd section 11 asks for. A nil
  `exists` is the first name, with no suffix.

## Phase 2

**The report renders as the PRD wrote it.** Every section of prd
section 7.2 is there, in that order, and `Report(w, Feedback)` is the
one function the routes of phase 3 call.

Ten decisions the PRD left open.

- **A step's time is `m:ss.mmm`.** The recording holds milliseconds
  since the start, prd section 6.5. A raw count reads badly past a
  minute — `94312` is a number the reader must divide — and the three
  parts of `m:ss.mmm` line up in a column, so two steps compare by
  eye. `+1234 ms` was the other candidate; it is honest and it does
  not line up.
- **A binding "moved" means one key, a different target.** A binding
  is keyed by its written key, which is the selector and the type.
  **Added** is a key at the finish alone, **removed** a key at the
  start alone, and **moved** a key at both ends whose component or
  whose range differs. The line names both, as
  `geoloc@^1.0.0 to geoloc@^2.0.0`.
- **The difference reports a component and a version that went, too.**
  The PRD names added alone, because nothing in the registry drops a
  component or a version today. So a line that says one went is a bug
  worth reading, and silence would hide it.
- **A report of 2 000 steps holds 2 000 rows.** The recorder caps a
  recording at 2 000 steps and writes a gap line at the cap, prd
  section 6.6, so the table is bounded already. A second cut here
  would drop a step the recording kept, and a report that drops a
  step teaches an agent the wrong thing.
- **A table cell is cut at 70 runes, and a pipe in a cell is
  escaped.** The house rule cuts a cell near 70 characters. The whole
  value is in `feedback.json`, and a failed call is written out in
  full under "The calls", so nothing is lost. An escaped pipe is
  refused by the Markdown hook, which reads the pages of this
  repository; a report is generated and is never staged, so the
  escape stands and the person's words reach the reader unchanged.
- **The report pads its own tables.** `Report` writes each cell to the
  width of its column, as `md-table-fmt` does for a page. A report is
  read in the raw file as often as in a viewer.
- **A mount is a run of stages over one key.** "The loader" groups the
  stage steps by what the stage was drawing: the type name, or the
  component where the resolve has not named a type. A run ends when
  the key changes, or when a stage of the run is marked a second
  time. Each mount writes all six stages of prd section 4.4, and a
  stage the page did not mark says `not marked`, so a chain that
  stopped early is visible as such.
- **"The calls" holds a call whose status is not 2xx, whose route
  refused, or that did not complete.** The block is the generated
  codec's own JSON of the whole `Call`, laid out, so an agent copies
  the ask and the answer into a test, which is the claim of prd
  section 3.
- **A golden file is `testdata/<case>.golden`, not `.md`.** The
  repository's Markdown hooks align a table and fix an ending, and a
  hook that rewrote a golden file would fail every run after it. The
  three cases are `full`, `empty` and `failing-stage`.
- **`uireg feedback` is a parent command with one subcommand.**
  `render` is the whole of it today, and prd section 7.3 writes the
  command as `uireg feedback render <file>`. The parent refuses with
  one line that names the subcommand, so the person does not read the
  option library's own words. A render writes over no file: `--force`
  is the way past, and the file is opened with `O_EXCL`, so the check
  and the open are one call.

## Phase 3

**The three routes are as the PRD wrote them**, and they are
registered only where `--feedback-dir` is given. The asset route of
prd section 8.2, `GET /feedback/{file}`, is phase 4's.

Eight decisions the PRD left open.

- **The 201 answers three names: the directory, and the two files as
  paths under it.** The page shows the directory to the person and
  reads the two files back through the member route, so
  `{"name": "20261127-0931__a-key-is-unbound", "report":
  "<name>/report.md", "feedback": "<name>/feedback.json"}` is one
  answer both readers use. An absolute path of the server's disk was
  the other candidate; it names a directory the page cannot ask for.
- **The listing is an object, `{"reports": [...]}`, not a bare
  list.** It is the rule `GET /v1/index.json` follows: a second field
  is then added with no change to a reader.
- **A listing line is the name, the title, the kind and the recorded
  time.** The kind is one word — `bug`, `idea`, `question` — and a
  kind a later format adds reads as `unknown`, so a listing of a
  format this binary cannot decode still lists.
- **The listing is capped at 200 reports.** One modeller writes a few
  a day, so 200 is months of them, and the cap bounds the answer: a
  directory of a thousand reports would otherwise make one answer a
  megabyte. The constant is `feedbackListMax`.
- **Newest first comes from the name, not from a stat.** A report's
  directory begins with the minute it was written, and `os.ReadDir`
  sorts by name, so the entries are read backwards. A modification
  time would be a second truth, and a copied directory loses it.
- **A directory the listing leaves out is not served either.** The
  member route's test is the listing's own: the directory holds a
  `feedback.json` this binary can decode. prd section 8.2 asks for a
  member "in a directory the listing holds", and one rule in one
  function keeps the two answers the same.
- **The member route matches the name against the directory's own
  entries.** `os.ReadDir` answers the entries, the request's name is
  compared with each, and the entry's own name is what is joined. So
  nothing from a request reaches the file system, which is what prd
  section 11 asks. A `..%2f` name matches no entry and is a 404.
- **One mutex guards a write.** `DirName` asks which names are taken
  and the directory is made after that answer, so two posts in one
  minute with one title would race for one name. The lock makes the
  choice and the `Mkdir` one act, and the `O_EXCL` on each file is
  the second line.

## Phase 4

**The module records as the PRD wrote it.** The snapshot suppresses
the tap, the tap passes every call through, the three marks write the
stages, and no header and no cookie is read anywhere in the file.

Eleven decisions the PRD left open.

- **The default export is a factory, and `start` is a method.** prd
  section 6.3 writes `const fb = await recorder()` and section 9.1
  writes `recorder({page}); fb.start()`. The second is the one built:
  the constructor takes no time and reads nothing, and the snapshot of
  prd section 6.1 is the thing that awaits. A page can hold a recorder
  that has never run and show a button for it.
- **`start` and `finish` are the async pair; every other call is
  not.** A mark, a gesture, a status line and a fault are written from
  a value the page is holding, so none of them awaits.
- **The tap's test is `location.origin`, as prd section 6.2 writes
  it.** A page whose registry is another origin records no call, and
  the snapshot still reads that registry through `base`. The PRD gives
  the tap one rule and it is kept; a page on another origin cannot
  import the module anyway, because the routes answer no CORS header.
- **A call answers the page before its step is written.** The step is
  built from `res.clone()`, so the recording costs the page no time,
  and a call that is still being recorded at the finish is waited for:
  `finish` awaits the calls in flight before it sorts.
- **`resolved` writes one stage per type the ask named.** An ask
  carries a vector of types and the report groups the stages by the
  type they draw, so one stage for five types would lose four of them.
  A type with no hit is a failed stage: a miss is not the registry's
  error and it is the end of that type's chain.
- **`checked` with an empty `got` writes the fetch stage alone.** No
  bytes arrived, so there is no digest to compare, and a digest stage
  that said `failed` would be a second line about one fact.
- **`mounted` reads the error to name the stage that failed, and the
  page may say instead.** The loader throws one error and the recorder
  cannot see which of blob, import and render raised it. An error with
  a `stage` field of `blob`, `jsImport` or `render` is believed; with
  no field the message decides, and the default is `render`, which is
  the last stage. `whichFailed` holds the rule.
- **`note(text)` puts a word on the step recorded last.** `Step.note`
  is the PRD's field and nothing fills it, so the call that fills it
  is the one a page makes after the step it means. With no step it
  answers false and writes nothing.
- **`cancel` drops the steps and `finish` keeps them.** The dialog's
  Discard is a cancel, and a discarded recording is not a recording.
  `finish` calls the same function with `keep`.
- **The finish restores the exact value `window.fetch` held**, and
  only where the value is still the tap. Another tool may have wrapped
  fetch before this recorder did, and its wrapper is not this module's
  to take off; a page that wrapped fetch after the tap went on keeps
  its own wrapper.
- **A gap line is written once.** The same line from five hundred
  manifests is one fact, so `gap` writes a line the list does not hold
  already. This bounds `gaps` with no second cap.

**The one guard that the page and the ADL agree** (phase 4) is
`go/server/testdata/recorder-example.json`, decoded by
`TestRecorderExampleDecodes` in `go/server/feedback_assets_test.go`.
It holds one step of every branch of `What`, of `Sent`, of `Got` and
of `Outcome`, and both ways of every `Maybe`. The generated decoder
refuses an unknown key and a missing one alike, so a field the module
writes that the ADL does not name fails there. prd hole 14.3 is why
this test exists: `task generate` writes Go and no TypeScript.

## Phase 5

**The control is as the PRD wrote it.** One button in the header, the
step count after it, `Alt+Shift+F` on the window, and a dialog of a
title, a kind, the words and the three buttons.

Six decisions the PRD left open.

- **The dialog opens with the tap still on, and Send does the
  finish.** prd section 6.7 puts the finish at the press. The module
  has a `start` and a `finish` and no resume, so a **Keep recording**
  after a real finish could only call `start`, which empties the steps
  — the opposite of "carries on from where it was". The dialog is
  modal, so the page makes no call while it is up, and the finish —
  the second snapshot, the tap off — is the first thing Send does. The
  cost is that the window's two fault listeners are still on while the
  dialog is up; a fault there is recorded, which is a fact worth
  keeping. The other answer, a `resume` in `recorder.js`, changes
  phase 4's module for one button.
- **The count is polled, every 500 ms, while a recording runs.** A
  step is written by the fetch tap, by the two fault listeners and by
  each mark, so there is no one place in the page that could update a
  count: a manifest that answers a second after a click would leave a
  stale number. 500 ms is slower than an eye and cheaper than a
  repaint. The interval is cleared at the finish and at the discard.
- **`held` is the page's own state, and it is not `fb.running()`.**
  `held` means a recording exists: running, or finished and not sent.
  A send the server refused keeps the button at **Finish recording**,
  so the next press opens the dialog again with the person's words
  still in it, and Send is pressed again. With `fb.running()` as the
  test, the next press would start a second recording and lose the
  first.
- **The key is read from `event.code`, not `event.key`.** With Alt
  held, a browser answers `key` with the character the layout makes,
  which is not `F` on every layout. The key is left alone while an
  `input`, a `textarea`, a `select` or a contenteditable has the
  focus, which is also what keeps it from firing inside the dialog.
- **The page marks the resolve stage, `fb.resolved(ask, answer)`.**
  prd section 6.3 gives the three marks to a page that loads
  components, and this page loads none. It does resolve, though, and
  the key that matched is in the answer and not in the call, so a
  fetch tap cannot see it. The mark costs one line and gives the
  report's "The loader" section the one stage this page can honestly
  write; a type that misses reads as the failed stage it is.
- **A publish's gesture carries the file's name and its size.** Never
  the bytes: the tarball is megabytes, and the recorder keeps a digest
  of the body already.

**The hand pass of prd section 13 item 5.** Done in a headless
Chromium through the browser tools, against a binary built from this
tree. Repeat it this way:

1. Build the binary: `cd go && go build -o /tmp/uireg ./cmd/uireg`.
2. Make two temporary directories, one registry root and one feedback
   directory. Run
   `/tmp/uireg serve --root <root> --feedback-dir <fb> --addr 127.0.0.1:8123`.
3. Open `http://127.0.0.1:8123/registry/`. Press `Alt+Shift+F`. The
   button reads **Finish recording** and the count reads `1 step`,
   which is the status line the start wrote.
4. Bind a key: type `demo.Place`, component `demo-place`, range
   `^1.0.0`, press **bind**. It is refused — a component's name is
   `^[a-z_][a-z0-9_]*(\.[A-Za-z0-9_]+)*$` — and the refusal is a step.
   Make it `demo_place` and press **bind** again. The count rises.
5. Press **unbind** on the one row of the bindings table.
6. Resolve `demo.Place`. The hits table says there is no binding, and
   the recording holds the failed resolve stage.
7. Press **Finish recording**. The dialog opens with the title box
   focused. Press `Escape`: the dialog closes and the button still
   reads **Finish recording**. Resolve again and watch the count rise,
   which is the proof that Escape kept the recording.
8. Press **Finish recording**, fill the title, the kind and the words,
   and press **Keep recording**. The dialog closes and the words stay
   in it. Press **Finish recording** again: the words are still there.
9. Press **Send**. The status line reads
   `the report was written to <YYYYMMDD-HHMM>__<slug>`, the button is
   **Record feedback** again and the count is empty. The two files are
   in the feedback directory.
10. Read `report.md`. Every section of prd section 7.2 is there: the
    steps in order with the gestures, the status lines and the calls;
    "The loader" with the failed resolve; "The calls" with the whole
    refused `PUT /v1/bind`; the registry at the start and what
    changed; the faults; the gaps; the reading list.
11. The fallback: run a second registry with no `--feedback-dir`,
    record anything, and press **Send**. The status line reads
    `there is no feedback route on this registry; the recording was
    downloaded as feedback.json, and ...`, and `feedback.json` is in
    the browser's downloads. `uireg feedback render feedback.json`
    writes `report.md` beside it.

**What the pass found.** Nothing to fix in the page. Two things worth
writing down: a component's name is refused with the pattern, so a
`-` in a name is a refusal, not a bind; and the report's step times
are honest about a long pause, because the clock is the recording's
and not the wall's.

## Phase 6

**The page is as the PRD wrote it.** The list, the steps table, the
step's value as JSON, and the one line that says it is not a replay.
It reads the two report routes of prd section 8.2 and names no other.

Nine decisions the PRD left open.

- **A void branch is read both ways.** The recorder writes
  `{"bug": null}`, and the server stores what the generated encoder
  wrote, which is the bare string `"bug"`. The page meets the second
  form, so `branch()` answers a string as its own branch name. The
  browser pass found this: the kind read `—` and every stage read
  `stage` until it was fixed.
- **The open report is the address's fragment.** The listing's link is
  `#<the report's directory>`, and one `hashchange` listener opens it.
  So a reload opens the same report, a person can send the address to
  somebody else, and there is one place that opens a report.
- **The reader page's three files ride on the recorder's asset
  route.** `GET /feedback/{file}` serves them, and that route is not
  gated by the flag. The page itself is, which is what prd section 8.2
  asks. The other answer, a second asset route under the flag, is two
  routes for one directory.
- **`GET /feedback` is a 301 to `/feedback/`.** It is the admin page's
  own idiom: net/http writes the subtree redirect for a pattern that
  ends in a slash, and `{$}` is not such a pattern.
- **`hasFeedback` does not read the directory, and `hasGround`
  does.** The feedback directory is made by the first write (prd
  section 8.1), so a registry that has taken no feedback has no
  directory and still has a page: the listing answers an empty list,
  which is the page saying so. The testing ground's directory is
  another repository's build, and an absent one is a dead link.
- **A cell is cut, not wrapped.** Every table has a fixed layout, the
  narrow columns have their width, and a cell that holds more ends in
  an ellipsis. The whole text is the cell's `title`, and the value
  pane below holds all of it. A wrapped cell would change a row's
  height, and a click must move no control.
- **The steps table and the value pane each keep their height**, 18rem
  and 16rem. Choosing a step moves nothing, and opening a report moves
  nothing below the panel. The heading block keeps 7.5rem the same
  way.
- **A step is marked in the bad colour where it did not work**: a
  stage whose outcome is not `ok`, a call that was refused, did not
  complete or answered outside 2xx, and a fault. The word in the cell
  says the same thing — `failed:`, `400 refused:`, `raised` — so the
  colour is never the only carrier.
- **The serve banner names the reader page** where the flag is given,
  as it names the testing ground where that flag is given.

**The browser pass.** A headless Chromium, against a binary of this
tree, with the phase 4 example posted into the feedback directory by
`curl`. The list drew one report, newest first; **open** drew the
heading, the person's words, the two gap lines in the bad colour, and
17 steps with the six loader stages named; choosing the refused
`PUT /v1/bind` row put the whole step in the pane below and moved
nothing; and **the report, as Markdown** opened `report.md` as text.

## Phase 7

**The replay is as the PRD wrote it**, and the one committed
recording is real: it was recorded on the admin page in a headless
Chromium, against a binary of this tree, and `feedback.json` is the
file the server wrote, copied byte for byte.

Seven decisions the PRD left open.

- **A call that was refused when recorded is applied too, and the
  outcome is compared.** The registry's refusals are its behaviour, so
  a bind it took and now refuses, and one it refused and now takes,
  are each a line in `Result.Differences`, and the test fails on them.
  The other answer — skip a refused call — would hide exactly the
  change this replay exists to catch. The refusal's own words come
  from the report's `callOutcome`, so a difference reads as the
  report's table does.
- **Every call that is not a write is passed over.** A read changes
  nothing, so `GET /v1/resolve` and `GET /v1/bindings.json` are not
  applied and are not counted. `Applied` is the write steps alone.
- **The replay drives the store, not a server.** `Replay` opens a
  `store.Store` over the root and calls `Bind` and `Unbind`. The route
  decodes the same `Binding` the step holds and calls the same
  method, so an HTTP server in the test would add a port and tell the
  reader nothing new.
- **A difference says what the registry holds now, then what the
  recording ended with**, as "the binding `user:dj/demo.Place` is
  bound to geoloc@^1.0.0, and the recording ended with geoloc@^2.0.0".
  The reader is looking at the registry, so the registry comes first.
- **The lines come out in the `Registry`'s own field order**: the
  components, then the bindings, each sorted by name. So the first
  line is the first field that differs, which is what prd section 10
  asks for. Where the two hold the same components and the same
  bindings and the generated equality still says no, the one line says
  the order differs: a vector is compared in order and these maps are
  not.
- **`registryOf` reads the store the way the recorder reads the
  registry**: `Index()` for the components, lowest version first,
  `Get` for each manifest, and `Bindings()` in the file's order. prd
  section 6.1 is the snapshot, and a replay that read them in another
  order would differ in the order alone.
- **A recording with no `ending` is `Compared: false`, not a
  failure.** prd section 5 lets the finish fail to read the registry.
  The result says there was nothing to compare, and `Summary` writes
  that line, so a test logs it instead of passing in silence. The test
  that finds no recording at all skips with the pattern it looked
  under, for the same reason.

**The recording.** `recordings/unbind-miss.json`: 20 steps, 3 write
steps, no skip. It is prd section 10, and the pass is phase 5's:
bind `demo.Place` to `demo-place@^1.0.0`, which is refused because a
component's name takes no hyphen; bind `demo_place@^1.0.0`, which is
taken; press **unbind** on the row; resolve `demo.Place`, which
misses. The replay applies the two binds and the unbind, and the
registry it builds is the empty one the recording ended with.

## Phase 8

**The documentation says what was built, not what was planned.** The
phase wrote five pages and corrected a sixth: `docs/features/README.md`
gains the line for 004, `docs/overview.md` a fourth feature row and a
sentence that puts feedback in the lifecycle, `docs/tutorial.md` a
step 13 on sending feedback, and `README.md` and `AGENTS.md` the
sections the plan names. The PRD is corrected in place where the
building went another way.

Six decisions the PRD left open.

- **The PRD is corrected in place, and the status paragraph lists the
  corrections.** The other answer, a "what changed" section at the
  end, leaves a reader of section 6.7 reading a design that was not
  built. The house form puts the tick on the decision, so the decision
  is the thing that must be true. Eight places changed: the status
  paragraph, section 5's note on a `Void` branch, section 6.3's
  snippet and the sentence under it, section 6.7 whole, section 7.3's
  `--force`, section 8.2's count and its 301, section 9.1's snippet,
  and holes 14.3, 14.4 and 14.7.
- **`README.md` has no table of `serve` flags, so `--feedback-dir` has
  one of its own.** The page names a flag in the sentence that needs
  it — `--no-pages`, `--public-url`, `--max-upload` — and a table of
  every flag would be a second place to keep in step with `--help`.
  The feedback section holds a two-row table, "none" against
  `--feedback-dir <dir>`, because the difference between the two is
  the thing a reader has to understand.
- **The routes table of "The service" gains the five routes**, with
  one line under it saying which four need the flag. A reader looks
  there for a route, and a route that is only in a later section is a
  route they do not find.
- **"One binary, four pages" is now five.** The feedback reader is a
  page of the binary, and it is served only where the flag is. The
  heading counted the pages, so the heading changed.
- **"No page adds a route" keeps its words and gains its exception.**
  prd section 8.1 is the argument: with no `--feedback-dir` the rule
  is true whole, and the flag is what makes the write surface an
  explicit act. Dropping the rule would lose the reason the flag
  exists.
- **`AGENTS.md` names the Go packages under the layout table, not in
  it.** The table is one row per top-level directory, and `go/` is one
  row of it. A row per Go package would make the table a second
  listing of `go/`, so the packages are a paragraph below it, with
  `go/feedback`, `go/feedbackcmd` and `go/server/feedback/` named.

**`README.md` and `AGENTS.md` are not in the commit of this phase.**
Both already held uncommitted work of another change — the testing
ground moving into this project — and staging either would have
committed somebody else's work with this one. The two edits stand in
the working tree, and they land with that change.

**What the writing found.** Two things the PRD said that the code
does not do, beyond the four the status paragraph names: the recorder
is a factory whose `start` awaits, where prd section 6.3 wrote
`await recorder()`; and `uireg feedback render` refuses a `report.md`
that exists, which `--force` is the way past, and no section said so.
Both are corrected. Hole 14.4 is the one the ground's move rewrote: it
read "the ground page is built by the host repository", and the ground
is built here now, so what is left of the hole is that the page does
not import the recorder.
