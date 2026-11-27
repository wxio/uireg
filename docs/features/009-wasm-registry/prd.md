# 009-wasm-registry: the registry as a wasm module

This feature specifies **the registry compiled to WebAssembly, as a
standalone module a host page embeds**. A host application loads the
module in its page, hands it the stores it wants — a built-in set
packed at build time, archives the host supplies at run time (a
base64 zip is the working form), the page's browser local storage for
side-loading — and resolves components with no server route at all.
An upstream registry, when the host names one, is a fetch from inside
the module, read-only and hash-verified.

**The module is one more assembly of 005's library**, in the sense
`serve` is: the store interface and the resolver are 005's; this
feature is the wasm build, the JS API the host calls, and the fences
— what a module in a page may not do (no filesystem, no listener),
and what it must verify before it serves a byte.

**Status.** Reserved 2026-11-27, as a stub, in the breakup of the
proof-of-concept host. Not started. **Second in the implementation
order**: it follows [005](../005-embeddable-library/prd.md)'s store
interface directly, and the host repository's embedding feature
follows it. A host repository's page embedding this module is that
host's own feature, not this one's.
