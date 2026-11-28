Feature 010, the IDE and the MCP server, is built: all seven phases
landed on branch `010-ide-mcp` (cut from 009's tip), one commit per
phase, every gate green (`task test`, `task web:typecheck`,
`task web:test`). 001, 002 and 003 are built as its phases, and
their PRDs carry the settled opens.

## What landed, phase by phase

1. **The skeleton** (b95abfc) — `go/cmd/uireg-ide` + `go/idecmd`:
   loopback-refused, the registry crossed server-side through
   `go/client`, the embedded `web/ide` shell (fourth web package)
   with the type picker over the proxied bindings.
2. **The harness, 001** (f994af6) — CodeMirror 6 over a virtual file
   set; `POST /v1/build` runs esbuild in Go. 001's Solid-transform
   open settled on rung one of its own order: babel-preset-solid on
   the page, esbuild bundles. One error shape — file, line, column,
   message. 001's questions answered: output byte-stable; warm loop
   ~42 ms (transform 34.7 + build 6.8, medians).
3. **The builder page, 002** (d42ce8a) — the four panes and the three
   doors (blank via `GET /v1/scaffold.json`, fork of the bundled
   examples, paste by drop); the preview over the standard loader on
   the IDE's origin; the manifest as a form; a failed build keeps the
   last good preview, marked stale.
4. **The drafts and the publish flow** (8f31704) — the draft store
   under `--root`, one directory per draft in the pack layout,
   last-write-wins with a change counter; publish and bind as one
   explicit operation through the service's client. 002's question 2
   answered: fork-edit-publish round-trips byte-stably, proven on
   both bundled components against a real registry.
5. **The agent surface, 003** (0f090c6) — errors, render, checks,
   context and the served rules over the drafts; release apart, 403
   unless `--allow-release`. 001's tests-in-the-loop settled: no test
   runner in the loop; the checks route carries the static contract.
   003's question 1 attempted scripted (no LLM ran; recorded as
   such).
6. **The MCP transport** (14c49ec) — `/mcp` on the same port,
   streamable HTTP via the official Go SDK v1.8.0; eleven tools, each
   the route's own handler in-process; release refused by default.
   Cost recorded in 003: +3.0 MiB and seven modules.
7. **The close** (7f4aaa5) — the security lines in README.md, the
   service across the docs; the PRD says built.

## The decisions to review

- The IDE proxies all registry traffic; the page has no `?registry=`
  override, unlike the playground.
- The fork door forks the bundled example sources — a published
  package carries no `src/`; a registry fetch of source waits on 012.
- Draft layout is the pack layout, so publish is `pack.Build(dir)`
  with zero translation.
- One sequencing miss, caught and fixed in phase 5: the publish door
  (phase 4) shipped while 001's tests-in-the-loop was still open; it
  is now settled and annotated.
- A supply-chain note: the phase-2 agent let pnpm write a
  release-age exclusion for a day-old @babel/standalone; the commit
  was refused and the fix was pinning 7.29.15. No policy exception is
  in the tree.
- Still with you: 002's draft tick (evidence is in), 003's question 2
  (no DOM render signal), and the browser hand pass of the preview.

Everything is committed on the feature branch; nothing further is
staged.

20261128 - 22:42 **Next**: move 002's draft tick, or say "do 011" was already queued — 011 runs now.
