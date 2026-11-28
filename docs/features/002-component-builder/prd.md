# 002-component-builder: the builder page

This feature specifies **the builder**: a page `uireg` serves where a
person creates, edits, previews and publishes a component without
leaving the browser. It stands on
[001-embed-coding-harness](../001-embed-coding-harness/prd.md), which
supplies the editor and the build; this feature supplies the page
around them — the file panes, the live preview, the draft store, and
the publish-and-bind flow. The agent surface over the same operations
is [003-agent-harness](../003-agent-harness/prd.md).

[`../../overview.md`](../../overview.md) sections 2 to 4 are the
argument.

**Status.** Written 2026-11-26, as a stub. Sections 1 to 3 — the
panes, the doors, the preview — were built in the 010 run (its phase
3), 2026-11-28, on the IDE service's own page rather than a
`/builder/` route of the registry binary; the annotated ticks below
say what moved. The draft store (section 4) and the publish flow
(section 5) were built in the 010 run too (its phase 4), 2026-11-28:
the drafts live under the IDE service's `--root`, and publishing goes
out through that service's registry client, over the unchanged `/v1/`
routes. Question 2 below is answered: the round trip is byte-stable.
The preview and draft concerns each still carry an open end.

## Decisions at a glance

### where the builder lives

- [x] **a page of the binary, at `/builder/`**, beside `/registry/`,
      `/adl-ui/` and `/tutorial/` (section 1)
- [ ] a tab of the testing ground at `/adl-ui/`
- [ ] a page of the host repository's web workspace

### how a component is born in the builder

- [x] **three doors: blank (the scaffold's sample), fork a published
      version (`fetch` into the editor), and paste a directory**
      (section 2) — built in the 010 run, with one cut: a published
      package carries built members and no `src/`, so the fork door
      forks the bundled example sources the page ships, not a fetch
- [ ] blank only
- [ ] fork only

### the preview

- [x] **the testing ground's loader pointed at the latest successful
      build**, drawing against a type the person picks — the same
      path published components take (section 3). Built in the 010
      run: the pane reloads per build, and a failed build keeps the
      last good form, marked stale. **Open**: swap the
      module in place and keep the value state, or reload the pane;
      the first needs a dispose contract the host does not have yet.
- [ ] an iframe preview with its own document — closer to isolation,
      but a second loader to maintain

### drafts

- [x] **a draft store beside the immutable store: named, mutable,
      never resolvable** — a draft is not a version and no binding can
      reach it (section 4). **Open**: per-browser (localStorage) or
      on the registry; the second survives machines and feeds 003.
      Evidence in: see 010 phase 4, which built the store under the
      IDE service's own root — a third place, with the second's
      virtues and none of the registry's surface. The tick moves with
      the user.
- [ ] `0.0.0-draft` versions in the real store, unbound by convention
- [ ] no drafts: the editor's state is the browser tab's

### publish from the builder

- [x] **the existing routes, unchanged: the builder packs the virtual
      file set and calls `POST /v1/publish`, then `PUT /v1/bind`**,
      so the CLI and the builder are the same protocol (section 5)
- [ ] a builder-only publish route that skips the tarball

## 1. The page

Four panes, controls that stay put: the file list and editor (001's),
the preview, the manifest/metadata form (`uireg.json` as a form, not
raw JSON), and the build output (errors, sizes, hashes). The landing
page gains a fourth link. `--no-pages` removes it with the rest.

## 2. The three doors

Blank starts from the scaffold's templates, rendered server-side by
the same code `uireg new` uses — one source of truth for the sample.
Fork reads a published version's members back into the virtual file
set (the inverse of publish, which `uireg fetch` already proves).
Paste accepts a directory dropped onto the page.

## 3. The preview

The loop: edit → debounced `POST /v1/build` → on success, load the
module through the standard loader (hash check included, pointless as
it is same-trip — it keeps one loader) → draw against the picked type
with the same host object the testing ground builds. The preview runs
unreviewed code with the page's authority; this is the host PRD's 13.2
and 13.9 by construction, and the builder page says so on its face.

## 4. Drafts

A draft is a named virtual file set plus its last build result. It is
mutable, listable, deletable — everything a version is not — and the
resolve path never sees it. Publishing a draft is the one door from
the draft store to the immutable store.

## 5. What this feature must answer

1. Is the edit-to-preview loop fast enough to feel live (against
   001's measured build time)?
2. Does fork-edit-publish round-trip byte-stably for the two bundled
   components?

   **Answered 2026-11-28: yes** (proven in the 010 run, its phase 4).
   `TestDraftPublishRoundTrip` in `go/idecmd/publish_test.go` runs
   the flow on both bundled components: fork (the bundled example's
   sources, with a real edit the bundle keeps), build through the
   draft's build route, publish to a real registry over `httptest`,
   fetch the published members back. `component.js` and
   `component.css` come back byte-equal to the build's answer, and
   the manifest's hashes are the build's hashes — the pack puts the
   built bytes into the tarball unchanged, and the registry serves
   them unchanged.

3. What does the manifest form refuse, and is it the same list the
   publish route refuses?
4. Where do drafts live, and what happens to them when the registry
   restarts?

## 6. Not in this feature

The agent surface (003). Tests in the builder beyond what 001
decided. Auth — publish from the builder has exactly the authority the
routes have today, and the host PRD's section 13 grows an item naming
the builder rather than a closure.
