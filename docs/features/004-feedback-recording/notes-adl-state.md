# What more ADL would have bought the recording

Written 2026-11-27, after [plan.md](plan.md) phases 1 to 8 landed.
**This page decides nothing.** It is the analysis the feature asked
for: which parts of `uireg`'s internal state are defined in ADL today,
which are not, what each gap cost while the feedback recording was
built, and what it would cost to close them.

**The finding in one line.** Every part of the recording that was
cheap to build sat on an ADL type, and every part that was expensive
sat on a shape nobody had declared. The cost was not in the typing;
it was in **inventing a type for somebody else's state, and then
having two of them**.

## 1. What is in ADL today

| the type                          | where it lives     | who reads it        |
|-----------------------------------|--------------------|---------------------|
| `Ask`, `Answer`, `Hit`            | `adl/uireg.adl`    | the resolve route   |
| `Manifest`, `FileRef`             | `adl/uireg.adl`    | publish, the member |
| `Binding`, `Selector`, `TypeName` | `adl/uireg.adl`    | bind, unbind        |
| `Feedback` and everything in it   | `adl/feedback.adl` | the feedback routes |

Generated to Go alone, by `task generate`. Nothing is generated to
TypeScript, so every page writes the JSON by hand.

## 2. What is not, and what each gap cost

### 2.1 The index's body: the gap that cost the most

`GET /v1/index.json` answers `{"components": [{"name": …, "versions":
["1.0.0"]}]}`. There is no ADL type behind it; the shape is the Go
struct `indexBody` in `go/server/server.go`.

The recording has to hold the registry's state, so phase 1 had to
**invent** a type for a body that already existed: `IndexEntry` in
`adl/feedback.adl`, and `Component`, and `Version`. There are now two
declarations of "a component and its versions" in this project, and
nothing keeps them in step. The recorder reads the route and writes
the invented shape; a field added to the route is a field the
recording silently misses.

**A route that answers an untyped body makes every later reader
invent a type for it.** The reader here was the recorder. The next
one is the builder page (002), and it will invent a third.

**The fix**: declare `Index` in `adl/uireg.adl` and have the route
encode it. `feedback.adl` then imports it, as it imports `Binding`,
and the duplicate goes.

### 2.2 The refusal: a string where a value belongs

Every route refuses with one line of plain text. So `Got.refused` is a
`String`, and three things follow:

- The report's **What happened** table holds a sentence, not a code,
  so it cannot be grouped, counted or filtered.
- The replay (phase 7) compares two refusals by **comparing their
  text**. A reworded message is a false difference; a changed reason
  behind the same words is a missed one.
- The page cannot tell a refusal it can act on from one it cannot,
  so the admin page shows whatever the server wrote.

**The fix**: a `Refusal` struct — a code, the member or key it is
about, and the line for a person — answered by every route under
`/v1/`. It is a change to the protocol, not to this feature, which is
why it is hole 14.2 of the PRD and not a phase of the plan.

### 2.3 The page's own state: a bag of strings

A `Gesture` is `{name: String, fields: Vector<Field>}`, and a `Field`
is two strings. That is the shape of something nobody has declared.
The admin page knows exactly what each of its four acts carries — a
`Binding`, a key, an `Ask`, a file — and it flattens all of it to
strings on the way into the recording.

What that costs:

- **The report prints what the page happened to put in the bag.** It
  cannot render a gesture the way it renders a call, because there is
  nothing to render.
- **A replay cannot re-drive the page.** The server's half replays
  (phase 7) because its writes are typed values. The page's half
  cannot, and section 4.5 of the PRD had to say so. Some of that is
  real — the browser is not deterministic — but **part of it is only
  that the gestures are untyped.**
- **A new control on the page needs no change anywhere**, which
  sounds like a saving and is how a recording goes stale.

**The fix, and it is the biggest one available**: define the admin
page's acts as a union.

```adl
union AdminAct {
    Binding bind;
    String unbind;      /// the key
    Ask resolve;
    Blob publish;       /// the file's size and digest
    Void reload;
};
```

Three of those five branches are types that exist already. The
recording would then hold what the person did as the same kind of
value as what crossed the wire, and a reader could show both the same
way. A page that gains a control gains a branch, and a recorder that
has not been taught the branch says so instead of guessing.

### 2.4 The host contract: the seam the feature most wanted

PRD section 4.4 claims the diagnostic value of this feature: the
loader's six stages, and the one that failed. Five of the six are
recordable. The sixth, **render**, is an error string, because what a
component is passed and what it gives back is not defined anywhere.
`Manifest.api` is a major version as a `String`, which says a contract
exists and says nothing about its shape.

So the recording can say "it threw" and cannot say "it was given
this". For a report whose second reader is **the component's author**
(PRD section 3), that is the missing half.

**The fix** is larger than the others and is a decision for the host
contract, not for this page: a `HostValue` the loader passes and a
`HostEvent` it gets back, both declared, both recordable. It would
also give the testing ground something to generate a form from, which
is what the ground is already doing by other means.

### 2.5 The server's own shape: the page guesses it

The page finds out whether feedback is on by posting and reading a
404. It finds out whether the testing ground is there because the
landing page was rendered with a link. `Config` is a Go struct, and
nothing about the running service is a value the page can read.

A small `ServerInfo` — the pages that exist, the routes that are on,
the caps, the host package, the public base — answered at
`GET /v1/info` would:

- let the recorder put the server's own answer in `Where`, instead of
  the three fields it fills from `location` by hand;
- let the page show the feedback button only where it can be sent,
  rather than discovering it at the end;
- give a report the server's configuration, which today a reader must
  infer from which routes answered.

### 2.6 No TypeScript: one guard, held by hand

`task generate` writes Go. `recorder.js` writes the JSON of
`feedback.adl` **by hand**, from a reading of the generated Go. One
test guards it: `go/server/testdata/recorder-example.json`, decoded
by `feedback.Decode` in `TestRecorderExampleDecodes`.

That guard is real and it is thin. It checks an example somebody
wrote, not the code that writes examples. Phase 6 found the hole it
leaves: a `Void` union branch has **two written forms** — the Go
encoder writes `"bug"`, the recorder writes `{"bug": null}` — and
nothing caught it until a page drew `—` where a kind should have been.
A generated TypeScript codec would have made that impossible rather
than findable.

**The fix**: add an `adl-ts` step to `task generate`, and have the
recorder import the generated codec. It is the one fix on this page
that needs no decision about the protocol — only a build step and a
pinned generator.

## 3. Where ADL does not help

Being fair about the limit matters, or the next reader will try to
declare the wrong thing.

- **ADL types values, not stores.** An ADL type for the page's state
  is a **snapshot** type. It does not give the page a reactive store,
  it does not say when a field changes, and it cannot make the browser
  deterministic. The recording wants snapshots and acts, which is
  exactly what ADL is good at; a live UI framework is not what is
  being asked for here.
- **Foreign code stays foreign.** A declared host contract records the
  seam better. It does not open the component (PRD section 4.4), and
  no amount of ADL will.
- **A type does not make a route honest.** `Index` in ADL is worth
  having because the route would encode it. A type that the route does
  not use is a third shape, not a saving.
- **Every declaration costs a regeneration and a review.** The
  protocol is small and that is a feature of this project. Four of the
  six gaps above are worth closing; two of them (2.4, and parts of
  2.3) are a feature of their own.

## 4. What to do first, in order

| #   | the change                                       | cost   | what it buys                                       |
|-----|--------------------------------------------------|--------|----------------------------------------------------|
| 1   | `adl-ts` in `task generate`, used by the page    | small  | one shape, checked; the phase 6 bug cannot happen  |
| 2   | `Index` in `adl/uireg.adl`, encoded by the route | small  | the duplicate in `feedback.adl` goes               |
| 3   | `Refusal` answered by every `/v1/` route         | medium | a replay compares codes; a report groups them      |
| 4   | `ServerInfo` at `GET /v1/info`                   | small  | the page stops guessing; `Where` gets the truth    |
| 5   | `AdminAct`, the page's acts as a union           | medium | a typed gesture; a step toward replaying the page  |
| 6   | a declared host contract for the loader's seam   | large  | the render stage says what the component was given |

Numbers 1 and 2 are a morning each and remove a class of bug this
feature already met. Number 6 is a feature, and `002-component-builder`
and `003-agent-harness` both want it before this page does.

## 5. The rule to take away

**Declare the state at the seam you will later want to record.**

A recording is a reader of every seam in the system at once: the wire,
the store, the page's acts, the loader's chain. Each seam that was
already a declared value cost the recorder one import. Each seam that
was a Go struct, a JSON literal or a line of text cost it a new type,
a hand-written encoder, and a guard somebody has to remember.

The recording did not make that true. It is the first reader that made
it visible.
