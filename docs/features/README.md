# The features of uireg

One line per feature, in reading order, which is the dependency
order. A new feature adds its line here in the same change that
creates its directory. Read [`../overview.md`](../overview.md) first;
it is the argument that connects them.

**The implementation order was 005, then 009, and both are built.**
005's seven phases landed 2026-11-27, and so did 007, the registry
service, all five phases, and 008, the playground, all four, the same
day. 009, the wasm registry, is built too: phases 1 to 4 landed
2026-11-27 and phase 5, the measurements and the close, on
2026-11-28; the browser hand pass of its proof page is the one open
check. 010, the IDE and the MCP server, is built too: all seven
phases landed 2026-11-28 — phases 1 to 6 the work, phase 7 the close
— and it carried 001, 002 and 003 with it, so those three are built
as its phases and each PRD records what settled; the browser hand
pass of its preview is its one open check. 011, the CLI, is built
too: all three phases landed 2026-11-28 — phase 1 the audit that
holds the CLI packages client-only, phase 2 the docs, phase 3 a
record of what other features delivered. 013, the tailnet stack, is
built too: all five phases landed 2026-11-28, and the operator's
hand pass on a real tailnet is its one open check. 014, the
playground in-tab compiler and value-pane fix, is built too: all five
phases landed 2026-11-29, lifting 008's read-only source restriction
with `@uireg/adl-ui/compiler`; the browser hand pass is its one open
check. 015, the CodeMirror ADL editor, custom modules, and playground
feedback recording, is built too: all six phases landed 2026-11-29
offline with zero new packages, adding Helix-style ADL highlighting,
custom modules, an always-visible declaration picker, and
state-change plus screenshot feedback backed by `uireg-playground`;
the browser hand pass is its one open check. The work now
moves to the host repository, whose page embeds the wasm module; 012
follows on demand. The
features are flat — no feature is an umbrella over others. 006 was the one
proof-of-concept host — an HTTPS server, an adl-ui editor and
playground, four store gestures in one binary — split on 2026-11-27
into a feature per piece, 007 to 012; its directory is gone and its
number is retired.

| nnn | feature                                                             | one line                                           |
|-----|---------------------------------------------------------------------|----------------------------------------------------|
| 000 | [meta](000-meta/prd.md)                                             | the workflow: docs tree, numbering, checks         |
| 001 | [embed-coding-harness](001-embed-coding-harness/prd.md)             | which editor and which build run inside the app    |
| 002 | [component-builder](002-component-builder/prd.md)                   | the builder page over 001: files, preview, publish |
| 003 | [agent-harness](003-agent-harness/prd.md)                           | the tool surface an agent develops a component on  |
| 004 | [feedback-recording](004-feedback-recording/prd.md)                 | a recording from a page, and a report from it      |
| 005 | [embeddable-library](005-embeddable-library/prd.md)                 | the registry as a library; the pluggable stores    |
| 006 | embedding-poc                                                       | retired: the PoC host, split into 007 to 012       |
| 007 | [registry-service](007-registry-service/prd.md)                     | the registry service: one assembly of 005, HTTPS   |
| 008 | [playground](008-playground/prd.md)                                 | the adl-ui editor and playground, its own service  |
| 009 | [wasm-registry](009-wasm-registry/prd.md)                           | the registry as a wasm module a host page embeds   |
| 010 | [ide-mcp](010-ide-mcp/prd.md)                                       | the web IDE over 001 to 003, and the MCP server    |
| 011 | [cli](011-cli/prd.md)                                               | scaffold, test, publish, bind: one CLI             |
| 012 | [source-modules](012-source-modules/prd.md)                         | register by source pointer, on the Go module model |
| 013 | [tailscale-service](013-tailscale-service/prd.md)                   | the compose stack behind one tailnet node          |
| 014 | [playground-in-tab-compiler](014-playground-in-tab-compiler/prd.md) | in-tab ADL compiler for the playground, value fix  |
| 015 | [new-and-improved_source](015-new-and-improved_source/prd.md)       | CodeMirror ADL editor, custom modules, feedback    |
| 016 | [root-module](016-root-module/prd.md)                               | the module at the root: registry/ and cmd/ apart   |
