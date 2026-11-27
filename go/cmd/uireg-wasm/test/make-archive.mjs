// make-archive.mjs — pack one unpacked package directory as the
// gzipped tar `uireg pack` writes: manifest.json and the members
// beside it, in name order.
//
// Two callers, one builder:
//
//   - `task wasm:proof` runs it as a script, to stage the proof
//     page's bundled archive from go/registry's fixture;
//   - glue_test.mjs imports it, to build the archives the storage
//     feed's tests add — the tampered one included.
//
// It needs Node alone: node:fs, node:path, node:zlib, no package.
//
//   node make-archive.mjs [--tamper] [--version X.Y.Z] <dir> <out.tgz>
//
// Beside <out.tgz> it writes <out>.bindings.json, the ADL JSON of the
// bare bindings the manifest's renders derive — the value the page
// hands `add` with the archive. --tamper flips one byte of the js
// module after the manifest is written, so the digests no longer
// match and every store must refuse the archive whole.

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

// readPackage reads an unpacked package directory into a map of path
// to bytes, the paths as the archive carries them: manifest.json at
// the root, members beside and below it.
export function readPackage(dir) {
  const files = new Map();
  const walk = (sub) => {
    for (const entry of readdirSync(join(dir, sub), { withFileTypes: true })) {
      const rel = sub === '' ? entry.name : `${sub}/${entry.name}`;
      if (entry.isDirectory()) {
        walk(rel);
      } else {
        files.set(rel, new Uint8Array(readFileSync(join(dir, rel))));
      }
    }
  };
  walk('');
  return files;
}

// archive packs the files as the gzipped tar every store reads. opts:
//
//   - version: rewrite manifest.json's version, so one fixture
//     directory yields the several versions a slot-order test needs;
//   - tamper: flip one byte of the member manifest.jsModule names,
//     after the manifest is settled, so the archive carries a digest
//     mismatch and must be refused.
export function archive(files, opts = {}) {
  const out = new Map(files);
  let manifest = JSON.parse(text(out.get('manifest.json')));
  if (opts.version !== undefined) {
    manifest = { ...manifest, version: opts.version };
    out.set('manifest.json', bytes(JSON.stringify(manifest, null, 2) + '\n'));
  }
  if (opts.tamper) {
    const path = manifest.jsModule.path;
    const flipped = new Uint8Array(out.get(path));
    flipped[0] ^= 0x01;
    out.set(path, flipped);
  }
  const names = [...out.keys()].sort();
  const blocks = [];
  for (const name of names) {
    blocks.push(tarEntry(name, out.get(name)));
  }
  blocks.push(new Uint8Array(1024)); // the tar trailer: two zero blocks
  return new Uint8Array(gzipSync(concat(blocks)));
}

// manifestOf reads the manifest out of a files map.
export function manifestOf(files) {
  return JSON.parse(text(files.get('manifest.json')));
}

// bareBindings derives the bare binding of every type the manifest
// renders, as the publish route does: selector everyone, the
// manifest's own component, the range ^<major>.0.0. The answer is the
// ADL JSON text `add` takes.
export function bareBindings(manifest) {
  const major = manifest.version.split('.')[0];
  return JSON.stringify(
    manifest.renders.map((typeName) => ({
      selector: { everyone: null },
      typeName,
      component: manifest.name,
      versionRange: `^${major}.0.0`,
    })),
  );
}

// tarEntry is one member: a ustar header block, the bytes, and the
// padding to the next 512-byte boundary. The registry's reader takes
// regular files with clean relative names and nothing else, which is
// exactly what this writes.
function tarEntry(name, data) {
  const header = new Uint8Array(512);
  const put = (s, off) => {
    const b = bytes(s);
    header.set(b, off);
  };
  put(name, 0); // the fixture's names are short; no prefix field needed
  put('0000644\0', 100); // mode
  put('0000000\0', 108); // uid
  put('0000000\0', 116); // gid
  put(data.length.toString(8).padStart(11, '0') + '\0', 124); // size
  put('00000000000\0', 136); // mtime: zero, so the archive is reproducible
  header.fill(0x20, 148, 156); // checksum: spaces while it is summed
  header[156] = 0x30; // typeflag '0': a regular file
  put('ustar\0', 257); // magic
  put('00', 263); // version
  let sum = 0;
  for (const b of header) {
    sum += b;
  }
  put(sum.toString(8).padStart(6, '0') + '\0 ', 148);
  const pad = (512 - (data.length % 512)) % 512;
  return concat([header, data, new Uint8Array(pad)]);
}

function concat(parts) {
  let size = 0;
  for (const p of parts) {
    size += p.length;
  }
  const out = new Uint8Array(size);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

function bytes(s) {
  return new TextEncoder().encode(s);
}

function text(b) {
  return new TextDecoder().decode(b);
}

function main(argv) {
  const opts = {};
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--tamper') {
      opts.tamper = true;
    } else if (argv[i] === '--version') {
      opts.version = argv[++i];
    } else {
      rest.push(argv[i]);
    }
  }
  if (rest.length !== 2) {
    console.error('usage: node make-archive.mjs [--tamper] [--version X.Y.Z] <dir> <out.tgz>');
    process.exit(2);
  }
  const [dir, out] = rest;
  const files = readPackage(dir);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, archive(files, opts));
  if (!opts.tamper) {
    const side = out.replace(/\.tgz$/, '') + '.bindings.json';
    writeFileSync(side, bareBindings(manifestOf(files)) + '\n');
  }
  console.log(`make-archive: wrote ${out}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2));
}
