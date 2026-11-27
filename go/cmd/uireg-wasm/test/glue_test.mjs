// glue_test.mjs — the glue's storage feed, under Node, against the
// real module: phase 4's automated half of the plan's Done when.
//
//   task wasm:test:glue
//
// The harness is Node's own test runner over the built dist, so
// `task wasm` must have run — the task carries the dependency. The
// storage is a fake with localStorage's three methods; the module,
// the glue and the archives are the real ones. A fresh createRegistry
// over the same storage is a reload: a new module instance, the same
// stored text.
//
// What the cases prove, in the plan's words: a resolve answers from
// each slot, the hash check refuses a tamper, and storage survives a
// reload. The browser page is the hand pass on top of this.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { createRegistry } from '../dist/uireg-wasm.js';
import { archive, bareBindings, manifestOf, readPackage } from './make-archive.mjs';

// The module's bytes, handed to the glue directly: Node's fetch does
// not read file URLs, so the page's streaming path stays the page's.
const wasm = readFileSync(
  fileURLToPath(new URL('../dist/uireg.wasm', import.meta.url)),
);

// The fixture: go/registry's unpacked widget, the package the
// upstream harness seeds too.
const widget = readPackage(
  fileURLToPath(new URL('../../../registry/testdata/components/widget', import.meta.url)),
);
const manifest = manifestOf(widget);
const bindings = bareBindings(manifest);

// askJson asks for the one type the fixture renders, as the page
// writes it: no user, no roles, no flags.
const askJson = JSON.stringify({
  types: manifest.renders,
  user: { nothing: null },
  roles: [],
  flags: [],
});

// fakeStorage is localStorage's three methods over a Map. init seeds
// it, for the tamper-in-storage case.
function fakeStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

// reg builds one registry through the glue, module bytes in hand.
function reg(opts = {}) {
  return createRegistry({ module: wasm, ...opts });
}

async function resolveHits(r) {
  return JSON.parse(await r.resolve(askJson)).hits;
}

async function indexOf(r) {
  return JSON.parse(await r.index()).components;
}

test('a resolve answers from each slot, through the glue', async () => {
  const r = await reg();
  await r.add('built-in', archive(widget, { version: '1.2.0' }), bindings);
  await r.add('dynamic', archive(widget, { version: '1.1.0' }), bindings);
  await r.add('local', archive(widget, { version: '1.0.0' }), bindings);

  const components = await indexOf(r);
  assert.equal(components.length, 1);
  assert.deepEqual(components[0].stores.sort(), ['built-in', 'dynamic', 'local']);

  // The fixed order: the local slot outranks the other two.
  let hits = await resolveHits(r);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].version, '1.0.0');
  assert.equal(JSON.parse(await r.resolve(askJson)).base, '');

  // Peel the slots: remove local, dynamic answers; remove dynamic,
  // built-in answers. Each slot resolved on its own.
  await r.remove('local', manifest.name, '1.0.0');
  hits = await resolveHits(r);
  assert.equal(hits[0].version, '1.1.0');
  await r.remove('dynamic', manifest.name, '1.1.0');
  hits = await resolveHits(r);
  assert.equal(hits[0].version, '1.2.0');

  // A member reads back byte-for-byte, digest-checked on the way out.
  const got = await r.member(manifest.name, '1.2.0', manifest.jsModule.path);
  assert.deepEqual(new Uint8Array(got), widget.get(manifest.jsModule.path));
});

test('the hash check refuses a tamper, and storage keeps nothing of it', async () => {
  const storage = fakeStorage();
  const r = await reg({ storage });
  await assert.rejects(
    r.add('local', archive(widget, { tamper: true }), bindings),
    /component\.js/,
  );
  assert.equal(storage.getItem('uireg.local'), null);
  assert.equal((await indexOf(r)).length, 0);
});

test('a side-load survives a reload: a new instance, the same storage', async () => {
  const storage = fakeStorage();
  const first = await reg({ storage });
  await first.add('local', archive(widget), bindings);

  const stored = JSON.parse(storage.getItem('uireg.local'));
  assert.equal(stored.length, 1);
  assert.equal(stored[0].name, manifest.name);
  assert.equal(stored[0].version, manifest.version);

  // The reload: nothing is added by hand, the feed replays.
  const second = await reg({ storage });
  const hits = await resolveHits(second);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].component, manifest.name);
  const components = await indexOf(second);
  assert.deepEqual(components[0].stores, ['local']);
});

test('a tampered entry in storage is refused on replay and dropped', async () => {
  const storage = fakeStorage();
  const first = await reg({ storage });
  await first.add('local', archive(widget), bindings);

  // The edit: the stored archive is swapped for the tampered one.
  // The digest check never turns off, so the replay must refuse it.
  const stored = JSON.parse(storage.getItem('uireg.local'));
  stored[0].archive = Buffer.from(archive(widget, { tamper: true })).toString('base64');
  storage.setItem('uireg.local', JSON.stringify(stored));

  const second = await reg({ storage });
  assert.equal((await resolveHits(second)).length, 0);
  assert.equal(JSON.parse(storage.getItem('uireg.local')).length, 0);
});

test('a remove of the local slot reaches storage', async () => {
  const storage = fakeStorage();
  const first = await reg({ storage });
  await first.add('local', archive(widget), bindings);
  assert.equal(await first.remove('local', manifest.name, manifest.version), true);
  assert.equal(JSON.parse(storage.getItem('uireg.local')).length, 0);

  const second = await reg({ storage });
  assert.equal((await resolveHits(second)).length, 0);
});

test('the proof page\'s probe: add bare, remove, add with the bindings', async () => {
  // A version is immutable in every store, so a page that must read
  // the manifest before it can derive bindings adds a probe, takes it
  // back, and adds again. Storage must end with the second add alone.
  const storage = fakeStorage();
  const r = await reg({ storage });
  const bytes = archive(widget);
  const m = JSON.parse(await r.add('local', bytes, '[]'));
  await r.remove('local', m.name, m.version);
  await r.add('local', bytes, bareBindings(m));

  const stored = JSON.parse(storage.getItem('uireg.local'));
  assert.equal(stored.length, 1);
  assert.equal(stored[0].bindings, bareBindings(m));
  assert.equal((await resolveHits(r)).length, 1);
});

test('the other slots do not touch storage', async () => {
  const storage = fakeStorage();
  const r = await reg({ storage });
  await r.add('dynamic', archive(widget), bindings);
  await r.add('built-in', archive(widget), bindings);
  assert.equal(storage.getItem('uireg.local'), null);
});

test('no storage, no feed: the registry still answers', async () => {
  const r = await reg();
  await r.add('local', archive(widget), bindings);
  const hits = await resolveHits(r);
  assert.equal(hits.length, 1);
});

test('storage that is not the feed\'s shape is warned and replaced, not trusted', async () => {
  const storage = fakeStorage({ 'uireg.local': 'not json at all' });
  const r = await reg({ storage });
  assert.equal((await indexOf(r)).length, 0);
  await r.add('local', archive(widget), bindings);
  assert.equal(JSON.parse(storage.getItem('uireg.local')).length, 1);
});
