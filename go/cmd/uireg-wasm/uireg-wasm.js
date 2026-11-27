// uireg-wasm.js — the glue of the wasm registry, PRD 009 section 4.
//
// The glue does three jobs and no more: load and start the module,
// answer the registry of PRD section 2, and feed the local slot from
// the storage the page hands it. The fence runs between the files:
// the module touches no DOM and no storage, and this file is the one
// that does, with what the page gives it and nothing else.
//
// The file is source, not output. `task wasm` copies it into dist
// beside uireg.wasm and wasm_exec.js, and a host page copies the
// three files together. It imports nothing but wasm_exec.js, so a
// page needs no bundler and no package to use it.

// wasm_exec.js is the Go runtime's glue, copied from the toolchain by
// `task wasm`. It is a classic script: the import runs it, and it
// puts the Go class on globalThis.
import './wasm_exec.js';

// defaultStorageKey is the one storage key the feed owns. Everything
// the feed keeps is under it, as one JSON array, so a host inspects
// or clears the side-loads with one read or one remove.
const defaultStorageKey = 'uireg.local';

// createRegistry loads uireg.wasm from beside this module, starts it,
// and answers the registry of PRD section 2: add, remove, resolve,
// member, index, bindings, each answering a Promise.
//
// The Go main registers the global namespace synchronously, then
// blocks, so the namespace is set when go.run returns control.
//
// opts, every key optional:
//
//   - upstream: a registry's URL. It crosses to the module's own
//     constructor and becomes the read-only last slot. It is the
//     module's one network destination.
//   - storage: a Storage — the page passes localStorage — and the
//     local-slot feed turns on: the stored side-loads replay into the
//     local slot now, and every add and remove of the local slot
//     writes back. **Off by default**: side-loading is a development
//     surface, and a page that does not ask for it stores nothing
//     (docs/kb/browser-store.md section 6).
//   - storageKey: the key the feed writes under; defaultStorageKey
//     otherwise.
//   - module: the bytes or the compiled WebAssembly.Module of
//     uireg.wasm, for a host that holds them already — a test under
//     Node, or a page that preloads. Without it the module streams
//     from beside this file.
export async function createRegistry(opts = {}) {
  const go = new Go();
  const instance = await instantiate(go, opts);
  go.run(instance); // resolves only when the module exits; do not await
  const api = globalThis.uireg; // taken now: a second instance would shadow it
  const cfg = {};
  if (opts.upstream !== undefined) {
    cfg.upstream = opts.upstream;
  }
  const raw = await api.newRegistry(cfg);
  if (!opts.storage) {
    return raw;
  }
  return feedLocal(raw, opts.storage, opts.storageKey ?? defaultStorageKey);
}

// instantiate builds the one instance this registry runs on: the
// caller's bytes or compiled module when opts.module is given, the
// wasm beside this file otherwise.
async function instantiate(go, opts) {
  if (opts.module !== undefined) {
    const result = await WebAssembly.instantiate(opts.module, go.importObject);
    return result instanceof WebAssembly.Instance ? result : result.instance;
  }
  const url = new URL('./uireg.wasm', import.meta.url);
  const result = await WebAssembly.instantiateStreaming(fetch(url), go.importObject);
  return result.instance;
}

// feedLocal is the local-storage feed of PRD section 4. It replays
// each stored side-load through the same add the page calls, then
// answers the registry with the local slot's add and remove wired to
// write back. The other four methods pass through untouched.
//
// Storage is not trusted. localStorage is text, so an archive is kept
// base64; a stale or edited entry fails the digest check the add
// runs, is warned to the console, and is dropped from storage — the
// check never turns off (docs/kb/browser-store.md section 4).
async function feedLocal(raw, storage, key) {
  let entries = [];
  const stored = readEntries(storage, key);
  for (const entry of stored) {
    try {
      await raw.add('local', fromBase64(entry.archive), entry.bindings);
      entries.push(entry);
    } catch (err) {
      console.warn(
        `uireg-wasm: the stored side-load ${entry.name}@${entry.version} ` +
          `is refused and dropped: ${err.message}`,
      );
    }
  }
  if (entries.length !== stored.length) {
    writeEntries(storage, key, entries);
  }

  return {
    async add(slot, archive, bindingsJson) {
      const manifestJson = await raw.add(slot, archive, bindingsJson);
      if (slot === 'local') {
        // The add verified the archive; only a kept one is stored.
        const m = JSON.parse(manifestJson);
        entries = entries.filter(
          (e) => !(e.name === m.name && e.version === m.version),
        );
        entries.push({
          name: m.name,
          version: m.version,
          bindings: bindingsJson,
          archive: toBase64(archive),
        });
        writeEntries(storage, key, entries);
      }
      return manifestJson;
    },
    async remove(slot, name, version) {
      const held = await raw.remove(slot, name, version);
      if (slot === 'local' && held) {
        entries = entries.filter(
          (e) => !(e.name === name && e.version === version),
        );
        writeEntries(storage, key, entries);
      }
      return held;
    },
    resolve: (askJson) => raw.resolve(askJson),
    member: (name, version, path) => raw.member(name, version, path),
    index: () => raw.index(),
    bindings: () => raw.bindings(),
  };
}

// readEntries reads the stored side-loads: a JSON array of
// { name, version, bindings, archive }, archive base64. A value that
// is not that shape is warned and read as empty — the next write
// replaces it, and nothing unverified reaches the registry either
// way.
function readEntries(storage, key) {
  const text = storage.getItem(key);
  if (text === null) {
    return [];
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    console.warn(`uireg-wasm: the stored side-loads are not JSON: ${err.message}`);
    return [];
  }
  if (!Array.isArray(parsed)) {
    console.warn('uireg-wasm: the stored side-loads are not an array');
    return [];
  }
  return parsed.filter(
    (e) =>
      e !== null &&
      typeof e === 'object' &&
      typeof e.name === 'string' &&
      typeof e.version === 'string' &&
      typeof e.bindings === 'string' &&
      typeof e.archive === 'string',
  );
}

// writeEntries writes the side-loads back. A full storage throws on
// setItem; the registry already holds the add, so the miss is warned,
// not thrown — the side-load works until the reload.
function writeEntries(storage, key, entries) {
  try {
    storage.setItem(key, JSON.stringify(entries));
  } catch (err) {
    console.warn(
      `uireg-wasm: the side-loads did not reach storage: ${err.message}`,
    );
  }
}

// toBase64 writes bytes as base64, in chunks: one fromCharCode over a
// whole archive would blow the argument limit.
function toBase64(bytes) {
  const chunk = 0x8000;
  let text = '';
  for (let i = 0; i < bytes.length; i += chunk) {
    text += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(text);
}

// fromBase64 reads base64 back into a fresh Uint8Array.
function fromBase64(text) {
  const raw = atob(text);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}
