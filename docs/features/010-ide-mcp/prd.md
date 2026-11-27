# 010-ide-mcp: the web IDE, and the MCP server

This feature specifies **the IDE service**: a web-based place to
develop a component end to end — files, build, preview, publish — and
**an MCP server over the same operations**, so an agent develops a
component through the tools a person uses through the page.

**It stands on three features that predate the breakup**, and is
their service: [001](../001-embed-coding-harness/prd.md) chose the
editor and the build that run inside the app,
[002](../002-component-builder/prd.md) is the builder page over them,
and [003](../003-agent-harness/prd.md) is the agent's tool surface.
This feature packages the three as one service of its own — beside
the registry service ([007](../007-registry-service/prd.md)) and the
playground ([008](../008-playground/prd.md)) — and adds the MCP
transport over 003's tools.

**Status.** Reserved 2026-11-27, as a stub, in the breakup of the
proof-of-concept host. Not started, and not scheduled: the
implementation order is 005, then 009, then the host repository's
embedding work; this service follows on demand. 001 to 003 hold the
arguments it builds on, and their open decisions are settled there,
not here.
