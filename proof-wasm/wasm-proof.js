// The proof of PRD 009 phase 4: the wasm registry in a page, with no
// registry behind it. The module and the glue come from ./dist, which
// `task wasm:proof` stages; README.md beside this file says how to
// serve it.
//
// The page does four things, the plan's words:
//
//   - the module: load it through the glue, storage feed on;
//   - one bundled archive: dist/fixture.widget.tgz into the built-in
//     slot, with the bindings staged beside it;
//   - one side-load: the file input, into local or dynamic;
//   - one upstream line: the URL input rebuilds the registry with the
//     upstream as its read-only last slot.
//
// Checks 1 to 5 run at load and decide the verdict. Check 6 is the
// reload half of the storage story: it decides only once storage held
// a side-load before this load, so the first visit reads it as an
// instruction, and the visit after a side-load and a reload reads it
// as a pass.

import { createRegistry } from './dist/uireg-wasm.js';

const TITLES = {
  0: 'the proof itself',
  1: 'the module loads and answers',
  2: 'the bundled archive lands in the built-in slot',
  3: 'a resolve answers it, with an empty base',
  4: 'a member crosses verified: the page re-hashes it',
  5: 'the tampered archive is refused whole, the member named',
  6: 'a side-load survives a reload',
};

const checks = [];
let reg = null;
let manifest = null;
let bundled = null; // { bytes, bindings }

function check(name, ok, detail) {
  checks.push({ name, ok, detail });
}

function el(id) {
  return document.getElementById(id);
}

async function fetchOk(path) {
  const res = await fetch(path);
  if (!res.ok) {
    throw new Error(`${path}: ${res.status}`);
  }
  return res;
}

// askJson asks for every type the bundled manifest renders: no user,
// no roles, no flags — the wire of adl/uireg.adl.
function askJson() {
  return JSON.stringify({
    types: manifest.renders,
    user: { nothing: null },
    roles: [],
    flags: [],
  });
}

// bareBindings derives the bare binding of every type a manifest
// renders, as publish does: selector everyone, range ^<major>.0.0. A
// side-load carries no bindings file, so the page derives its own.
function bareBindings(m) {
  const major = m.version.split('.')[0];
  return JSON.stringify(
    m.renders.map((typeName) => ({
      selector: { everyone: null },
      typeName,
      component: m.name,
      versionRange: `^${major}.0.0`,
    })),
  );
}

// storedCount is how many side-loads the glue's key holds, read the
// way the glue reads it. The page reads storage; the module never
// does.
function storedCount() {
  try {
    const parsed = JSON.parse(localStorage.getItem('uireg.local') ?? '[]');
    return Array.isArray(parsed) ? parsed.length : 0;
  } catch {
    return 0;
  }
}

// boot builds one registry through the glue — storage feed on, the
// upstream when one is named — and bundles the staged archive into
// the built-in slot.
async function boot(upstream) {
  const opts = { storage: localStorage };
  if (upstream) {
    opts.upstream = upstream;
  }
  const r = await createRegistry(opts);
  await r.add('built-in', bundled.bytes, bundled.bindings);
  return r;
}

// sha256hex is the page's own digest of member bytes, so check 4 does
// not take the module's word for the re-check it claims.
async function sha256hex(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function run() {
  const storedBefore = storedCount();

  // The staged archive and its bindings, fetched once and reused by
  // every boot.
  const [tgz, bindings] = await Promise.all([
    fetchOk('./dist/fixture.widget.tgz').then((r) => r.arrayBuffer()),
    fetchOk('./dist/fixture.widget.bindings.json').then((r) => r.text()),
  ]);
  bundled = { bytes: new Uint8Array(tgz), bindings };

  try {
    const opts = { storage: localStorage };
    reg = await createRegistry(opts);
    check(1, true, `the glue answered a registry; the module is ${globalThis.uireg.version}`);
  } catch (err) {
    check(1, false, `createRegistry threw: ${err.message}`);
    report();
    return;
  }

  // 2 — the bundled archive, into built-in, named on the index.
  try {
    manifest = JSON.parse(await reg.add('built-in', bundled.bytes, bundled.bindings));
    const components = JSON.parse(await reg.index()).components;
    const mine = components.find((c) => c.name === manifest.name);
    const ok = mine !== undefined && mine.stores.includes('built-in');
    check(
      2,
      ok,
      ok
        ? `${manifest.name}@${manifest.version} is on the index, store built-in`
        : `the index does not name it: ${JSON.stringify(components)}`,
    );
  } catch (err) {
    check(2, false, `add('built-in', …) threw: ${err.message}`);
  }

  // 3 — a resolve answers the bundled widget, base empty.
  try {
    const answer = JSON.parse(await reg.resolve(askJson()));
    const hit = answer.hits[0];
    const ok = answer.hits.length === 1 && hit.component === manifest.name && answer.base === '';
    check(
      3,
      ok,
      ok
        ? `the hit is ${hit.component}@${hit.version} by the key ${hit.key}; the base is empty`
        : `the answer is ${JSON.stringify(answer)}`,
    );
  } catch (err) {
    check(3, false, `resolve threw: ${err.message}`);
  }

  // 4 — a member's bytes, re-hashed by the page against the manifest.
  try {
    const path = manifest.jsModule.path;
    const bytes = await reg.member(manifest.name, manifest.version, path);
    const got = await sha256hex(bytes);
    const ok = got === manifest.jsModule.sha256;
    check(
      4,
      ok,
      ok
        ? `${path} is ${bytes.length} bytes and hashes to the manifest's ${got.slice(0, 12)}…`
        : `${path} hashes to ${got}, and the manifest says ${manifest.jsModule.sha256}`,
    );
  } catch (err) {
    check(4, false, `member threw: ${err.message}`);
  }

  // 5 — the tampered copy: one flipped byte, the archive refused
  // whole, and the slot keeps nothing of it.
  try {
    const bad = await fetchOk('./dist/fixture.widget-tampered.tgz').then((r) => r.arrayBuffer());
    let refusal = null;
    try {
      await reg.add('dynamic', new Uint8Array(bad), bundled.bindings);
    } catch (err) {
      refusal = err.message;
    }
    const components = JSON.parse(await reg.index()).components;
    const kept = components.some((c) => c.stores.includes('dynamic'));
    const ok = refusal !== null && refusal.includes('component.js') && !kept;
    check(
      5,
      ok,
      refusal === null
        ? 'the tampered archive was taken, want a refusal'
        : `refused: ${refusal}${kept ? ' — but the slot kept it' : ''}`,
    );
  } catch (err) {
    check(5, false, `the tamper case threw: ${err.message}`);
  }

  // 6 — the reload half of the storage story. It decides only when a
  // former visit left a side-load behind.
  if (storedBefore > 0) {
    const components = JSON.parse(await reg.index()).components;
    const replayed = components.filter((c) => c.stores.includes('local'));
    check(
      6,
      replayed.length > 0,
      replayed.length > 0
        ? `storage held ${storedBefore} side-load(s); the feed replayed ` +
          replayed.map((c) => c.name).join(', ') +
          ' into the local slot with no add from this page'
        : `storage held ${storedBefore} side-load(s) and the local slot is empty`,
    );
  } else {
    check(
      6,
      'info',
      'storage holds no side-load yet — side-load one below, reload the page, and this check decides',
    );
  }

  report();
  await refresh();
  wire();
}

function report() {
  const decided = checks.filter((c) => c.ok !== 'info');
  const passed = decided.every((c) => c.ok);
  const list = el('checks');
  list.replaceChildren();
  for (const c of checks) {
    const li = document.createElement('li');
    li.dataset.check = String(c.name);
    li.dataset.ok = c.ok === 'info' ? 'info' : c.ok ? 'yes' : 'no';
    const label = c.ok === 'info' ? 'INFO' : c.ok ? 'PASS' : 'FAIL';
    li.textContent = `${label} — ${TITLES[c.name]}: ${c.detail}`;
    list.append(li);
  }
  const verdict = el('verdict');
  verdict.dataset.state = passed ? 'pass' : 'fail';
  verdict.textContent = passed
    ? 'PASS — the module resolves, verifies and refuses with no registry behind the page.'
    : 'FAIL — a deciding check did not pass; the list below names it.';
  document.title = `${passed ? 'PASS' : 'FAIL'} — uireg wasm registry proof`;
  // A headless runner reads this, so a run needs no screen.
  globalThis.__uiregWasmProof = { passed, checks };
}

// refresh redraws the index table and the resolve line from the
// module's own answers, after every change.
async function refresh() {
  const components = JSON.parse(await reg.index()).components;
  const out = el('index-out');
  if (components.length === 0) {
    out.textContent = 'empty';
  } else {
    const table = document.createElement('table');
    table.innerHTML = '<tr><th>component</th><th>versions</th><th>stores</th><th></th></tr>';
    for (const c of components) {
      const tr = document.createElement('tr');
      tr.innerHTML =
        `<td>${c.name}</td><td>${c.versions.join(', ')}</td>` +
        `<td>${(c.stores ?? []).join(', ')}</td>`;
      const td = document.createElement('td');
      // The index names stores by component; remove names one slot and
      // one version. A remove of a pair the slot does not hold answers
      // false and changes nothing, so every pair gets its button.
      for (const store of (c.stores ?? []).filter((s) => s === 'local' || s === 'dynamic')) {
        for (const version of c.versions) {
          const btn = document.createElement('button');
          btn.textContent = `remove ${version} from ${store}`;
          btn.addEventListener('click', async () => {
            await reg.remove(store, c.name, version);
            await refresh();
          });
          td.append(btn, ' ');
        }
      }
      tr.append(td);
      table.append(tr);
    }
    out.replaceChildren(table);
  }

  const answer = JSON.parse(await reg.resolve(askJson()));
  el('resolve-out').textContent =
    answer.hits.length === 0
      ? 'no hit'
      : answer.hits
          .map((h) => `${h.typeName.moduleName}.${h.typeName.name} → ${h.component}@${h.version} (key ${h.key})`)
          .join('\n');
}

// wire hooks the two inputs up once the first checks are on screen.
function wire() {
  el('side-add').addEventListener('click', async () => {
    const status = el('side-status');
    const file = el('side-file').files[0];
    const slot = el('side-slot').value;
    if (!file) {
      status.textContent = 'pick a file first';
      return;
    }
    try {
      const data = new Uint8Array(await file.arrayBuffer());
      // Three steps, because a version is immutable in every store, a
      // slot's memory included: the first add is a probe that reads
      // the manifest out of the verified archive, the remove takes the
      // probe back, and the second add binds the bare keys the
      // manifest renders. A page that knows its bindings — this one
      // does for the bundle — adds once.
      const m = JSON.parse(await reg.add(slot, data, '[]'));
      await reg.remove(slot, m.name, m.version);
      await reg.add(slot, data, bareBindings(m));
      status.textContent = `side-loaded ${m.name}@${m.version} into ${slot}` +
        (slot === 'local' ? ' — it is in localStorage now; reload the page and check 6 decides' : '');
    } catch (err) {
      status.textContent = `refused: ${err.message}`;
    }
    await refresh();
  });

  el('upstream-set').addEventListener('click', async () => {
    const status = el('upstream-status');
    const url = el('upstream-url').value.trim();
    if (url === '') {
      status.textContent = 'name a registry first';
      return;
    }
    try {
      reg = await boot(url);
      status.textContent = `the registry now reads ${url} as its read-only last slot`;
    } catch (err) {
      status.textContent = `refused: ${err.message}`;
    }
    await refresh();
  });
}

run().catch((err) => {
  check(0, false, `the proof itself threw: ${err}`);
  report();
});
