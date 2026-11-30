# uireg, cradle to grave

This page is the discussion: what `uireg` is today, what "cradle to
grave" would mean, and which parts a builder inside the app would add.
It **decides nothing** — each decision it raises belongs to a feature
under [features/](features/), and the research behind the new parts is
under [kb/](kb/). Written 2026-11-26.

## 1. What uireg is today

One Go binary that is a **component registry** and everything around
it: `serve` runs the registry and its pages, `new` writes a
component's starting directory, `publish` ships a version, `bind`
points a scope key at it, and the page resolves, fetches, hash-checks
and runs the component from a blob URL. A version is immutable; a
binding is not; the scope keys fall back from `user:` through `role:`
and `flag:` to the bare type. The host repository's feature
`071-spike-uireg` built it and measured it; `uireg/README.md`
is the findings page.

The lifecycle it covers, and where each step runs:

| step    | what happens                                | where it runs        |
|---------|---------------------------------------------|----------------------|
| cradle  | `uireg new` writes sixteen files            | a developer machine  |
| author  | edit `src/index.tsx`, run the tests         | a developer machine  |
| build   | `pnpm build`: one ES module, externals bare | a developer machine  |
| publish | `uireg publish`: pack, post, bare bind      | the CLI, to `serve`  |
| target  | `uireg bind`: a key, a range                | the CLI or the admin |
| resolve | one `Ask`, the first key that has a binding | the registry         |
| run     | fetch, SHA-256, blob, `import()`            | the page             |
| upgrade | publish `1.1.0`, or bind a flag to `2.0.0`  | the CLI              |
| grave   | `unbind`; the version stays, unreachable    | the CLI or the admin |

**Feedback is part of the lifecycle now.** A step above can go wrong
at any point, and feature 004 is what a person sends when one does:
a button on the page records the calls, the loader's stages and the
registry's state at both ends, and the registry writes one report
from it.

**The registry is a library now, and `serve` is one assembly of it.**
Feature 005 cut the seam: `registry` holds the store interfaces,
the resolution rule and a resolver over an ordered list of stores, and
a host application composes the stores it wants — built-in at build
time, dynamic at run time, the database on disk, another `uireg`
instance upstream. `serve` assembles the database store and listens,
as it always did; `--upstream <url>` composes a second, read-only
store behind it. The browser-side store is the wasm module of feature
009, which compiles the same library to the page.

**The registry is a service of its own now, beside `serve`.** Feature
007 built the first assembly after it: `uireg-registry`, a second
small binary — the database store, the adapter, the landing and admin
pages, and no tutorial. It serves HTTPS by default, from a pair it
generates under its root, and the CLI trusts that pair by `--ca`.
`serve` stays the dev loop's one process; `uireg-registry` is the
deployed one, and `deploy/` runs both — since feature 013 behind one
tailnet node, publishing no port on the host, so the stack answers on
the tailnet origin and nowhere else.

**The playground is a service of its own now, beside the two.**
Feature 008 built the second assembly: `uireg-playground`, a third
small binary that serves one page and nothing else — no `/v1/` and
no registry store. Feature 014 lifted its read-only source
restriction with a pure TypeScript in-tab ADL compiler
(`@uireg/adl-ui/compiler`), removing the wait on an `adlc.wasm`
release. Feature 015 upgraded the source pane to a CodeMirror 6
editor with Helix-style ADL syntax highlighting, inline compile
diagnostics, in-memory custom modules beside the three samples, and
an always-visible declaration picker. Feature 015 also added
state-change and screenshot feedback recording (no voice reporting),
backed by `uireg-playground`'s optional `/api/feedback` routes under
`--feedback-dir` (default `.bugreports`; empty disables the routes).
The page compiles ADL into `sys.adlast` on a short debounce, shows
the form pane's three states, keeps the value pane live and bound to
the active form, and loads bound components over compiled types and
`@CustomRenderer` keys the way every page does: resolve, fetch,
digest, blob, import, the hash check kept. The registry it asks is
named by `--registry`, or by `?registry=` in the page's own URL, and
the bar names each loaded component with the store that answered.

**The registry runs in the page now, with no server behind it.**
Feature 009 built the third assembly: `uireg.wasm`, the same library
compiled to WebAssembly, loaded by a page beside two files of glue —
`task wasm` builds the three into `registry/cmd/uireg-wasm/dist/`. The page
feeds it stores as data: archives it bundles at build time, archives
the host app hands over as its model changes, and side-loads the glue
keeps in the page's local storage. It resolves with no server route at
all; an upstream registry, when the host names one, is the module's
one network call, read-only and hash-verified like every other byte
it serves. The module is 3.4 MB gzipped, starts in about 150 ms, and
answers a resolve in under half the service's time; `proof-wasm/` is
its proof page, with no registry behind it.

**The builder exists now, as a service of its own, and section 2's
gap is closed for it.** Feature 010 built the fourth assembly:
`uireg-ide`, the web IDE and the MCP server, and features 001 to 003
— the editor and the build, the builder page, the agent surface —
landed as its phases. One binary serves the builder page from
`web/ide`'s build: a person forks a bundled component, or scaffolds a
blank, edits it in the page, sees the preview follow through the
standard loader on the IDE's own origin, and publishes through the
service's registry client. A draft is a plain directory under the
service's root, in the pack's own layout, so an agent reads it where
the person's page does; the same operations are the agent surface of
003, and `/mcp` carries them as eleven MCP tools over streamable
HTTP. Release is an operation apart, denied unless the service runs
with `--allow-release`. The service builds and runs what a caller
sends, so it is loopback-only by default, and it is still not a
sandbox.

## 2. The gap

Every step from cradle to build needs **a developer machine**: node,
pnpm, a checkout, a terminal. The registry, the admin page, the
testing ground and the tutorial all travel in the one binary — but the
*authoring* does not. A person who wants a date picker that is almost
the bundled one cannot fork it where they found it; they must leave
the browser, scaffold a directory, and come back minutes later with a
tarball.

"Cradle to grave" names the ambition that closes the gap: **the whole
table above, reachable from the binary's own pages.** A person — or an
agent — opens the builder, writes or edits a component, sees it
rendering against real types as they type, runs its tests, and
publishes and binds it, without leaving the origin `uireg` serves.

## 3. What a builder adds, part by part

Four parts, and they stack: each is useful without the ones after it.

1. **An editor in the page.** A code editor component (CodeMirror or
   Monaco class) over the files of one component: the source, the
   `.adl`, the manifest. [kb/in-app-code-harness.md](kb/in-app-code-harness.md)
   surveys the field.
2. **A build where the editor is.** The hard part, because the
   scaffold's output is compiled Solid JSX. Three shapes: a compiler
   in the browser (Babel plus the Solid preset, wasm toolchains), a
   small **build service** beside the registry (the binary shells to
   esbuild, or embeds it — esbuild is Go), or a **no-compile authoring
   form** (`@solidjs/html` templates, which parse at run time). Each
   moves the trust boundary differently; the kb costs them.
3. **A live preview.** The testing ground already loads a built module
   and draws it against a chosen type; the builder's preview is the
   same loader pointed at the editor's latest build, plus the
   edit-to-paint loop (rebuild on change, swap the module, keep the
   state). Running unreviewed code stays inside the existing warning:
   the spike is not a sandbox, and a preview of hostile code is
   hostile code running.
4. **An agent harness.** The step the world's tools are converging on:
   the builder exposes what an agent needs to *develop* a component —
   read and write the files, trigger a build, read the errors, see the
   preview (or a serialized render), run the tests, publish when told.
   That is a tool surface, not a UI: the same operations the buttons
   call, reachable as an API, so a person types intent and an agent
   iterates the component. The kb surveys how bolt.diy, Sandpack-based
   tools and artifact/canvas implementations wire this loop.

## 4. What it would cost

- **A compile step somewhere.** Today the registry stores bytes and
  never compiles; nothing in the binary knows TypeScript or JSX
  exists. Any builder breaks that symmetry — in the browser (bytes
  shipped to every builder user), in the binary (esbuild embedded in
  Go keeps the one-binary story but takes on a toolchain), or as a
  no-compile form (cheapest, but a second authoring dialect beside the
  scaffold's JSX).
- **A place for drafts.** A version is published once and never
  changed, which is right for releases and wrong for the hundred saves
  of an editing session. A builder needs a draft store beside the
  immutable one — or a convention, as `0.0.0-draft` versions it never
  binds.
- **The security section grows.** The testing ground being same-origin
  with the registry is already hole 13.9 of the host PRD; a builder
  that runs what a person just typed, with publish rights one fetch
  away, widens it. The agent harness adds prompt-injection to the
  list: a component's own text becomes agent input.
- **Tests in the loop.** The scaffold's directory carries Vitest
  cases; a browser builder needs either a test runner in the page or
  the build service running them. Without it, the builder publishes
  less-checked components than the CLI does.

## 5. The features

| feature                                                               | the question it answers                             |
|-----------------------------------------------------------------------|-----------------------------------------------------|
| [000-meta](features/000-meta/prd.md)                                  | the workflow: docs tree, numbering, checks          |
| [001-embed-coding-harness](features/001-embed-coding-harness/prd.md)  | which editor and which build, embedded how          |
| [002-component-builder](features/002-component-builder/prd.md)        | the builder page: files, preview, publish, drafts   |
| [003-agent-harness](features/003-agent-harness/prd.md)                | the tool surface an agent develops a component on   |
| [004-feedback-recording](features/004-feedback-recording/prd.md)      | what a person sends when a step above goes wrong    |
| [005-embeddable-library](features/005-embeddable-library/prd.md)      | the registry as a library: the stores, the resolver |
| [007-registry-service](features/007-registry-service/prd.md)          | the registry service: one assembly of 005, HTTPS    |
| [008-playground](features/008-playground/prd.md)                      | the adl-ui editor and playground, its own service   |
| [009-wasm-registry](features/009-wasm-registry/prd.md)                | the registry as a wasm module a host page embeds    |
| [010-ide-mcp](features/010-ide-mcp/prd.md)                            | the web IDE over 001 to 003, and the MCP server     |
| [013-tailscale-service](features/013-tailscale-service/prd.md)        | the compose stack behind one tailnet node           |
| [014-in-tab-compiler](features/014-playground-in-tab-compiler/prd.md) | in-tab TS ADL compiler for playground, value fix    |
| [015-improved-source](features/015-new-and-improved_source/prd.md)    | CodeMirror ADL editor, custom modules, feedback     |

The order is the dependency order: 002 stands on 001's choices, and
003 on 002's surface. **001, 002 and 003 are built**, as the phases
of feature 010, and each PRD records what its phase settled.
**004 is built**, and it stands on none of the
other three: 003 reads the reports it writes, and 002's builds are a
branch it leaves room for. **005 is built too**, and the assemblies
over it — the registry service, the playground, the wasm module and
the rest, features 007 to 012 — are indexed in
[features/README.md](features/README.md). **007, the registry
service, 008, the playground, 009, the wasm module, and 010, the IDE
and the MCP server, are the first four of them built.** Feature 014
is built too: its in-tab TypeScript compiler lifted 008's read-only
source restriction. Feature 015 is built too: it upgraded the
playground with a CodeMirror 6 ADL editor, custom modules, and
state-change plus screenshot feedback recording.
