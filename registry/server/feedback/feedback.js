// The feedback reader page of uireg. One module, no build, no
// framework, as the admin page is.
//
// It reads the two report routes of 004 prd section 8.2 —
// `GET /v1/feedback` and `GET /v1/feedback/{name}/{file}` — and adds
// none. Both answer only where `--feedback-dir` was given, which is
// also the only place this page is served.
//
// **This is not a replay, and it cannot become one.** The page's half
// of a recording cannot be run again: a recording names the blobs by
// their digests and never carries them (prd section 4.3), so the
// components the page loaded are not here, and a browser, a cache and
// an import map are not a deterministic engine (prd section 4.5). The
// page re-reads a recording. The server's half — publish, bind and
// unbind against a fresh root — is replayed by a Go test instead.
//
// A click never moves a control. Each table's body is redrawn inside a
// table whose layout is fixed, a cell that holds more is cut, and the
// heading block and the value pane each keep their height while they
// are empty.

const $ = (id) => document.getElementById(id);

// theList is the listing route, and theMember writes one report's own
// file. These two strings are every route this page names.
const theList = '/v1/feedback';
const theMember = (name, file) => `${theList}/${encodeURIComponent(name)}/${file}`;

// open is the report that is open, and picked is the row that is
// chosen in it. The page holds them so that a second choice can put
// the first row back without redrawing the table.
let open = null;
let picked = null;

// ask calls one route and refuses on a status that is not 2xx. The
// registry answers a refusal as plain text, so the body is the message
// to show.
async function ask(path) {
  const res = await fetch(path);
  if (!res.ok) {
    const body = (await res.text()).trim();
    throw new Error(`${res.status}: ${body || res.statusText}`);
  }
  return res.json();
}

// cell makes one table cell.
function cell(row, text, cls) {
  const td = row.insertCell();
  td.textContent = text;
  if (cls) {
    td.className = cls;
  }
  // The cell is cut to the column, so the whole text is the title: a
  // person reads the rest by hovering, and the value pane below holds
  // all of it.
  td.title = text;
  return td;
}

// empty writes one row that spans the table, for a list with nothing
// in it and for a refusal.
function empty(body, text, span) {
  body.replaceChildren();
  const row = body.insertRow();
  const td = row.insertCell();
  td.colSpan = span;
  td.textContent = text;
}

// branch reads one ADL union: the branch's name and its value.
//
// **A void branch is a bare string.** The recorder writes
// `{"bug": null}` and the server stores what the generated encoder
// wrote, which is `"bug"`. Both are read here, so the page draws a
// recording it was handed as well as one it read back.
function branch(u) {
  if (typeof u === 'string') {
    return [u, null];
  }
  if (!u || typeof u !== 'object') {
    return ['', null];
  }
  const name = Object.keys(u)[0];
  return name === undefined ? ['', null] : [name, u[name]];
}

// just reads one ADL Maybe: the value, or null for `nothing`.
function just(m) {
  const [name, value] = branch(m);
  return name === 'just' ? value : null;
}

// typeText prints a TypeName.
const typeText = (t) => `${t.moduleName}.${t.name}`;

// at writes a step's time as m:ss.mmm, as the report does. The three
// parts line up in a column, so two steps compare by eye.
function at(ms) {
  const pad = (n, w) => String(n).padStart(w, '0');
  return `${Math.floor(ms / 60000)}:${pad(Math.floor(ms / 1000) % 60, 2)}.${pad(ms % 1000, 3)}`;
}

// short cuts a digest to its first characters. Two digests differ in
// the first few, and a 64-character cell makes every row long.
const short = (hash) => (hash.length <= 12 ? hash : `${hash.slice(0, 12)}…`);

// when reads an RFC 3339 time into the reader's own locale. A time the
// browser cannot read is shown as it was written.
function when(text) {
  const t = new Date(text);
  return Number.isNaN(t.getTime()) ? text : t.toLocaleString();
}

// ---- one step, in one line ------------------------------------------

// chain is the loader's six stages, in the order they run, prd section
// 4.4. The ADL names the fifth `jsImport`, because `import` is a
// reserved word there; the page writes the word the person knows.
const chain = {
  resolve: 'resolve',
  fetch: 'fetch',
  digest: 'digest',
  blob: 'blob',
  jsImport: 'import',
  render: 'render',
};

// stepLine is one row of the steps table: the step's kind, one line
// about it, and its outcome. It follows the report's own stepLine, so
// the page and report.md say the same thing about one step.
function stepLine(step) {
  const [kind, value] = branch(step.what);
  let line = '';
  let outcome = '—';
  switch (kind) {
    case 'call':
      line = callLine(value);
      outcome = callOutcome(value);
      break;
    case 'stage':
      line = stageLine(value);
      outcome = outcomeLine(value.outcome);
      break;
    case 'gesture':
      line = gestureLine(value);
      break;
    case 'status':
      line = value;
      break;
    case 'fault':
      line = `${value.kind}: ${value.message}`;
      outcome = 'raised';
      break;
    default:
      line = 'a branch this page does not know';
      break;
  }
  if (step.note) {
    line = `${line} — ${step.note}`;
  }
  return { kind: kind || 'step', line, outcome };
}

// callLine is one call, in one line: the method, the path, and what
// crossed on the way out where it is a value.
function callLine(call) {
  const line = `${call.method} ${call.path}`;
  const [kind, value] = branch(call.sent);
  if (kind === 'ask') {
    return `${line}, asking ${(value.types || []).map(typeText).join(' ')}`;
  }
  if (kind === 'bind') {
    return `${line}, ${bindingKey(value)} to ${value.component}@${value.versionRange}`;
  }
  if (kind === 'publish') {
    return `${line}, ${value.size} bytes, ${short(value.sha256)}`;
  }
  return line;
}

// callOutcome is a call's answer in one cell.
function callOutcome(call) {
  const [kind, value] = branch(call.got);
  if (kind === 'refused') {
    return `${call.status} refused: ${value}`;
  }
  if (kind === 'failed') {
    return `failed: ${value}`;
  }
  return call.status === 0 ? '—' : String(call.status);
}

// callBad answers whether a call is marked: the status is not 2xx, the
// route refused, or the call did not complete.
function callBad(call) {
  const [kind] = branch(call.got);
  if (kind === 'refused' || kind === 'failed') {
    return true;
  }
  return call.status !== 0 && (call.status < 200 || call.status >= 300);
}

// bindingKey writes a binding's key: the selector's class and value,
// then the type.
function bindingKey(b) {
  const [cls, value] = branch(b.selector);
  const type = typeText(b.typeName);
  return cls === 'everyone' ? type : `${cls}:${value}/${type}`;
}

// stageLine is one stage, in one line: the stage, what it was drawing,
// and what it was working on.
function stageLine(stage) {
  const [which] = branch(stage.which);
  const parts = [chain[which] || which || 'stage', mountKey(stage)];
  if (stage.component) {
    parts.push(`${stage.component} ${stage.version}`);
  }
  if (stage.target) {
    parts.push(stage.target);
  }
  return parts.join(', ');
}

// mountKey is what a stage was drawing: the type, the component, or
// the page itself.
function mountKey(stage) {
  const type = just(stage.typeName);
  if (type) {
    return typeText(type);
  }
  return stage.component || 'the page';
}

// outcomeLine is one stage's outcome in one cell.
function outcomeLine(outcome) {
  const [kind, value] = branch(outcome);
  if (kind === 'failed') {
    return `failed: ${value}`;
  }
  if (kind === 'mismatch') {
    return `mismatch: the manifest said ${short(value.wanted)}, the bytes are ${short(value.got)}`;
  }
  return 'ok';
}

// gestureLine is one gesture: the page's own word for the control, and
// the fields the control carried.
function gestureLine(gesture) {
  const fields = gesture.fields || [];
  if (fields.length === 0) {
    return gesture.name;
  }
  return `${gesture.name}: ${fields.map((f) => `${f.key}=${f.value}`).join(', ')}`;
}

// stepBad answers whether a step is marked in the bad colour: a stage
// that did not work, a call that was refused or did not answer, and a
// fault.
function stepBad(step) {
  const [kind, value] = branch(step.what);
  if (kind === 'stage') {
    const [outcome] = branch(value.outcome);
    return outcome !== 'ok';
  }
  if (kind === 'call') {
    return callBad(value);
  }
  return kind === 'fault';
}

// ---- the reports -----------------------------------------------------

// loadReports reads the listing and draws one row per report, newest
// first, which is the order the route answers in.
async function loadReports() {
  const body = $('reports');
  let listing;
  try {
    listing = await ask(theList);
  } catch (err) {
    empty(body, `the reports: ${err.message}`, 4);
    return;
  }
  const reports = listing.reports || [];
  if (reports.length === 0) {
    empty(body, 'no report has been written yet', 4);
    return;
  }
  const rows = document.createDocumentFragment();
  for (const report of reports) {
    const row = rows.appendChild(document.createElement('tr'));
    cell(row, when(report.recorded), 'num');
    cell(row, report.title || '—');
    cell(row, report.kind);
    // A link, and its href is the report's own fragment. So the open
    // report is in the address bar, a reload opens the same one, and a
    // person can send the address to somebody else.
    const link = row.insertCell().appendChild(document.createElement('a'));
    link.className = 'open';
    link.href = `#${encodeURIComponent(report.name)}`;
    link.textContent = 'open';
  }
  body.replaceChildren(rows);
}

// ---- one report ------------------------------------------------------

// openReport reads one report's feedback.json and draws it: the
// heading, the gap lines, the link to report.md, and the steps.
async function openReport(name) {
  const body = $('steps');
  $('report-md').href = theMember(name, 'report.md');
  empty(body, 'reading…', 4);
  let recording;
  try {
    recording = await ask(theMember(name, 'feedback.json'));
  } catch (err) {
    heading(null);
    empty(body, `${name}: ${err.message}`, 4);
    return;
  }
  open = recording;
  heading(recording);
  drawSteps(recording.steps || []);
}

// heading writes the recording's own facts above the table: the title,
// the kind, when it was made, which page it was made on, the browser,
// the person's words, and the gap lines where there are any.
function heading(recording) {
  const text = (id, value) => {
    $(id).textContent = value;
    $(id).title = value;
  };
  if (!recording) {
    for (const id of ['h-title', 'h-kind', 'h-when', 'h-page', 'h-browser']) {
      text(id, '—');
    }
    $('h-said').textContent = '';
    $('h-gaps').replaceChildren();
    return;
  }
  const where = recording.where || {};
  const [kind] = branch(recording.kind);
  text('h-title', recording.title || '—');
  text('h-kind', kind || '—');
  text('h-when', when(recording.recorded));
  text('h-page', `${where.page || '—'} — ${where.url || ''}`);
  text('h-browser', `${where.userAgent || '—'}, ${where.width}×${where.height}`);
  $('h-said').textContent = recording.said || '';
  // The gap lines say what the recording is missing: a read that
  // failed, a cap that was reached. They are drawn where there are
  // any, and the list is empty where there are none.
  const gaps = recording.gaps || [];
  $('h-gaps').replaceChildren(
    ...gaps.map((line) => {
      const li = document.createElement('li');
      li.textContent = line;
      return li;
    }),
  );
}

// drawSteps draws the steps table. Each row carries its step's index,
// so choosing a row reads the value out of the open recording and
// nothing is held twice.
function drawSteps(steps) {
  const body = $('steps');
  picked = null;
  $('value').textContent = 'Choose a step to read its value here.';
  if (steps.length === 0) {
    empty(body, 'the recording holds no step', 4);
    return;
  }
  const rows = document.createDocumentFragment();
  steps.forEach((step, i) => {
    const line = stepLine(step);
    const row = rows.appendChild(document.createElement('tr'));
    row.className = 'step';
    cell(row, at(step.at), 'num');
    cell(row, line.kind);
    cell(row, line.line, stepBad(step) ? 'bad' : '');
    cell(row, line.outcome, stepBad(step) ? 'bad' : '');
    row.addEventListener('click', () => pick(row, i));
  });
  body.replaceChildren(rows);
}

// pick shows one step's whole value as formatted JSON. The pane keeps
// its height, so the table above it does not move.
function pick(row, i) {
  if (picked) {
    picked.classList.remove('pick');
  }
  picked = row;
  row.classList.add('pick');
  const steps = (open && open.steps) || [];
  $('value').textContent = JSON.stringify(steps[i], null, 2);
}

// ---- the address bar -------------------------------------------------

// fromHash opens the report the address names, and clears the panel
// where it names none. The listing's links write the hash, so this is
// the one place a report is opened.
function fromHash() {
  const name = decodeURIComponent(location.hash.replace(/^#/, ''));
  if (name === '') {
    open = null;
    heading(null);
    $('report-md').href = theList;
    empty($('steps'), 'no report is open', 4);
    $('value').textContent = 'Choose a step to read its value here.';
    return;
  }
  openReport(name);
}

window.addEventListener('hashchange', fromHash);

loadReports().then(fromHash);
