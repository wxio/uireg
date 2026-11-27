// The admin page of uireg. One module, no build, no framework, as
// uireg/proof/ is.
//
// It drives the routes of prd section 5.2 and adds none, so everything
// this page can do, a curl can do. It is served from the registry's own
// origin, which is why `publish` and `bind` answer it: those two routes
// answer no CORS header at all (prd section 13.4), and a same-origin
// request needs none.
//
// A click never moves a control. Each table's body is redrawn inside a
// table whose layout is fixed, the forms are never rebuilt, and the
// status line holds its height while it is empty.

import recorder from '/feedback/recorder.js';

const $ = (id) => document.getElementById(id);

// fb is this tab's one recorder, 004 prd section 9.1. It is built at
// load and records nothing until the button or Alt+Shift+F starts it,
// so a page that never records costs one object.
const fb = recorder({ page: 'registry' });

// theStatus writes the one line every action reports to. `kind` is
// 'good', 'bad' or '' — the neutral one, for work in flight.
//
// The line is recorded where it is set, 004 prd section 6.4, so the
// page's own account of each refusal reaches the report in the words
// it showed.
function theStatus(text, kind = '') {
  const el = $('status');
  el.textContent = text;
  el.className = kind ? `status ${kind}` : 'status';
  if (text !== '') {
    fb.status(text);
  }
}

// ask calls one route and refuses on a status that is not 2xx. The
// registry answers a refusal as plain text, naming the member, the key
// or the version it refused, so the body is the message to show.
async function ask(path, init = {}) {
  const res = await fetch(path, init);
  if (!res.ok) {
    const body = (await res.text()).trim();
    throw new Error(`${res.status}: ${body || res.statusText}`);
  }
  if (res.status === 204) {
    return null;
  }
  return res.json();
}

// typeName splits an ADL scoped name, `ui_cust_comp.Geoloc`, at its
// last dot: everything before is the module, the last part is the
// declaration.
function typeName(text) {
  const at = text.lastIndexOf('.');
  if (at < 1 || at === text.length - 1) {
    throw new Error(`"${text}" is not <module>.<decl>`);
  }
  return { moduleName: text.slice(0, at), name: text.slice(at + 1) };
}

// typeText prints a TypeName back.
const typeText = (t) => `${t.moduleName}.${t.name}`;

// selectorOf reads the class and the selector out of one Selector, the
// union of prd section 5.1: {user}, {role}, {flag} or {everyone: null}.
function selectorOf(sel) {
  for (const cls of ['user', 'role', 'flag']) {
    if (sel && Object.hasOwn(sel, cls)) {
      return { cls, value: sel[cls] };
    }
  }
  return { cls: 'everyone', value: '' };
}

// keyText writes a binding key in the form of prd section 4.
function keyText(cls, value, type) {
  return cls === 'everyone' ? type : `${cls}:${value}/${type}`;
}

// commas reads a comma-separated box into a list, in the order typed.
// The order is the priority order inside a class, so it is kept.
const commas = (text) =>
  text.split(',').map((s) => s.trim()).filter((s) => s !== '');

// cell makes one table cell.
function cell(row, text, cls) {
  const td = row.insertCell();
  td.textContent = text;
  if (cls) {
    td.className = cls;
  }
  return td;
}

// empty writes one row that spans the table, for a list with nothing in
// it and for a refusal.
function empty(body, text, span) {
  body.replaceChildren();
  const row = body.insertRow();
  const td = row.insertCell();
  td.colSpan = span;
  td.textContent = text;
}

// ---- the components -------------------------------------------------

// loadComponents reads the index, then one manifest per version, so the
// table can name what each version draws. A registry of five components
// is what this spike holds; a registry of five hundred wants a route
// that answers the manifests in one call (prd section 10.2 names the
// same fault on the page's side).
async function loadComponents() {
  const body = $('components');
  const names = $('component-names');
  let index;
  try {
    index = await ask('/v1/index.json');
  } catch (err) {
    empty(body, `the index: ${err.message}`, 7);
    return;
  }
  const components = index.components || [];
  if (components.length === 0) {
    empty(body, 'no component is published', 7);
    names.replaceChildren();
    return;
  }
  names.replaceChildren(
    ...components.map((c) => {
      const o = document.createElement('option');
      o.value = c.name;
      return o;
    }),
  );
  const rows = document.createDocumentFragment();
  for (const c of components) {
    // stores[i] names the store that holds versions[i], 005 prd
    // section 3. A registry that predates the field answers none, and
    // the column is blank, not wrong.
    const stores = c.stores || [];
    for (const [i, version] of c.versions.entries()) {
      const row = rows.appendChild(document.createElement('tr'));
      cell(row, c.name);
      cell(row, version, 'num');
      cell(row, stores[i] || '');
      const draws = cell(row, '…');
      const keys = cell(row, '…');
      const api = cell(row, '…', 'num');
      const show = row.insertCell().appendChild(document.createElement('button'));
      show.type = 'button';
      show.className = 'quiet';
      show.textContent = 'show';
      show.addEventListener('click', () => showManifest(c.name, version));
      // The manifest fills the three cells in, so the row's place is
      // taken before the answer arrives and nothing moves after it.
      manifestOf(c.name, version).then(
        (m) => {
          draws.textContent = (m.renders || []).map(typeText).join(', ') || '—';
          keys.textContent = (m.keys || []).join(', ') || '—';
          api.textContent = m.api;
        },
        (err) => {
          draws.textContent = err.message;
        },
      );
    }
  }
  body.replaceChildren(rows);
}

// manifestOf reads one version's manifest.json, on the member route.
const manifestOf = (name, version) =>
  ask(`/v1/c/${encodeURIComponent(name)}/${encodeURIComponent(version)}/manifest.json`);

// showManifest prints one manifest under the table.
async function showManifest(name, version) {
  const out = $('manifest');
  out.textContent = `${name} ${version}: reading…`;
  try {
    out.textContent = JSON.stringify(await manifestOf(name, version), null, 2);
  } catch (err) {
    out.textContent = `${name} ${version}: ${err.message}`;
  }
}

// ---- the bindings ---------------------------------------------------

async function loadBindings() {
  const body = $('bindings');
  let bindings;
  try {
    bindings = await ask('/v1/bindings.json');
  } catch (err) {
    empty(body, `the bindings: ${err.message}`, 5);
    return;
  }
  if (bindings.length === 0) {
    empty(body, 'no key is bound; every type draws the generic way', 5);
    return;
  }
  const rows = document.createDocumentFragment();
  for (const b of bindings) {
    const { cls, value } = selectorOf(b.selector);
    const key = keyText(cls, value, typeText(b.typeName));
    const row = rows.appendChild(document.createElement('tr'));
    cell(row, key, 'num');
    cell(row, cls);
    cell(row, b.component);
    cell(row, b.versionRange, 'num');
    const drop = row.insertCell().appendChild(document.createElement('button'));
    drop.type = 'button';
    drop.className = 'quiet';
    drop.textContent = 'unbind';
    drop.addEventListener('click', () => unbind(key, drop));
  }
  body.replaceChildren(rows);
}

// unbind removes one key. The button is disabled while the call is in
// flight, and keeps its place either way.
async function unbind(key, button) {
  button.disabled = true;
  // The gesture is written where the page acts, 004 prd section 6.4.
  // The page knows the key; a gesture read back off a DOM event would
  // be a guess.
  fb.gesture('unbind', { key });
  theStatus(`unbinding ${key}…`);
  try {
    await ask(`/v1/bind?key=${encodeURIComponent(key)}`, { method: 'DELETE' });
    theStatus(`unbound ${key}`, 'good');
    await loadBindings();
  } catch (err) {
    theStatus(`unbinding ${key}: ${err.message}`, 'bad');
    button.disabled = false;
  }
}

// ---- bind a key -----------------------------------------------------

// bindPreview writes the key the form would bind, in the written form
// of prd section 4, so a person sees the key and not only the fields.
function bindPreview() {
  const cls = $('bind-class').value;
  const value = $('bind-selector').value.trim();
  const type = $('bind-type').value.trim() || '<module>.<decl>';
  $('bind-preview').textContent = keyText(cls, value || `<${cls}>`, type);
}

function bindClassChanged() {
  const cls = $('bind-class').value;
  const selector = $('bind-selector');
  // The bare key has no selector part, so the box is disabled and not
  // hidden: a hidden box would move the two boxes after it.
  selector.disabled = cls === 'everyone';
  selector.required = cls !== 'everyone';
  selector.placeholder = { user: 'dj@wx.io', role: 'analyst', flag: 'beta-map', everyone: '—' }[cls];
  bindPreview();
}

async function bind(event) {
  event.preventDefault();
  const cls = $('bind-class').value;
  const value = $('bind-selector').value.trim();
  let binding;
  try {
    binding = {
      selector: cls === 'everyone' ? { everyone: null } : { [cls]: value },
      typeName: typeName($('bind-type').value.trim()),
      component: $('bind-component').value.trim(),
      versionRange: $('bind-range').value.trim(),
    };
  } catch (err) {
    theStatus(err.message, 'bad');
    return;
  }
  const key = keyText(cls, value, typeText(binding.typeName));
  // The fields the form carried, 004 prd section 6.4.
  fb.gesture('bind', {
    key,
    class: cls,
    selector: value,
    type: typeText(binding.typeName),
    component: binding.component,
    range: binding.versionRange,
  });
  theStatus(`binding ${key}…`);
  try {
    await ask('/v1/bind', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(binding),
    });
    theStatus(`${key} -> ${binding.component}@${binding.versionRange}`, 'good');
    await loadBindings();
  } catch (err) {
    theStatus(`binding ${key}: ${err.message}`, 'bad');
  }
}

// ---- resolve as a reader --------------------------------------------

async function resolve(event) {
  event.preventDefault();
  const body = $('hits');
  const query = new URLSearchParams();
  let types;
  try {
    types = commas($('resolve-types').value).map(typeName);
  } catch (err) {
    theStatus(err.message, 'bad');
    return;
  }
  for (const t of types) {
    query.append('type', typeText(t));
  }
  if ($('resolve-user').value.trim() !== '') {
    query.set('user', $('resolve-user').value.trim());
  }
  for (const role of commas($('resolve-roles').value)) {
    query.append('role', role);
  }
  for (const flag of commas($('resolve-flags').value)) {
    query.append('flag', flag);
  }
  fb.gesture('resolve', {
    types: types.map(typeText).join(', '),
    user: $('resolve-user').value.trim(),
    roles: commas($('resolve-roles').value).join(', '),
    flags: commas($('resolve-flags').value).join(', '),
  });
  theStatus('resolving…');
  let answer;
  try {
    answer = await ask(`/v1/resolve?${query}`);
  } catch (err) {
    theStatus(`resolving: ${err.message}`, 'bad');
    empty(body, err.message, 4);
    return;
  }
  // The resolve stage is marked, 004 prd section 6.3: the key that
  // matched is in the answer and not in the call, so a fetch tap cannot
  // see it. One stage per type, so a type with no hit reads as the
  // failed stage it is.
  fb.resolved({ types }, answer);
  // A miss is not an error (prd section 4), so a type with no hit is a
  // row that says so, and not a refusal.
  const hits = new Map((answer.hits || []).map((h) => [typeText(h.typeName), h]));
  const rows = document.createDocumentFragment();
  for (const t of types) {
    const text = typeText(t);
    const hit = hits.get(text);
    const row = rows.appendChild(document.createElement('tr'));
    cell(row, text);
    if (hit) {
      cell(row, hit.key, 'num');
      cell(row, hit.component);
      cell(row, hit.version, 'num');
    } else {
      const td = cell(row, 'no binding; the page draws it the generic way');
      td.colSpan = 3;
    }
  }
  body.replaceChildren(rows);
  theStatus(`${hits.size} of ${types.length} types have a binding`, 'good');
}

// ---- publish a package ----------------------------------------------

async function publish(event) {
  event.preventDefault();
  const input = $('publish-file');
  const file = input.files[0];
  if (!file) {
    return;
  }
  // The file's name and its size, never its bytes: the tarball is
  // megabytes, and the recorder keeps a digest of it already.
  fb.gesture('publish', { file: file.name, size: file.size });
  theStatus(`publishing ${file.name}…`);
  try {
    const manifest = await ask('/v1/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/gzip' },
      body: file,
    });
    theStatus(`published ${manifest.name} ${manifest.version}; bind a key to it`, 'good');
    input.value = '';
    await loadComponents();
  } catch (err) {
    theStatus(`publishing ${file.name}: ${err.message}`, 'bad');
  }
}

// ---- record feedback ------------------------------------------------

// The control is one button, 004 prd section 9.2: start, then finish.
// `held` says a recording exists — running, or finished and not yet
// sent — so a send that was refused keeps the button at **Finish
// recording** and the next press opens the dialog again with the
// person's words still in it.
let held = false;
// ticker polls the step count while a recording runs.
let ticker = 0;

// COUNT_MS is the gap between two reads of the step count.
//
// **The count is polled and not written where the page acts.** A step
// is written by the fetch tap, by the window's two fault listeners and
// by each mark, so there is no one place the page could update a count
// from; a manifest that answers a second after the click would leave a
// stale number on screen. Half a second is slower than an eye and
// cheaper than a repaint.
const COUNT_MS = 500;

// theCount writes the step count after the button. The span has a fixed
// width in the stylesheet, so a count of four digits moves nothing.
function theCount() {
  const n = fb.steps();
  $('record-count').textContent = held ? `${n} ${n === 1 ? 'step' : 'steps'}` : '';
}

// theButton writes the one label the control carries.
function theButton() {
  $('record').textContent = held ? 'Finish recording' : 'Record feedback';
  theCount();
}

// startRecording turns the tap on and starts the count.
async function startRecording() {
  if (held) {
    return;
  }
  theStatus('reading the registry, to open the recording…');
  try {
    await fb.start();
  } catch (err) {
    theStatus(`the recording did not start: ${err.message}`, 'bad');
    return;
  }
  held = true;
  theButton();
  ticker = window.setInterval(theCount, COUNT_MS);
  // The line is written after the start, so it is the recording's own
  // first step.
  theStatus('recording; press Finish recording, or Alt+Shift+F, when you are done', 'good');
}

// stopRecording ends the recording and puts the control back.
function stopRecording() {
  held = false;
  window.clearInterval(ticker);
  ticker = 0;
  theButton();
}

// recordPressed is the button, and Alt+Shift+F. It is start and finish.
//
// **The dialog opens with the tap still on.** The dialog is modal, so
// the page makes no call while it is up, and **Keep recording** then
// carries on from exactly where it was, with no second start and no
// gap in the clock. The finish itself — the second snapshot and the tap
// off — is the first thing Send does.
async function recordPressed() {
  if (!held) {
    await startRecording();
    return;
  }
  $('feedback-dialog').showModal();
  $('feedback-title').focus();
}

// sendFeedback posts the recording, 004 prd section 9.3.
async function sendFeedback(event) {
  event.preventDefault();
  const send = $('feedback-send');
  send.disabled = true;
  try {
    // The finish reads the registry's state again and takes the tap
    // off. It is a no-op on a second press, which is what a refused
    // send leaves behind.
    await fb.finish();
    window.clearInterval(ticker);
    ticker = 0;
    const value = fb.sending(
      $('feedback-title').value.trim(),
      $('feedback-kind').value,
      $('feedback-said').value,
    );
    let res;
    try {
      res = await fetch('/v1/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(value),
      });
    } catch (err) {
      // The recording is kept, so Send can be pressed again.
      theStatus(`sending the recording: ${err.message}`, 'bad');
      return;
    }
    if (res.status === 201) {
      const saved = await res.json();
      closeDialog(true);
      theStatus(`the report was written to ${saved.name}`, 'good');
      return;
    }
    if (res.status === 404) {
      // No --feedback-dir, so there is no route. The value goes to the
      // browser's downloads and one command renders the report from it.
      download('feedback.json', JSON.stringify(value, null, 2));
      closeDialog(true);
      theStatus(
        'there is no feedback route on this registry; the recording was downloaded as ' +
          'feedback.json, and `uireg feedback render feedback.json` writes the report beside it',
        'bad',
      );
      return;
    }
    // Any other refusal: the recording is kept and the dialog stays
    // up, so the person reads the line and presses Send again.
    const line = (await res.text()).trim();
    theStatus(`sending the recording: ${res.status}: ${line || res.statusText}`, 'bad');
  } finally {
    send.disabled = false;
  }
}

// download writes one file to the browser's downloads, through an
// object URL and an anchor. The URL is revoked straight after: the
// click is synchronous, and the bytes are the browser's by then.
function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

// closeDialog closes the dialog. `done` means the recording is over:
// the form is emptied and the control goes back to **Record
// feedback**. With `done` false the dialog simply goes away and the
// recording carries on, which is **Keep recording** and Escape.
function closeDialog(done) {
  $('feedback-dialog').close();
  if (!done) {
    return;
  }
  $('feedback-form').reset();
  stopRecording();
}

// discard drops the recording, 004 prd section 6.7. A discarded
// recording is not a recording: the module throws its steps away.
function discard() {
  fb.cancel();
  closeDialog(true);
  theStatus('the recording was discarded');
}

// theKey is Alt+Shift+F on the window, 004 prd section 9.2.
//
// `code` and not `key`: with Alt held, a browser answers `key` with
// the character the layout makes, which is not "F" everywhere. The key
// is left alone while a text box has the focus, because the browser's
// own use of it there is not this page's to take.
function theKey(event) {
  if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey) {
    return;
  }
  if (event.code !== 'KeyF') {
    return;
  }
  const el = document.activeElement;
  const tag = el ? el.tagName : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (el && el.isContentEditable)) {
    return;
  }
  event.preventDefault();
  recordPressed();
}

// ---- the page -------------------------------------------------------

$('record').addEventListener('click', recordPressed);
$('feedback-form').addEventListener('submit', sendFeedback);
$('feedback-keep').addEventListener('click', () => closeDialog(false));
$('feedback-discard').addEventListener('click', discard);
// Escape is keep recording: the dialog's own cancel closes it, and the
// recording was never stopped.
$('feedback-dialog').addEventListener('cancel', (event) => {
  event.preventDefault();
  closeDialog(false);
});
window.addEventListener('keydown', theKey);

$('bind-class').addEventListener('change', bindClassChanged);
$('bind-selector').addEventListener('input', bindPreview);
$('bind-type').addEventListener('input', bindPreview);
$('bind-form').addEventListener('submit', bind);
$('resolve-form').addEventListener('submit', resolve);
$('publish-form').addEventListener('submit', publish);

bindClassChanged();
theButton();
await Promise.all([loadComponents(), loadBindings()]);
theStatus('');
