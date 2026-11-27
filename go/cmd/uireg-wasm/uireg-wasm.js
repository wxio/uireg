// uireg-wasm.js — the glue of the wasm registry, PRD 009 section 4.
//
// **This is the phase 1 stub.** It does one of the glue's three jobs:
// load and start the module. The API of PRD section 2 and the
// local-storage feed are phase 4's; today the module exports a stub
// namespace, `ping` and `version`, and `createRegistry` returns it.
//
// The file is source, not output. `task wasm` copies it into dist
// beside uireg.wasm and wasm_exec.js, and a host page copies the
// three files together.

// wasm_exec.js is the Go runtime's glue, copied from the toolchain by
// `task wasm`. It is a classic script: the import runs it, and it
// puts the Go class on globalThis.
import './wasm_exec.js';

// createRegistry loads uireg.wasm from beside this module and starts
// it. The Go main registers the global namespace synchronously, then
// blocks, so the namespace is set when go.run returns control.
//
// Phase 2 fills the methods; phase 4 wires the options and the
// storage feed. Today `opts` is accepted and ignored.
export async function createRegistry(opts = {}) {
  const go = new Go();
  const url = new URL('./uireg.wasm', import.meta.url);
  const { instance } = await WebAssembly.instantiateStreaming(
    fetch(url),
    go.importObject,
  );
  go.run(instance); // resolves only when the module exits; do not await
  return globalThis.uireg;
}
