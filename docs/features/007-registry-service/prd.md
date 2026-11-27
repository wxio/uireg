# 007-registry-service: the registry as its own service

This feature specifies **the registry service**: one assembly of the
library of [005](../005-embeddable-library/prd.md) — the database
store, the HTTP adapter, a listener — with HTTPS, its own deploy, and
nothing else on board. Today's `uireg serve` carries the registry,
the tutorial and the admin page in one binary; this feature is the
split's registry half, serving `/v1/` and the pages a registry needs.
The playground is [008](../008-playground/prd.md)'s service, and the
IDE is [010](../010-ide-mcp/prd.md)'s: **one service, one job**.

**Status.** Reserved 2026-11-27, as a stub, in the breakup of the
proof-of-concept host — an HTTPS server, an adl-ui editor and
playground, four store gestures in one binary, the complex change
this project is trying not to make. That breakup made 007 to 012, a
feature per piece, each small, each with its own done; the
separate-services shape — registry, playground and IDE each a service
of its own, one CLI across them — is the decision it recorded. Not
started, and not scheduled: the implementation order is 005, then
009, then the host repository's embedding work; this service follows
on demand. It builds on 005's phase 1. The open questions to settle
when it starts: HTTPS defaults
(a generated self-signed pair, `--cert`/`--key` for a real one), what
of today's landing and admin pages stays with the registry, and
whether auth on the mutating routes lands here or stays 005's open
end.
