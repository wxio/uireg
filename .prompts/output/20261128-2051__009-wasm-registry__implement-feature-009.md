Feature 009, the wasm registry, is built: all five phases landed on
branch `009-wasm-registry` (cut from 008's tip), one commit per
phase, every gate green (`task test`, `task wasm`, `task wasm:test`,
`task wasm:test:glue`; the live upstream harness ran and passed).

## What landed, phase by phase

1. **The build** (eaf62f7) — `go/cmd/uireg-wasm` registers the
   `uireg` global and blocks; `task wasm` compiles `GOOS=js`, copies
   `wasm_exec.js`, places the three files in `dist/`; the codec
   round-trip runs under Node. Two shell facts recorded: `env -i` is
   load-bearing (the nix env overflows the wasm argv+env buffer), and
   the toolchain copy needs `install`, not `cp`.
2. **The API** (75f1861) — `uireg.newRegistry(config)` composes three
   `DynStore` slots — local, dynamic, built-in — in a fixed order;
   the six methods: `add`, `remove`, `resolve`, `member`, `index`,
   `bindings`. Bytes cross as `Uint8Array`; every method answers a
   Promise; `member` re-checks the digest before bytes cross.
3. **The upstream** (96dabaf) — `config.upstream` wires 005's
   upstream store as the last slot. Found: Go's `net/http` under js
   disables fetch when it detects Node (go.dev/issue/57613);
   `test/node_exec_fetch.sh` shadows `argv0` so the harness crosses
   the real fetch path. `task wasm:test:upstream` proves the live
   hits: an upstream hit names its store; a down upstream hides no
   local hit.
4. **The glue and the proof** (a2b2f26) — `uireg-wasm.js`:
   `createRegistry(opts)`, the localStorage feed (off by default,
   base64 archives, replay through `add` at init, a stored entry that
   fails the digest is dropped with a warning). `proof-wasm/` is the
   page with no registry behind it: one bundled archive, one
   side-load, one upstream line, the fences on its face. Nine Node
   glue tests pass; the in-browser click-through remains the one
   human step.
5. **The measurements and the close** (70f64c1) — the four numbers,
   measured on the widget fixture under Node 24 and recorded in the
   PRD: 13,447,392 B raw / 3,454,248 B gzip -9; ~147 ms cold init to
   first resolve; 0.40 ms warm resolve and 0.26 ms member (the
   service answers 0.93/0.76 over loopback); codec parity
   byte-for-byte. TinyGo stays closed.

## The decisions to review

- The size: phase 1's ~2 MB was the stub; the real module is 13.4 MB
  raw because the upstream pulls `net/http`+`crypto/tls` (~5 MB).
  Trim flags save only 2.3% and were not applied. TinyGo judged not
  worth opening at 3.45 MB gzipped — reopen if you disagree.
- The Node fetch shim leans on an undocumented detection detail; the
  script names the Go issue so a toolchain upgrade failure is
  traceable.
- Storage: one localStorage key, one JSON array; the digest check
  never turns off.

The one open check: the proof page's browser hand pass (`task
wasm:proof`, serve `proof-wasm/`, checks 1-6). Everything is
committed on the feature branch; nothing further is staged.

20261128 - 20:51 **Next**: run the proof-wasm browser hand pass (task wasm:proof, then checks 1-6).
