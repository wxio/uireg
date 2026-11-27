# 004-feedback-recording: feedback recorded on the page

`uireg` has no way for a person to say "this is wrong" that carries
what an engineer needs to fix it. A component fails to draw, a binding
resolves to the version nobody expected, a publish is refused with one
line of text — and all that reaches the engineer is a sentence typed
from memory. This feature specifies **a feedback recording**: a button
starts it, the page records every call to the registry, every step the
loader took, every gesture the person made and every error the browser
raised, a second press ends it and asks for a few words, and the
result is one directory holding a typed value and the Markdown report
rendered from it.

The reader of the report is an agent, and the test of the report is
this: from the directory alone, the agent can write the failing test
case, or can tell the component's author which of their files is at
fault. Section 3 is that argument. **Section 4 is the one that matters
most**: what `uireg`'s internal state actually is, which is not the
shape an editor's state has, and what follows for a recording.
Section 5 is the state in ADL, section 6 the recording, section 7 the
report, section 8 the routes, section 9 the page, section 10 the
replay. Section 12 names the iterations this first cut must not
preclude.

**Status.** Written 2026-11-27. **Built 2026-11-27**, phases 1 to 8 of
[plan.md](plan.md), each ticked there as it landed.
[notes-decisions.md](notes-decisions.md) is every decision the
building took that this page did not state. Four things landed
differently from the text as it was first written, and each is
corrected in place: the dialog opens with the tap still on and **Send**
does the finish (section 6.7); the recorder is a factory and `start`
is what awaits (section 6.3); a `Void` branch is read in two written
forms (section 5); and there are five routes, not four (section 8.2).
The testing ground moved into this project while the work ran, which
reworded hole 14.4. The holes are named in section 14.

## Decisions at a glance

Each concern is a heading; the ticked line is the decision, and each
unticked line is a runner-up. To change a decision, move the tick and
say why in the section the concern cites.

### what a recording holds

- [x] **the registry's whole state at both ends, and every step
      between** — calls, loads, gestures, faults, status lines
      (sections 4, 6)
- [ ] the calls alone, as a HAR file
- [ ] a DOM recording or a video
- [ ] the person's words alone, as an issue

### where the state is defined

- [x] **one ADL module, `adl/feedback.adl`, which imports the
      protocol's own types** (section 5). A step that carries an `Ask`
      carries `uireg.Ask`, not a restatement of it
- [ ] a hand-written JSON shape in the page, parsed by hand in Go
- [ ] a Go struct, with the page writing JSON to match it

### who renders the report

- [x] **the server, from the typed value** (section 7). The page sends
      one `Feedback`; the server writes `feedback.json` and
      `report.md`, and the renderer is Go with tests over it
- [ ] the page, as the host repository's editor does: the page builds
      the Markdown and the server writes the bytes it is given

### the fallback, where there is no route

- [x] **the page downloads `feedback.json` alone, and
      `uireg feedback render <file>` writes the report beside it**
      (sections 7.3, 9.3). One renderer, in Go
- [ ] the page renders the Markdown too, so the download is both
      files. It is a second renderer, and the two would drift

### what the page sends

- [x] **the typed value alone**, as the ADL JSON of one `Feedback`
      (sections 5, 8)
- [ ] a multipart form of the pieces
- [ ] the Markdown, with the value beside it

### how the page sees the calls

- [x] **one tap, over `window.fetch`, on this origin's `/v1/` paths**
      (section 6.2). It is installed while a recording runs and taken
      off at the finish
- [ ] a seam each page routes its calls through, as the admin page's
      `ask` is. It is cleaner and it misses every call a component
      makes
- [ ] the Resource Timing entries, after the fact

### where the loader's steps come from

- [x] **the page marks them**, through three calls the recorder
      publishes: `resolved`, `checked`, `mounted` (section 6.3). A
      hash check and an `import()` are not visible to a fetch tap
- [ ] the recorder wraps the loader. There is no one loader: the proof
      page, the testing ground and a host page each have their own

### the blobs

- [x] **by name, size and SHA-256; never the bytes** (section 4.3). A
      replay against a registry that has the version is exact; against
      one that has not, the recording says which blob is missing
- [ ] the bytes of every member the page fetched
- [ ] the published tarball, as a part beside the report

### what a publish's body becomes

- [x] **its size and its SHA-256, and the manifest the route
      answered** (section 6.2). The tarball is megabytes and the
      registry already holds it
- [ ] the tarball, base64 in the step

### where a report goes

- [x] **a directory under `--feedback-dir`, one per report; with no
      flag the page downloads the typed value** (section 8)
- [ ] a directory always, under the registry's root
- [ ] a download always; the person saves it where they want

### does a page add a route

- [x] **yes, and it is the first** (section 8.1). The rule "a page
      adds no route, so `--no-pages` takes away no capability" holds
      where the flag is not given: with no `--feedback-dir` there is
      no route
- [ ] no: the page downloads the files and the registry stays a
      registry

### which pages can record

- [x] **any page the registry serves, by importing one module** from
      `/feedback/recorder.js` (section 9.1). The admin page imports
      it; the testing ground may; a page of another origin cannot
- [ ] the admin page alone
- [ ] every page, with the recorder inlined into each

### the component's own state

- [x] **the seam alone**: what the page passed in, what came out, what
      it threw (section 4.4). A component is another author's code
- [ ] the component's own signals, through a contract it would have
      to implement

### a replay

- [x] **a fresh registry root in a Go test**: apply each write step,
      then compare with the recorded ending (section 10)
- [ ] a replay on the page, stepping through the loader again
- [ ] no replay; the report is read and not run

### a reader

- [x] **a page at `/feedback/`** that lists the reports and steps
      through one (section 9.4), served only where the flag is
- [ ] no page; the files are read in an editor

### how a recording is started

- [x] **a button on the page, and `Alt+Shift+F` anywhere on the
      origin** (section 9.2)
- [ ] a button alone
- [ ] a query parameter, `?record`, alone

### what is never recorded

- [x] **a request header, a cookie and a body over the cap**
      (section 6.6). `uireg` has no auth today, and a recording that
      learns to carry one is a recording that leaks it tomorrow
- [ ] everything the tap sees

### the clock

- [x] **milliseconds since the start of the recording**, from
      `performance.now`, with the wall clock on the recording alone
      (section 6.5)
- [ ] a wall-clock stamp per step

### one at a time

- [x] **one recording per tab**; the button is start and finish
      (section 9.2)
- [ ] several, named

## 1. Goals and scope

Goals, in priority order:

1. A report an agent can act on without asking a question back: the
   registry's state, the calls with their typed bodies, the loader's
   step chain, and what the browser raised, in one directory.
2. The person types a title and a few words, and presses one button.
3. The recording costs nothing the page does not already pay. A
   snapshot is two `GET`s and a manifest per version; a step is a
   value the page is holding anyway.
4. The same button with a flag and without one. The page tries the
   route and downloads when there is none.
5. Every shape is an ADL type, so a reader in Go and a reader in the
   browser agree without a word of prose between them.

Out of scope, with the reason:

- **A screenshot.** A picture is the one thing in a report that cannot
  be replayed, and taking one costs a permission prompt or a DOM
  rasteriser. Section 12 holds it as the first iteration to come.
- **A narration.** The same, and it needs a transcription service
  `uireg` does not have.
- **A recording that survives a reload.** A reload resets the page's
  state and the tap; the second half could not be read against the
  first. A recording is tab state.
- **Sending a report anywhere but a file.** An issue tracker is a sink
  to add behind the same `save` later.
- **Auth on the new routes.** The registry has none. The feedback
  routes have exactly the authority every other route has, which is
  the whole of section 11.

## 2. What is wrong today

Three failures, each common, and none of them reportable.

**A component does not draw.** The page resolved a type, fetched a
module, and the import threw. The person sees an empty box. The
evidence — which key matched, which version it resolved to, which
file 404'd, which bare specifier the import map did not have — is in
a console the person will not copy, in an order they cannot
reconstruct.

**The wrong version drew.** A binding is mutable and a range is a
range. "It changed" is true and useless: the report must say which
key matched, what the range was, which versions existed at that
moment, and which one the registry chose.

**A publish was refused.** The route answers one line of plain text.
The report must carry the line, the name and version attempted, the
size and digest of the tarball, and the registry's state before and
after, so an engineer can tell a bad package from a bad store.

## 3. What the report is for

The report is read by an agent, as the first thing in a prompt, and
the prompt is "fix this". The measure is the number of questions the
agent must ask before it can start, and the design aims at zero. Four
things get it there, and each is a section of the file.

**The registry's state, in full, at both ends.** Not a sentence about
it. Every component, every version, every manifest's essentials, and
every binding, as the page read them. The state is kilobytes, so
there is no reason to summarise it (section 4.2).

**The calls as typed values.** An agent turns one recorded `Ask` and
its `Answer` into a case in `store/resolve_test.go` by copying it.
Prose — "I asked for the date picker" — cannot be copied anywhere.

**The loader's chain, stage by stage.** Resolve, fetch, digest,
blob, import, render. Each stage has its own way to fail and the
report names the stage that did (section 4.4).

**The reading list.** A footer naming the files that handle what the
report shows: the resolve order, the member route, the loader's
contract, the store. An agent with the repository open starts in the
right place; one without it knows what to ask for.

Three readers want the one file:

| reader                      | opens a report to                            | and needs                                      |
|-----------------------------|----------------------------------------------|------------------------------------------------|
| the registry's own engineer | see which route answered what, and why       | the calls, the state at both ends, the refusal |
| a component's author        | see their own module fail in somebody's page | the manifest, the digests, the import's error  |
| an agent                    | fix one of the two without asking a question | every value above, typed, and the reading list |

## 4. What `uireg`'s state is, and why it is not an editor's

This is the section the rest of the design follows from. A recording
is only as good as its model of the application's state, and
`uireg`'s state has a different shape from the state of the editor
this method is usually described for.

**The usual shape.** An editor holds one document in one engine. The
document changes only through a stream of commands, each a typed
value, each answered. So a recording is an opening text and a list of
commands, a replay is sending them again, and the whole of the
application's state is reachable by replaying from the opening. One
stream, one engine, one truth.

`uireg` has none of those three. Its state is in four places, with
four different answers to "can a recording hold this".

### 4.1 Four states, four answers

| the state                                 | where it lives          | how it changes        | a recording holds        |
|-------------------------------------------|-------------------------|-----------------------|--------------------------|
| the registry: the index and the bindings  | the server's root       | publish, bind, unbind | all of it, at both ends  |
| the blobs: every member of every version  | the server's root       | publish               | name, size and SHA-256   |
| the page: the ask, the answer, the mounts | one browser tab         | a fetch, a gesture    | all of it, as it happens |
| the component: whatever it holds          | another author's module | its own code          | the seam alone           |

Four consequences, each a decision above.

### 4.2 The durable state is small, so it is kept whole

A registry of five components and twenty bindings is a few kilobytes
of JSON. There is no argument for a delta, a digest or a summary: the
recording holds the whole state at the start and the whole state at
the finish, and the difference between them is computed by whoever
reads it. An editor cannot do this — a document is megabytes and the
opening text is the only affordable snapshot — and much of the
complexity of recording an editor comes from that one fact. `uireg`
is spared it.

This is what makes the replay of section 10 cheap and exact: a test
builds an empty root, applies the write steps, and compares its state
with the recorded ending, field by field, through the generated
equality function.

### 4.3 The blobs are the one thing too big to carry

A published version is a tarball of a built module, a stylesheet and
some `.adl` files: tens to hundreds of kilobytes, and a report with
five of them is a report nobody will open. So a recording names a
blob and never carries it: the path, the size and the SHA-256 that
the manifest already states.

The cost is honest and small. A replay in the registry that holds the
version is exact. A replay elsewhere can go as far as the first fetch
of a member and then says, in one line, which digest it cannot
produce. That line is a better artefact than a 40 MB report.

### 4.4 Foreign code has a seam, not an interior

A component is another author's module, fetched at run time and
imported into the page. Nothing in `uireg` can see inside it, and
nothing should pretend to: a contract that asked every component to
publish its state would be a contract most components would implement
badly and some would implement dishonestly.

What `uireg` does own is the seam, and the seam is exactly the part
that fails. The loader's chain is six stages, and each stage fails in
its own way:

| stage   | what happens                               | how it fails                            |
|---------|--------------------------------------------|-----------------------------------------|
| resolve | one `Ask` out, one `Answer` back           | no hit; the key nobody expected matched |
| fetch   | each `FileRef` of the manifest is got      | 404, a proxy's HTML, a truncated body   |
| digest  | SHA-256 of the bytes against the `FileRef` | a mismatch: the store or the proxy lied |
| blob    | an object URL over the bytes               | a Content-Type the browser will not run |
| import  | `import()` of the blob URL                 | a bare specifier the import map lacks   |
| render  | the module's export is called with a value | it throws; it draws nothing             |

A recording that names the stage and carries that stage's values
answers "whose bug is this" in one read. That is the whole diagnostic
claim of this feature, and it is why section 6.3 asks the page to mark
three of the six stages rather than inferring them from a fetch tap.

### 4.5 There is no engine to replay into

An editor's replay runs in one process against one deterministic
engine. `uireg`'s writes cross HTTP into a file-backed store, and its
reads are made by a browser with a cache, an import map and a
component. So "replay" splits in two, and this feature does the first:

- **The server's half is replayable** and is a plain Go test:
  publish, bind and unbind applied to a fresh root (section 10).
- **The page's half is not replayable, only re-readable.** The
  recording says what happened, in order, with every value; a reader
  page draws it (section 9.4). Making the page's half run again needs
  the blobs, which section 4.3 has already refused to carry.

Naming that split early is what keeps the ADL honest: a `Step` is not
promised to be re-executable. It is promised to be complete.

## 5. The state, in ADL

One new module, `adl/feedback.adl`, generated to Go by `task
generate`, which already reads `../adl/*.adl`. It imports the
protocol's own types, so a recorded ask is `uireg.Ask` and a recorded
binding is `uireg.Binding`, with no second shape to keep in step.

```adl
module feedback {

import uireg.Ask;
import uireg.Answer;
import uireg.Binding;
import uireg.Manifest;
import uireg.TypeName;
import sys.types.Maybe;

/// One feedback recording: the registry as it was, everything that
/// happened, the registry as it ended, and the person's words.
struct Feedback {
    /// The format, for a reader that meets a later one. This is 1.
    Word32 format = 1;
    String title;
    Kind kind;
    /// When the recording started, RFC 3339.
    String recorded;
    /// The person's words. Markdown, as typed.
    String said = "";
    /// Which page recorded it, and on what.
    Where where;
    /// The registry's whole state when the recording started.
    Registry opening;
    Vector<Step> steps = [];
    /// The registry's whole state at the finish. Absent when the
    /// reads at the finish failed, with why on the recording.
    Maybe<Registry> ending;
    /// Why a part of the recording is missing: a read that failed, a
    /// cap that was reached. One line each.
    Vector<String> gaps = [];
};

/// What the person means by sending it. The report's words follow it.
union Kind {
    Void bug;
    Void idea;
    Void question;
};

/// The page the recording was made on, and the browser it ran in.
struct Where {
    /// The page's own name: "registry", "ground", "tutorial", or one
    /// a host page gives.
    String page;
    String url;
    /// The registry's base, as the page reaches it.
    String base;
    String userAgent;
    Word32 width = 0;
    Word32 height = 0;
};

/// The registry's durable state, as the page can read it. The blobs
/// are named by their manifests and never carried (section 4.3).
struct Registry {
    Vector<Component> components = [];
    Vector<Binding> bindings = [];
};

struct Component {
    String name;
    Vector<Version> versions = [];
};

struct Version {
    String version;
    /// Absent when the manifest could not be read; the reason is a
    /// gap on the recording.
    Maybe<Manifest> manifest;
};

/// One thing that happened, at a time.
struct Step {
    /// Milliseconds since the start of the recording.
    Word32 at;
    What what;
    /// A word from whoever made the recording, for a step that needs
    /// one. Empty in a recording the page made on its own.
    String note = "";
};

union What {
    /// One call to the registry, as the tap saw it.
    Call call;
    /// One stage of the loader, as the page marked it.
    Stage stage;
    /// Something the person did on the page.
    Gesture gesture;
    /// A line the page's status said.
    String status;
    /// An error the browser raised.
    Fault fault;
};

/// One call to a route under /v1/, with its typed body where the
/// route has one.
struct Call {
    String method;
    /// The path and the query, as asked, without the origin.
    String path;
    Word32 status = 0;
    /// The round trip, in milliseconds.
    Word32 took = 0;
    Sent sent;
    Got got;
};

/// What crossed on the way out.
union Sent {
    Void nothing;
    Ask ask;
    Binding bind;
    /// A publish: the tarball's size and digest, never its bytes.
    Blob publish;
};

/// What crossed on the way back. A refusal is plain text, which is
/// what every route answers (section 7.2).
union Got {
    Void nothing;
    Answer answer;
    Manifest manifest;
    Vector<Binding> bindings;
    /// GET /v1/index.json: a name and its versions, as that route
    /// answers them. It is not a [Registry], which carries the
    /// manifests too.
    Vector<IndexEntry> index;
    /// The route refused, and this is the line it wrote.
    String refused;
    /// The call did not complete: the browser's message.
    String failed;
    /// A body of a kind no branch above names: its size and digest.
    Blob other;
};

struct IndexEntry {
    String name;
    Vector<String> versions = [];
};

struct Blob {
    Word64 size = 0;
    String sha256 = "";
};

/// One stage of the loader's chain (section 4.4). The page marks it.
struct Stage {
    Which which;
    /// The type the page is drawing, where there is one.
    Maybe<TypeName> typeName;
    /// The component and version, once the resolve has named them.
    String component = "";
    String version = "";
    /// What the stage was working on: a member's URL, a specifier.
    /// It is not named `what`, which is one word for one thing here:
    /// the branch of a [Step].
    String target = "";
    Outcome outcome;
};

union Which {
    Void resolve;
    Void fetch;
    Void digest;
    Void blob;
    Void jsImport;   /// "import" is a reserved word in ADL
    Void render;
};

union Outcome {
    Void ok;
    /// It did not work, and this is the message.
    String failed;
    /// The digests differed: what the manifest said, what the bytes
    /// hashed to.
    Mismatch mismatch;
};

struct Mismatch {
    String wanted;
    String got;
};

/// Something the person did. The name is the page's own word for the
/// control, and the fields are what the control carried.
struct Gesture {
    String name;
    Vector<Field> fields = [];
};

struct Field {
    String key;
    String value;
};

struct Fault {
    /// "error" or "unhandledrejection".
    String kind;
    String message;
    String stack = "";
};

};
```

Seven things the shape decides.

- **A step is one of five kinds, and the union is the extension
  point.** Every iteration section 12 names adds a branch, not a
  field: a shot, a narration, a build. A reader of format 1 that meets
  an unknown branch says so and reads the rest.
- **The protocol's types are imported, never restated.** A change to
  `Ask` changes the recording with no edit here. This is the one
  argument that earns the ADL module.
- **A refusal is a string, because every route answers plain text.**
  The alternative is a typed error, which the routes do not have; this
  feature does not invent one (section 14.2).
- **A blob is a size and a digest.** Three places need it — a publish
  body, an unrecognised body, a fetched member — and they share one
  struct.
- **`Maybe` where a read can fail, and a gap line beside it.** A
  recording with a hole says where the hole is. A recording that
  refuses to exist because one manifest 404'd is worth nothing.
- **The time is a number, not a stamp.** A step is placed against the
  recording's start, which is the only clock both the page and a
  reader agree on (section 6.5).
- **A `Void` branch has two written forms, and both are read.** The
  generated Go encoder writes a branch with no value as the bare
  string of its name, `"bug"`; the recorder writes the object form,
  `{"bug": null}`, which the generated decoder takes as well. So a
  `feedback.json` the registry wrote and a `feedback.json` the page
  downloaded differ in those bytes and hold the same value. **A reader
  of this file must take both**, and the reader page of section 9.4 is
  the one that learned it the hard way: every kind read `—` and every
  stage read `stage` until it did.

## 6. The recording

### 6.1 Start

The recorder reads the registry's whole state and starts listening.
The read is `GET /v1/index.json`, `GET /v1/bindings.json`, and one
`manifest.json` per version, in parallel; a manifest that fails leaves
`Maybe` empty and writes one gap line.

**The snapshot's own reads are not steps.** They are the recorder's
reads, not the page's, and a registry of twenty versions would open
every recording with twenty-two calls nobody made. The tap is
suppressed while the snapshot is read, at both ends, and a read that
fails becomes a gap line instead of a step.

The `Where` is filled from `location`, `navigator.userAgent` and the
viewport, and the page's own name, which the page passes when it
starts the recorder.

### 6.2 The tap

While a recording runs, `window.fetch` is replaced. Every call is
passed through unchanged; a call whose URL is this origin's and whose
path starts `/v1/` becomes a step. The tap reads:

- the method and the path with its query;
- the request body, where the route has a typed one: a `PUT /v1/bind`
  is a `Binding`, a `POST /v1/resolve` is an `Ask`, a
  `POST /v1/publish` is a `Blob` of the body's size and digest. A
  `GET /v1/resolve` carries its ask in the query, so the tap reads the
  query into an `Ask` and the step holds the same typed value either
  way. A `DELETE /v1/bind` carries its key in the query, which the
  step's `path` already holds, so it sends nothing;
- the status, and the round trip from `performance.now` either side;
- the answer: parsed into its branch by the route, and kept as the
  refusal's text where the status is not 2xx.

A call to any other origin, and a call to a path outside `/v1/`, is
passed through and not recorded. The tap is taken off at the finish,
and it restores the previous `fetch`, whatever it was.

A body that is not the JSON of a branch above becomes `Got.other`, a
`Blob` of its size and digest. **A member fetch is such a body**: the
loader's `GET /v1/c/<name>/<version>/component.js` is recorded with
the digest of the bytes that arrived, which is the value the digest
stage of section 6.3 then passes or fails on. So the two records do
not duplicate: the call says what arrived, the stage says what the
page made of it.

The body of a publish is read as a digest and never kept: the page
hashes it with `crypto.subtle` and keeps the hex and the length.

### 6.3 The stages the page marks

A fetch tap cannot see a digest check, an `import()` or a render, so
the recorder publishes three calls for a page that loads components:

```js
const fb = recorder({ page: 'ground' });  // the module's default export
await fb.start();                   // the snapshot; the only await
fb.resolved(ask, answer);           // the resolve stage, both values
fb.checked(ref, url, wanted, got);  // the fetch and digest stages
fb.mounted(typeName, component, version, error);  // blob, import, render
```

**The factory takes no time, and `start` is what awaits.** A page can
hold a recorder that has never run, and show a button for it; the
snapshot of section 6.1 is the thing that reads the registry, so it
is `start` and `finish` that are the async pair. A mark, a gesture, a
status line and a fault are each written from a value the page is
holding, so none of them awaits.

Each writes one or two `Stage` steps with the right `Which`. A page
that calls none of them still gets a complete recording of its calls;
the loader's chain is simply absent, and that is the honest answer for
a page that does not load components.

### 6.4 Gestures, the status line and faults

- **A gesture** is one line the page writes where it acts. The admin
  page writes one in `bind`, `unbind`, `resolve` and `publish`, with
  the fields the form carried. A gesture is never inferred from a DOM
  event: an inferred gesture is a guess, and the page already knows.
- **The status line** is recorded where it is set, in `theStatus`, so
  the page's own account of each refusal is in the recording in the
  words it showed.
- **A fault** is `error` and `unhandledrejection` on the window, with
  the message and the stack. A component that throws asynchronously
  reaches the report this way even when no stage marked it.

Nothing is polled, and no signal is watched. Every one of these is
written at the one place the page already changes that state.

### 6.5 The clock

Each step carries milliseconds since the recording's start, from
`performance.now`. **A call's time is when it began**, not when it
answered, and its round trip is beside it; a step is appended when it
is complete, so the list is sorted by `at` once, at the finish. The
wall clock appears once, on the recording, as RFC 3339. This keeps the steps readable as a timeline, keeps the file
stable across time zones, and means a recording made at 3 a.m. and one
made at noon compare field for field.

### 6.6 What is never recorded, and what the caps are

Never: a request header, a cookie, a response header, or a body over
the cap. `uireg` has no auth today, and a tap that learns to carry
headers is a tap that leaks the token the day one is added.

The caps, and what happens at each:

| what                      | cap    | at the cap                           |
|---------------------------|--------|--------------------------------------|
| steps in one recording    | 2 000  | stop recording steps; one gap line   |
| a recorded body, parsed   | 256 KB | keep it as a `Blob`, with a gap line |
| a status or refusal line  | 4 KB   | cut, with an ellipsis                |
| a stack                   | 8 KB   | cut, with an ellipsis                |
| the whole `feedback.json` | 8 MB   | the route refuses with the size      |

A recording that hits a cap says so on the recording, in `gaps`. A
recording that silently drops a step teaches an agent the wrong thing.

### 6.7 Finish

The finish press opens the dialog, **and the recording is still
running while it is up**. The dialog takes a title, a kind and the
words, and has three buttons: **Send**, **Keep recording**,
**Discard**. Escape is keep recording. The finish itself — the second
read of the registry's state, and the tap coming off — is the first
thing **Send** does.

**The order follows from the recorder, and from what Keep recording
means.** The module has a `start` and a `finish` and no `resume`, so a
**Keep recording** pressed after a real finish could only call
`start`, which empties the steps. That is the opposite of "carries on
from where it was", which is the one thing the button promises. So the
press opens the dialog, Send finishes, and Keep recording closes the
dialog over a recording that never stopped. The other answer, a
`resume` in the module, is a change to the recorder for one button.

The dialog is modal, so the page makes no call while it is up and the
tap sees nothing. The two window fault listeners are still on, and a
fault raised while the dialog is up is recorded — which is a fact
worth keeping, not a leak.

## 7. The report

The server writes two files per report, from the one value it is
sent.

### 7.1 The directory

`<feedback-dir>/<YYYYMMDD-HHMM>__<slug>/`, holding:

| file            | what it is                                          |
|-----------------|-----------------------------------------------------|
| `feedback.json` | the `Feedback` value, in the ADL JSON of the module |
| `report.md`     | the Markdown, rendered from that value              |

The title reaches the directory name only through `slug`, which keeps
`[a-z0-9-]` and cuts at 40. Nothing the client sends is used as a
path. A name that is taken gets `-2`, `-3`, and the directory is made
with `Mkdir` and the files with `O_EXCL`, so two reports in one minute
with one title are two directories.

### 7.2 The Markdown

Sections in the order an agent reads them: the complaint, the
reproduction, the evidence, the context.

| section       | holds                                                                  |
|---------------|------------------------------------------------------------------------|
| the heading   | the title, the kind, the time, the page, the base, the browser         |
| What was said | the person's words, as typed                                           |
| What happened | the steps as a table: time, kind, one line each, the outcome           |
| The loader    | the stage chain per mount, where there was one, with the failing stage |
| The calls     | one fenced block per call that failed, with the typed body as JSON     |
| The registry  | the state at the start, and what changed by the finish                 |
| The faults    | each error with its stack                                              |
| Gaps          | every line of `gaps`, or "none"                                        |
| Reading       | the files that handle what the report shows                            |

"What changed" is computed, not recorded: components added, versions
added, bindings added, moved or removed, as a short list. The
generated equality function over `Registry` says whether there is
anything to write at all.

A report of a recording with no failure is still a report: the
sections are the same, the outcomes are all `ok`, and the person's
words carry the point. That is the `idea` and `question` kinds.

### 7.3 One renderer, reachable from the command line

`uireg feedback render <feedback.json>` writes `report.md` beside the
file, and `uireg feedback render --out -` writes it to standard
output. It is the same function the route calls, so a report made from
a download and a report made by the server are the same bytes.
`uireg feedback` is a parent command and `render` is its one
subcommand today. **A render writes over no file**: the file is opened
with `O_EXCL`, so the check and the open are one call, and `--force`
is the way past.

This is what makes the no-flag fallback honest. The page downloads the
typed value, which is the thing with all the information in it, and
the person who wants the Markdown runs one command. A renderer in the
page would be a second implementation of section 7.2 in another
language, and the two would differ within a month.

## 8. The routes

### 8.1 Only with the flag

`--feedback-dir <dir>` turns the feature on. With no flag there is no
route, the page's `POST` gets a 404, and the page downloads the two
files instead (section 9.3). This keeps the rule the pages have
followed until now — a page adds no capability the service lacks —
true of every build that does not ask for feedback, and makes turning
the write surface on an explicit act.

The directory is made on the first write, not at start-up, so a
read-only checkout serves the pages and fails only the save.

### 8.2 The five routes

| route                            | what it does                                          |
|----------------------------------|-------------------------------------------------------|
| `POST /v1/feedback`              | one `Feedback` in; the directory, both files, 201 out |
| `GET /v1/feedback`               | the reports, newest first: name, title, kind, time    |
| `GET /v1/feedback/{name}/{file}` | one listed report's `report.md` or `feedback.json`    |
| `GET /feedback/{file}`           | the recorder module and the reader page's two files   |
| `GET /feedback/{$}`              | the reader page itself                                |

**The three write and read routes need the flag; the asset route does
not.** `/feedback/recorder.js` is served wherever the pages are, since
a page that records and downloads is useful with no directory to write
into. `GET /feedback/{$}`, the reader page, is registered only where
the flag is given: a reader with nothing to read is a dead page
(section 9.4).

The two `GET` report routes read only what the directory itself names:
the listing is built by reading the directory, and a member is served
only when it is one of the two names above, in a directory the listing
holds. No path from a request is joined onto a directory.

`GET /feedback` is a 301 to `/feedback/`, which net/http writes for a
subtree pattern and does not write for `{$}`. It is the admin page's
own idiom.

`POST /v1/feedback` answers no CORS header, as `publish` and `bind`
answer none: it is for a page of this origin.

### 8.3 What it refuses

| the case                        | the answer                            |
|---------------------------------|---------------------------------------|
| no `--feedback-dir`             | 404, as the route does not exist      |
| a body over 8 MB                | 413, with the cap                     |
| a body that is not a `Feedback` | 400, naming the field                 |
| `format` that is not 1          | 400, naming the format it holds       |
| an empty title and empty words  | 400: a report with nothing said in it |
| the directory cannot be written | 500, with the reason                  |

## 9. The page

### 9.1 One module, imported by any page of the origin

`/feedback/recorder.js` is an ES module with no build step, as the
admin page is. Its default export starts a recorder:

```js
import recorder from '/feedback/recorder.js';
const fb = recorder({ page: 'registry' });
await fb.start(); fb.gesture('bind', {key, component}); await fb.finish();
```

The admin page imports it. The testing ground may import it by URL;
`uireg` does not require it, and a ground that does not is a ground
with no feedback button and nothing broken. A page on another origin
cannot: the routes answer no CORS header, by design.

### 9.2 The control

The admin page gains one button, **Record feedback**, in the header
beside the status line. It is start and finish: the label changes to
**Finish recording**, and a count of steps appears after the button,
in the free space, so no control moves (the page's rule: a click never
moves a control). `Alt+Shift+F` does the same from anywhere on the
page, and is listened for on the window.

While a recording runs the button reads **Finish recording** and the
page is otherwise unchanged. A recording is a tab's: a second tab
records its own.

### 9.3 Sending, and the fallback

**Send** posts the value. On 201 the status line says where the report
was written, with the directory's name. On 404 — no flag — the page
downloads `feedback.json` alone, and the status line says the route
was not there, where the file went, and the one command that renders
the report from it (section 7.3). On any other refusal the status line
says the refusal and keeps the recording, so the person can press Send
again.

### 9.4 The reader page

`GET /feedback/` lists the reports, newest first, and opens one as a
table of steps: the time, the kind, the one-line summary and the
outcome, with the failing stages marked. Choosing a step shows its
value as JSON. The page reads the two `GET` routes of section 8.2 and
adds none.

It is the smallest thing that answers "what did the person actually
do", and it is deliberately not a replay: section 4.5 says why the
page's half cannot be re-run.

## 10. The replay, and the recording as a test

`go test ./feedback/...` replays every recording under
`docs/features/*/recordings/`: for each, it builds a store over a
fresh temporary root, applies the write steps in order — a publish
needs its blob and is skipped with a line, a bind and an unbind are
applied in full — and compares the result with the recorded ending.

Three outcomes, and each is useful:

- **Equal.** The recording still describes the registry's behaviour.
- **Different.** Either a bug is fixed or one is new; the test fails
  and names the first field that differs.
- **Skipped.** The recording's publishes need blobs the test does not
  have (section 4.3). The test says how many steps it skipped, and
  compares what it could.

One recording is committed with this feature: the unbind of a key that
a resolve then misses, recorded on the admin page. It is the fixture
the replay runs against, and the example in the documentation.

## 11. Security

The registry has no auth and listens on loopback unless it is told
otherwise. This feature adds a route that writes files, so it adds to
the list in `README.md`, "This is not a sandbox", rather than closing
anything:

- **The route exists only with the flag**, and the flag's help says
  that anyone who reaches the port may write into the directory.
- **With `--insecure-anyone-may-publish`, anyone who reaches the port
  may write feedback too.** The two flags together are a write
  surface on a shared network; the help text says so in those words.
- **Nothing from a request is a path.** The directory name comes from
  `slug`, and the member routes serve two fixed names out of a
  directory the listing already held.
- **The body is capped before it is parsed**, at 8 MB, as the publish
  route caps its upload.
- **The recorder carries no header and no cookie** (section 6.6), so a
  report cannot leak a credential that does not exist yet.

## 12. The iterations this must not preclude

The host repository's own feedback feature was not built once. It
grew over nineteen phases and three sibling features: the first cut
was a recording and a Markdown file; then screenshots, with a key and
a dialog-aware capture; then a narration with a transcription service
behind it; then a replay viewer with a typed recording file; then the
record of a second subsystem's calls, and of an assistant's
conversation. Each of those reshaped the recording's file.

The lesson is not "build all of it". It is **know which way the shape
has to grow, and pay the small price now**. Four iterations are
foreseeable here, and each must land as a new branch of a union or a
new file beside the report, never as a reshape:

| the iteration              | where it lands                                       |
|----------------------------|------------------------------------------------------|
| a screenshot               | a `shot` branch of `What`, and a `.png` part file    |
| a narration                | a `said` branch, and a `.wav` part file              |
| the builder's builds (002) | a `build` branch: the sources, the errors, the sizes |
| the agent harness (003)    | a tool that lists and reads reports; no new shape    |

Two things are paid for now, and they are cheap:

1. **`What` is a union**, so a branch is added without touching a
   field. A reader of an older format meets an unknown branch and says
   so.
2. **A report is a directory, not a file**, so a part file is added
   without changing a route's shape. The part route itself is not
   built, and hole 14.1 holds it.

## 13. Testing

`uireg` is outside any gate and adds no browser suite, so the checks
are Go tests and one hand pass. Five of them matter.

1. **The codec round trip.** A `Feedback` with one step of every
   branch of `What`, every branch of `Sent`, `Got` and `Outcome`,
   encoded and decoded, and equal through the generated equality
   function. It is the test that fails when a branch is added and a
   reader is not.
2. **The renderer.** The same value rendered to Markdown, compared
   with a golden file, with `-update` to write it. Every section of
   section 7.2 appears; a recording with no steps and a recording with
   a failing stage each have a case.
3. **The routes.** `httptest` over a temporary directory: a report is
   written as two files under a slugged name; a second with the same
   title and minute gets `-2`; each refusal of section 8.3 answers its
   status; with no flag every route is a 404.
4. **The replay.** Section 10, over the recording committed with the
   feature.
5. **The recorder, by hand.** The module is plain JavaScript with no
   test runner in this project. The hand pass is written down in the
   plan's last phase: start a recording, bind a key, unbind it,
   resolve a type that misses, press finish, and read the report.
   Automating it needs a browser runner, which is hole 14.7.

## 14. The holes

1. **No part route.** A report is a directory, and nothing but the two
   files is ever written into it. The first iteration that needs a
   `.png` adds `POST /v1/feedback/part`, with a name check, as the
   host repository's own does.
2. **A refusal is a string.** The routes answer plain text, so the
   recording carries text. A typed refusal is a change to the
   protocol, not to this feature, and it would make a report's
   "What happened" table far better.
3. **No TypeScript from the ADL.** `task generate` writes Go. The
   recorder hand-writes JSON of the same shape, and no compiler checks
   that it matches. One test stands in for one:
   `go/server/testdata/recorder-example.json` holds a step of every
   branch, and `TestRecorderExampleDecodes` decodes it with the
   generated decoder, which refuses an unknown key and a missing one
   alike. `notes-adl-state.md`, the analysis of what more ADL would
   have saved, is written after the phases and is not here yet.
4. **The testing ground does not import the recorder yet.** The ground
   is built in this project, under `web/`, and the binary serves it at
   `/adl-ui/`. So the hole is no longer "another repository owns the
   page": it is one change in the ground page, which would give the
   recording the three marks of section 6.3 over a real loader — the
   fetch, the digest and the mount — which the admin page cannot
   write, because it loads no component.
5. **No study, no arms, no change log.** The host repository's feature
   grew those; `uireg` has one user at a time and no release train.
6. **A recording is not re-runnable in the browser.** Section 4.5.
7. **The recorder has no automated test.** It is plain JavaScript and
   this project runs no browser suite, so nothing runs the module
   itself. Section 13 item 5 is the hand pass that stands in for one,
   and hole 14.3's decode test guards the shape it writes and not the
   code that writes it.
