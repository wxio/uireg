# A coding environment inside the app, with an agent harness

**The parts exist as open npm packages, but no product ships the whole
of what `uireg` wants.** The editor layer is solved (CodeMirror 6 or
Monaco). The compile has one hard constraint: **Solid's JSX transform
is a Babel plugin with no esbuild or SWC port**, so a Solid compile in
the browser means `@babel/standalone` in a worker, as the official
Solid playground does. The execution sandboxes that run Node in a tab
are commercially gated (WebContainers, Nodebox); the open client-side
options are bundler primitives, interpreter sandboxes and
iframe-plus-import-map. Agent execution has consolidated server-side:
nearly every 2026 harness runs the agent beside a sandbox and streams
file events to a browser UI, and the common connector is MCP.

The world calls the subject **in-browser IDEs**, **code playgrounds**,
**artifact / canvas panels**, **AI app builders** or **agentic coding
harnesses**. This page uses "harness" for the editor-build-preview
loop and "agent harness" for the tool surface an agent drives it by.

Written 2026-11-26, from a four-pass web survey of that date. Versions
read are inline per entry. It decides nothing; the decisions are
features [001](../features/001-embed-coding-harness/prd.md) to
[003](../features/003-agent-harness/prd.md).

## 1. The editor layer: two real choices

| editor       | license | size       | the agent hooks                                    |
|--------------|---------|------------|----------------------------------------------------|
| CodeMirror 6 | MIT     | small      | `@codemirror/merge` diffs, decorations, lsp-client |
| Monaco 0.55  | MIT     | several MB | inline completions API, `DiffEditor`, view zones   |
| Ace          | BSD-3   | small      | none comparable; legacy only                       |

- **CodeMirror 6** is modular npm packages, framework-agnostic, with a
  Solid wrapper (`solid-codemirror`). A first-party LSP client landed
  in 2026 (`@codemirror/lsp-client` 6.3.1), transport-agnostic, so a
  language server in a worker is wired, not invented.
  `@codemirror/merge` gives accept/reject chunk review, which is the
  common AI-change-review widget. One 2026 note: the repositories
  moved off GitHub to the author's forge; the GitHub mirrors read
  "archived", and the project is active (releases Oct 2026).
  [codemirror.net](https://codemirror.net/),
  [lsp-client](https://www.npmjs.com/package/@codemirror/lsp-client).
- **Monaco** is VS Code's editor: a richer TypeScript service out of
  the box, first-class `registerInlineCompletionsProvider` for
  ghost-text, at several times the bytes and a worker-loading story.
  The LSP stack (`monaco-languageclient` over
  `@codingame/monaco-vscode-api`) is powerful and version-sensitive.
  Touch support is weaker than CodeMirror's.
  [monaco-editor](https://github.com/microsoft/monaco-editor).
- **No new editor displaced these in 2025–2026.** The movement is in
  the layers above: agent frameworks, sandboxes, artifact panels.

## 2. The compile: Solid's one hard fact

**`babel-preset-solid` has no SWC, esbuild or Go port.** Solid JSX
compiles to calls on the web runtime, and only Babel implements the
transform. The consequences, each verified against a running system:

- **The official Solid playground** compiles with `@babel/standalone`
  plus `babel-preset-solid` **in a web worker**, and does
  replace-and-rerun, not stateful HMR.
  [solid-playground](https://github.com/solidjs/solid-playground).
- **esbuild (the Go library) bundles but cannot do the Solid
  transform.** A Go binary that embeds esbuild still needs the Babel
  transform to run somewhere — in the browser before upload, or in an
  embedded JS runtime, which for Babel's size is unrealistic.
- **`@swc/wasm-web` is ~20× Babel** for the transforms it has; Solid's
  is not one of them, so the speed is unreachable here.
- **solid-refresh is bundler-agnostic**: a Babel plugin plus a runtime
  that needs only an `import.meta.hot`-shaped API and module
  re-execution, so stateful hot reload **can** be driven in-browser.
  Solid 2 folds the transform into `@solidjs/compiler`.
  [solid-refresh](https://github.com/solidjs/solid-refresh).

Bundler primitives in the browser, all MIT: `esbuild-wasm` (~10 MB,
`transform()` works out of the box, slow on big graphs),
`@rolldown/browser` (fastest — 2.5k modules in ~0.6 s against
esbuild-wasm's 22 s — but needs cross-origin isolation for threads),
`@rollup/browser`. A one-component bundle is a small graph, so
esbuild-wasm's slowness mostly does not bite.

**Serving the built module: a service worker beats a blob URL.** A
blob module cannot resolve a relative specifier (the spike's own
finding); a service worker that serves virtual module URLs gives
hierarchical URLs, so relative imports and import maps both work.
Sandpack's static relay and the browser-vite experiment both land on
this design. For `uireg` it is optional — the published unit is one
file anyway — but it is the known escape if a draft ever needs a
multi-file module graph.
[browser-vite](https://github.com/divriots/browser-vite).

## 3. Execution sandboxes: what is open and what is gated

| sandbox             | license                 | runs                       | note                               |
|---------------------|-------------------------|----------------------------|------------------------------------|
| WebContainers       | proprietary runtime     | Node in the tab            | paid production license; COOP/COEP |
| Nodebox             | Sustainable Use License | Node-ish in the tab        | commercial use needs contact       |
| Sandpack bundler    | Apache-2.0              | bundler in a hosted iframe | self-hostable `bundlerURL`         |
| esbuild-wasm et al. | MIT                     | a bundler, nothing more    | the open primitive                 |
| quickjs-emscripten  | MIT                     | untrusted JS, interpreted  | Figma's plugin isolation model     |
| iframe + import map | the platform's          | modules, page-authority    | the spike's own model              |

- **The two "real Node in the browser" options are both commercially
  gated**, which removes the easy answer "run pnpm and Vite in the
  tab". [webcontainers.io](https://webcontainers.io/enterprise),
  [nodebox](https://github.com/codesandbox/nodebox-runtime).
- **QuickJS-in-WASM is the one true client-side isolation primitive**:
  interrupt handlers, memory caps, a host-chosen API surface. Figma
  runs plugin logic this way, with the UI in a separate iframe over
  postMessage, after abandoning a Realms shim over sandbox escapes.
  It cannot run DOM-rendering Solid components, so for `uireg` it is
  a tool for running untrusted *logic*, not untrusted *editors*.
  [quickjs-emscripten](https://github.com/justjake/quickjs-emscripten),
  [Figma on plugin security](https://www.figma.com/blog/an-update-on-plugin-security/).
- **ShadowRealm is dead for planning**: TC39 stage 2.7, no browser
  ships it, Node removed its flag in 2026, and it was never a
  security boundary.
- Import maps: single maps are Baseline; **multiple** maps shipped in
  Chromium 133+ and Safari 18.4+, Firefox still behind a pref.
  `es-module-shims` (MIT, ~13 kB) polyfills them and its shim mode
  adds `resolve`/`fetch` hooks — the lever for compiling inside the
  module fetch.

## 4. Agent harnesses: the shapes of the loop

- **Execution consolidated server-side.** v0, Lovable, OpenHands,
  Claude Code on the web, Cloudflare's sandbox SDK, E2B, Modal and
  Vercel Sandbox all run the agent and its code in microVMs,
  containers or isolates, and stream file events and previews to a
  browser UI. Only bolt (WebContainers) and Sandpack-based artifact
  panels execute in the tab.
- **The bolt loop is the in-tab reference.** The model streams
  structured artifact/action tags — file writes, shell commands — and
  the client applies them to the sandbox FS mid-stream, so the editor
  and preview update as the model types. bolt.diy is MIT, but
  production use still hits the WebContainers license.
  [bolt.diy](https://github.com/stackblitz-labs/bolt.diy).
- **The Claude Agent SDK cannot run in a browser**: it spawns a
  bundled binary and uses `node:fs`. The standard pattern is a server
  route that relays its event stream over SSE or WebSocket. For a Go
  binary like `uireg`, the equivalent fact: the agent loop lives
  outside, and the binary's job is the **surface** the loop drives.
  [agent-sdk](https://platform.claude.com/docs/en/agent-sdk/typescript).
- **MCP is the common connector.** Theia AI (EPL-2.0, GA Apr 2026) is
  the one open platform shipping an IDE and an agent framework
  together, with MCP support and Claude Code integration; v0 exposes
  an MCP server; ToolJet ships one for Claude Code and Cursor. A tool
  surface spoken as MCP meets today's harnesses where they are.
  [Theia AI](https://eclipsesource.com/blogs/2025/03/13/introducing-theia-ai/).
- **The open UI stack** for a chat-beside-editor page:
  `@assistant-ui/react` (MIT) for the chat primitives and tool-call
  rendering, Vercel's AI SDK v7 (Apache-2.0) for the streamed parts.
  LangChain's open-canvas is archived; LibreChat (MIT) renders
  artifacts in a self-hostable Sandpack iframe.

## 5. How products do "build a component inside the app"

| product    | authoring       | isolation                | execution     |
|------------|-----------------|--------------------------|---------------|
| Retool     | out-of-app, CLI | iframe per component     | client-side   |
| Grafana    | out-of-app, CLI | none; sandbox deprecated | client-side   |
| Observable | in-app          | iframe, hosted           | client-side   |
| val.town   | in-app editor   | isolated server process  | server (Deno) |
| Figma      | out-of-app      | QuickJS-WASM + UI iframe | client-side   |
| ToolJet    | in-app, React   | iframe (unconfirmed)     | client-side   |
| Budibase   | out-of-app, CLI | in-page (unconfirmed)    | client-side   |

Three readings of the table:

- **In-app authoring is rare.** Retool, Grafana, Figma and Budibase
  all author out-of-app and push through a CLI — which is `uireg`'s
  shape today. The in-app authors are val.town (server-side
  execution per save) and ToolJet.
- **"Hot reload" is mostly re-push and remount**, not stateful HMR.
  Retool's `dev` mode remounts on save. True stateful HMR in a
  browser exists in Sandpack's bundler iframe, the service-worker
  designs, and — for Solid — a solid-refresh harness nobody has
  productised.
- **Grafana walked its sandbox back.** The Plugin Frontend Sandbox is
  deprecated Oct 2026, removal in 13.4: frontend plugin code runs
  unsandboxed again, with catalog signing and review as the control.
  A data point for "isolation of in-page components is hard enough
  that a major vendor gave it up", not a licence to skip it.
  [Grafana deprecation](https://grafana.com/whats-next/2026-10-27-the-plugin-frontend-sandbox-is-now-deprecated-and-will-be-removed-in-grafana-v134/).

## 6. What each path would cost uireg

- **CodeMirror 6 in the registry's pages**: npm packages, MIT, no
  framework coupling, serves from the binary like the admin page's
  files. The cheap, defensible default. Monaco buys a TypeScript
  service at a multi-MB, worker-hosting cost.
- **The compile**: the Solid transform forces Babel. The realistic
  shapes are (a) `@babel/standalone` + `babel-preset-solid` in a
  worker on the page — proven by the Solid playground, zero server
  change, every builder user downloads Babel; or (b) a build route in
  the binary that runs the same Babel in a JS runtime it embeds —
  which for Babel's size and speed is the shape to prove before
  trusting. esbuild-in-Go alone does **not** cover it. Feature 001's
  "where the compile runs" decision owns this.
- **The preview**: the spike's loader already is the iframe-free
  version; replace-and-rerun (the playground's model) is the cheap
  loop, solid-refresh in-browser the researched-but-unproductised
  stateful one.
- **The agent surface**: run no agent in the binary. Expose the
  operations over HTTP and wrap them as MCP; every 2026 harness —
  Claude Code included — connects to that. The loop's reference
  behaviours (structured file actions, build-error feedback,
  serialized render) come from bolt's action protocol and the
  artifact panels.
- **The uncertainty flags carried from the survey**: Firefox's
  multiple-import-map status; WebContainers' exact terms (sales-led);
  ToolJet/Budibase isolation mechanisms; sandbox-provider pricing from
  secondary sources. None of them sits on `uireg`'s critical path if
  the compile stays Babel-in-browser or Babel-behind-a-route.
