// uireg-wasm.js — the glue of the wasm registry, PRD 009 section 4.
//
// **This is the phase 2 stub.** It does two of the glue's three jobs:
// load and start the module, and answer the registry the module's
// constructor builds. The local-storage feed is phase 4's.
//
// The file is source, not output. `task wasm` copies it into dist
// beside uireg.wasm and wasm_exec.js, and a host page copies the
// three files together.

// wasm_exec.js is the Go runtime's glue, copied from the toolchain by
// `task wasm`. It is a classic script: the import runs it, and it
// puts the Go class on globalThis.
import './wasm_exec.js';

// createRegistry loads uireg.wasm from beside this module, starts it,
// and answers the registry of PRD section 2: add, remove, resolve,
// member, index, bindings, each answering a Promise.
//
// The Go main registers the global namespace synchronously, then
// blocks, so the namespace is set when go.run returns control. opts
// crosses to the module's own constructor; its one key is `upstream`,
// which phase 3 wires — the module refuses one until then.
export async function createRegistry(opts = {}) {
  const go = new Go();
  const url = new URL('./uireg.wasm', import.meta.url);
  const { instance } = await WebAssembly.instantiateStreaming(
    fetch(url),
    go.importObject,
  );
  go.run(instance); // resolves only when the module exits; do not await
  return globalThis.uireg.newRegistry(opts);
}
