// The feedback recorder of uireg. One ES module, no build step, as the
// admin page is. The registry serves it at /feedback/recorder.js, so
// any page of this origin can import it:
//
//   import recorder from '/feedback/recorder.js';
//   const fb = recorder({ page: 'registry' });
//   await fb.start();
//   fb.gesture('bind', { key, component });
//   await fb.finish();
//   const value = fb.sending('the wrong version drew', 'bug', 'I pressed…');
//
// **What it records.** The registry's whole state at the start and at
// the finish; every call the page makes to a /v1/ path of this origin,
// with its method, its path and query, its status, its round trip and
// its typed body either way; the loader's stages, which the page marks
// through resolved, checked and mounted; the gestures the page writes;
// the status lines the page shows; and every `error` and
// `unhandledrejection` the window raises.
//
// **What it never records.** A request header, a response header or a
// cookie. Nothing here reads one, and nothing here may learn to: uireg
// has no auth today, and a tap that carries headers is a tap that leaks
// the token the day one is added. A body is never carried either: a
// publish, a member and anything the branches below do not name become
// a size and a SHA-256. docs/features/004-feedback-recording/prd.md
// section 6.6 is the rule and the table of caps.
//
// **One recording runs per tab.** The tap replaces window.fetch, and
// two taps over one window could not be taken off in order, so start()
// refuses while another recorder of this tab is running. A second tab
// records its own.
//
// The value sending() returns is the ADL JSON of one feedback.Feedback,
// prd section 5: a union branch is `{"<branch>": value}`, a Void branch
// is `{"<branch>": null}`, and a Maybe is `{"just": value}` or
// `{"nothing": null}`. go/server/testdata/recorder-example.json is one
// such value, and a Go test decodes it, which is the one guard that
// this file and the ADL agree.

// ---- the caps -------------------------------------------------------

// MAX_STEPS is the steps one recording holds, prd section 6.6. At the
// cap the recording stops taking steps and writes one gap line.
const MAX_STEPS = 2000;

// MAX_BODY is the bytes of a body that is parsed into a branch. A body
// over it is kept as a Blob — a size and a digest — with a gap line.
const MAX_BODY = 256 * 1024;

// MAX_LINE is the characters of a status line or a refusal.
const MAX_LINE = 4 * 1024;

// MAX_STACK is the characters of a stack.
const MAX_STACK = 8 * 1024;

// WORD32 is the largest Word32 the ADL holds. A time, a status and a
// round trip are each one, so each is clamped.
const WORD32 = 4294967295;

// theRunning is the tab's one recording. The module is loaded once per
// tab, so this is the whole of the "one at a time" rule.
let theRunning = null;

// ---- small helpers --------------------------------------------------

// cut shortens a line to a cap, and says so with an ellipsis. A
// recording that silently drops text teaches a reader the wrong thing.
function cut(text, max) {
  const s = text === null || text === undefined ? '' : String(text);
  return s.length <= max ? s : `${s.slice(0, max - 1)}…`;
}

// word32 clamps a number into the ADL's Word32.
function word32(n) {
  if (!Number.isFinite(n) || n < 0) {
    return 0;
  }
  return Math.min(WORD32, Math.round(n));
}

// typeNameOf splits an ADL scoped name, `ui_cust_comp.Geoloc`, at its
// last dot, as the admin page's own typeName does. It answers null for
// a name that is not <module>.<decl>, because a recorder never refuses:
// a bad name in a query is a gap line, not a thrown error.
function typeNameOf(text) {
  const at = String(text).lastIndexOf('.');
  if (at < 1 || at === String(text).length - 1) {
    return null;
  }
  return { moduleName: String(text).slice(0, at), name: String(text).slice(at + 1) };
}

// just and nothing write a Maybe, prd section 5.
const just = (v) => ({ just: v });
const nothing = () => ({ nothing: null });

// sha256 is the lower-case hex digest of some bytes, as a manifest
// writes one. crypto.subtle is absent on an origin the browser does not
// call secure, so the digest is empty there and the caller writes a gap
// line rather than refusing to record the call.
async function sha256(bytes) {
  if (!globalThis.crypto || !globalThis.crypto.subtle) {
    return '';
  }
  try {
    const sum = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(sum))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return '';
  }
}

// blobOf is the Blob of some bytes: a size and a digest, never the
// bytes themselves (prd section 4.3).
async function blobOf(bytes) {
  return { size: bytes.byteLength, sha256: await sha256(bytes) };
}

// routeOf names the route a method and a path are, so the tap knows
// which branch of Sent and of Got the bodies belong to. The path has no
// query. An unknown path is '', which records as `nothing` out and
// `other` back.
function routeOf(method, path) {
  if (method === 'GET' && path === '/v1/index.json') {
    return 'index';
  }
  if (method === 'GET' && path === '/v1/bindings.json') {
    return 'bindings';
  }
  if (path === '/v1/resolve' && (method === 'GET' || method === 'POST')) {
    return method === 'GET' ? 'resolveGet' : 'resolvePost';
  }
  if (path === '/v1/bind' && (method === 'PUT' || method === 'DELETE')) {
    return method === 'PUT' ? 'bind' : 'unbind';
  }
  if (method === 'POST' && path === '/v1/publish') {
    return 'publish';
  }
  if (method === 'GET' && path.startsWith('/v1/c/')) {
    return path.endsWith('/manifest.json') ? 'manifest' : 'member';
  }
  return '';
}

// askFromQuery reads a GET /v1/resolve query into an Ask, so a resolve
// made either way holds the same typed value (prd section 6.2). The
// query's order inside a class is the priority order, so it is kept.
function askFromQuery(url) {
  const q = url.searchParams;
  const types = [];
  for (const text of q.getAll('type')) {
    const t = typeNameOf(text);
    if (t) {
      types.push(t);
    }
  }
  const user = q.get('user');
  return {
    types,
    user: user ? just(user) : nothing(),
    roles: q.getAll('role'),
    flags: q.getAll('flag'),
  };
}

// bodyFor answers the thing the tap must read to see what crossed on
// the way out, and null where there is nothing to read.
//
// **A Request is cloned here, before the call is made.** The native
// fetch consumes a Request's body, so a clone taken after it would be
// empty. init.body is read as it is: the page still holds it.
function bodyFor(input, init) {
  if (init && init.body !== undefined && init.body !== null) {
    return init.body;
  }
  if (typeof Request !== 'undefined' && input instanceof Request) {
    try {
      return input.clone();
    } catch {
      return null;
    }
  }
  return null;
}

// bodyText reads a body as text, for the two routes whose body is JSON.
async function bodyText(body) {
  if (body === null || body === undefined) {
    return '';
  }
  if (typeof body === 'string') {
    return body;
  }
  if (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams) {
    return body.toString();
  }
  if (typeof Request !== 'undefined' && body instanceof Request) {
    return body.text();
  }
  if (typeof Blob !== 'undefined' && body instanceof Blob) {
    return body.text();
  }
  if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) {
    return new TextDecoder().decode(body);
  }
  return '';
}

// bodyBytes reads a body as bytes, for the publish route, whose body is
// a tarball this recorder hashes and never keeps.
async function bodyBytes(body) {
  if (body === null || body === undefined) {
    return new Uint8Array(0);
  }
  if (typeof body === 'string') {
    return new TextEncoder().encode(body);
  }
  if (typeof Request !== 'undefined' && body instanceof Request) {
    return new Uint8Array(await body.arrayBuffer());
  }
  if (typeof Blob !== 'undefined' && body instanceof Blob) {
    return new Uint8Array(await body.arrayBuffer());
  }
  if (body instanceof ArrayBuffer) {
    return new Uint8Array(body);
  }
  if (ArrayBuffer.isView(body)) {
    return new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
  }
  return new Uint8Array(0);
}

// ---- the recorder ---------------------------------------------------

// recorder builds one recording. `page` is the page's own name, which
// reaches the report as Where.page; `base` is the registry's base as
// the page reaches it, and the empty default is this origin.
export default function recorder({ page = 'page', base = '' } = {}) {
  // running says whether the tap is on. Every writer below is a no-op
  // while it is false, so a page may call a mark at any time.
  let running = false;
  // quiet suppresses the tap while the recorder reads the registry's
  // own state, prd section 6.1. Those reads are the recorder's, not the
  // page's, and a registry of twenty versions would otherwise open
  // every recording with twenty-two calls nobody made.
  let quiet = false;
  // t0 is performance.now() at the start, and wall is the one wall
  // clock the recording carries, prd section 6.5.
  let t0 = 0;
  let wall = '';
  const steps = [];
  const gaps = [];
  // pending holds the record of each call in flight. The tap answers
  // the page as soon as the response arrives and writes the step after
  // it, so finish() waits for these before it sorts.
  const pending = new Set();
  let opening = { components: [], bindings: [] };
  let ending = nothing();
  let where = null;
  // native is the fetch the tap calls through to, bound to the global.
  // previous is the very value window.fetch held when the tap went on,
  // which the finish puts back: another tool may have wrapped fetch
  // before this recorder did, and its wrapper is not ours to take off.
  let native = null;
  let previous = null;
  let onError = null;
  let onRejection = null;
  let capped = false;

  // at is the milliseconds since the start, for the clock of prd
  // section 6.5.
  const at = () => word32(performance.now() - t0);

  // gap writes one line that says where a hole is. The same line is
  // written once: a cap that bites five hundred times is one fact.
  function gap(line) {
    const text = cut(line, MAX_LINE);
    if (!gaps.includes(text)) {
      gaps.push(text);
    }
  }

  // push appends one step, at a time. It is the one place the step cap
  // of prd section 6.6 is enforced.
  function push(when, what) {
    if (!running) {
      return false;
    }
    if (steps.length >= MAX_STEPS) {
      if (!capped) {
        capped = true;
        gap(`the recording reached ${MAX_STEPS} steps; the steps after it are not recorded`);
      }
      return false;
    }
    steps.push({ at: word32(when), what, note: '' });
    return true;
  }

  // url builds one of the registry's own URLs, for the snapshot. With
  // no base it is a path of this origin.
  const url = (path) => (base ? `${String(base).replace(/\/+$/, '')}${path}` : path);

  // read is one of the snapshot's reads. It answers null and writes a
  // gap line where the read failed, so a recording with a hole says
  // where the hole is (prd section 6.1).
  async function read(path, what) {
    try {
      const res = await (native || globalThis.fetch)(url(path));
      if (!res.ok) {
        gap(`${what} could not be read: ${res.status} ${cut((await res.text()).trim(), 200)}`);
        return null;
      }
      return await res.json();
    } catch (err) {
      gap(`${what} could not be read: ${err && err.message ? err.message : String(err)}`);
      return null;
    }
  }

  // snapshot reads the registry's whole state: the index, the bindings
  // and one manifest per version, in parallel (prd section 6.1). The
  // tap is suppressed for the whole of it.
  async function snapshot() {
    quiet = true;
    try {
      const [index, bindings] = await Promise.all([
        read('/v1/index.json', 'the index'),
        read('/v1/bindings.json', 'the bindings'),
      ]);
      const components = [];
      const reads = [];
      for (const c of (index && index.components) || []) {
        const versions = [];
        for (const version of c.versions || []) {
          const held = { version: String(version), manifest: nothing() };
          versions.push(held);
          reads.push(
            read(
              `/v1/c/${encodeURIComponent(c.name)}/${encodeURIComponent(version)}/manifest.json`,
              `the manifest of ${c.name} ${version}`,
            ).then((m) => {
              if (m) {
                held.manifest = just(m);
              }
            }),
          );
        }
        components.push({ name: String(c.name), versions });
      }
      await Promise.all(reads);
      return { components, bindings: bindings || [] };
    } finally {
      quiet = false;
    }
  }

  // sentOf is the typed branch of what crossed on the way out, prd
  // section 6.2. A DELETE /v1/bind carries its key in the query, which
  // the step's path already holds, so it sends nothing.
  async function sentOf(route, body, asked) {
    try {
      if (route === 'bind') {
        return { bind: JSON.parse(await bodyText(body)) };
      }
      if (route === 'resolvePost') {
        return { ask: JSON.parse(await bodyText(body)) };
      }
      if (route === 'resolveGet') {
        return { ask: askFromQuery(asked) };
      }
      if (route === 'publish') {
        // The tarball is megabytes and the registry holds it already,
        // so the step keeps its length and its digest and no byte of it.
        return { publish: await blobOf(await bodyBytes(body)) };
      }
    } catch (err) {
      gap(`the body of ${asked.pathname} was not read: ${err && err.message ? err.message : String(err)}`);
    }
    return { nothing: null };
  }

  // gotOf is the typed branch of what crossed on the way back, by the
  // route and the status, prd section 6.2.
  //
  // A body that is not the JSON of a branch becomes `other`, a Blob of
  // its size and its digest. **A member fetch is such a body**, and the
  // digest it records is the digest of the bytes that arrived, which is
  // what the digest stage of section 6.3 then passes or fails on.
  async function gotOf(route, res, path) {
    let bytes;
    try {
      bytes = new Uint8Array(await res.arrayBuffer());
    } catch (err) {
      gap(`the answer of ${path} was not read: ${err && err.message ? err.message : String(err)}`);
      return { nothing: null };
    }
    if (!(res.status >= 200 && res.status < 300)) {
      // Every route answers a refusal as plain text, prd section 7.2,
      // so the line it wrote is the whole of the record.
      return { refused: cut(new TextDecoder().decode(bytes).trim(), MAX_LINE) };
    }
    if (bytes.byteLength === 0) {
      return { nothing: null };
    }
    const typed = {
      index: 'index',
      bindings: 'bindings',
      resolveGet: 'answer',
      resolvePost: 'answer',
      manifest: 'manifest',
      publish: 'manifest',
    }[route];
    if (!typed) {
      return { other: await blobOf(bytes) };
    }
    if (bytes.byteLength > MAX_BODY) {
      gap(`the answer of ${path} is ${bytes.byteLength} bytes, past the ${MAX_BODY} byte cap; it is kept as a digest`);
      return { other: await blobOf(bytes) };
    }
    let value;
    try {
      value = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      return { other: await blobOf(bytes) };
    }
    if (typed === 'index') {
      // The route answers {"components": [...]}, and the branch is the
      // list itself: a name and its versions, as prd section 5 writes.
      return {
        index: ((value && value.components) || []).map((c) => ({
          name: String(c.name),
          versions: c.versions || [],
        })),
      };
    }
    return { [typed]: value };
  }

  // tap is the fetch this recorder installs. Every call is passed
  // through unchanged; a call to this origin whose path starts /v1/
  // becomes a step.
  //
  // The response is answered to the page the moment it arrives, and the
  // step is written from a clone after it, so the recording costs the
  // page no time. The step's `at` is when the call began (prd 6.5).
  async function tap(input, init) {
    const asked = (() => {
      try {
        if (typeof Request !== 'undefined' && input instanceof Request && init === undefined) {
          return new URL(input.url, location.href);
        }
        return new URL(typeof input === 'string' ? input : String(input && input.url ? input.url : input), location.href);
      } catch {
        return null;
      }
    })();
    const method = (
      (init && init.method) ||
      (typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET') ||
      'GET'
    ).toUpperCase();
    const mine =
      !quiet &&
      running &&
      asked !== null &&
      asked.origin === location.origin &&
      asked.pathname.startsWith('/v1/');
    if (!mine) {
      return native(input, init);
    }
    const began = at();
    const start = performance.now();
    const route = routeOf(method, asked.pathname);
    // The clone is taken now: the native fetch consumes a Request.
    const body = bodyFor(input, init);
    const path = asked.pathname + asked.search;
    let res;
    try {
      res = await native(input, init);
    } catch (err) {
      // The call did not complete. The browser's message is the whole
      // of what there is to say.
      const failed = err && err.message ? err.message : String(err);
      const sent = await sentOf(route, body, asked);
      push(began, {
        call: {
          method,
          path,
          status: 0,
          took: word32(performance.now() - start),
          sent,
          got: { failed: cut(failed, MAX_LINE) },
        },
      });
      throw err;
    }
    const took = word32(performance.now() - start);
    // The page gets the response it asked for, with its body unread;
    // the recorder reads a clone of it.
    const copy = res.clone();
    const record = (async () => {
      const [sent, got] = await Promise.all([sentOf(route, body, asked), gotOf(route, copy, path)]);
      push(began, {
        call: { method, path, status: word32(res.status), took, sent, got },
      });
    })()
      .catch((err) => {
        gap(`a call to ${path} was not recorded: ${err && err.message ? err.message : String(err)}`);
      })
      .finally(() => {
        pending.delete(record);
      });
    pending.add(record);
    return res;
  }

  // stage writes one Stage step, which is the loader's chain of prd
  // section 4.4. Every mark below builds its stages through this one.
  function stage(when, which, typeName, component, version, target, outcome) {
    return push(when, {
      stage: {
        which: { [which]: null },
        typeName: typeName ? just(typeName) : nothing(),
        component: String(component || ''),
        version: String(version || ''),
        target: String(target || ''),
        outcome,
      },
    });
  }

  // ok, failed and mismatch are the three outcomes.
  const ok = () => ({ ok: null });
  const failed = (message) => ({ failed: cut(message, MAX_LINE) });
  const mismatch = (wanted, got) => ({
    mismatch: { wanted: String(wanted || ''), got: String(got || '') },
  });

  // whichFailed names the stage of a mount that an error belongs to.
  //
  // **The page may say, and then the recorder believes it**: an error
  // with a `stage` of 'blob', 'jsImport' or 'render' is that stage's.
  // With no such field the message is read, because a loader throws one
  // error and the recorder has nothing else to go on. The message of a
  // failed import names the import; everything else is the render,
  // which is the last stage and the honest default.
  function whichFailed(error) {
    const named = error && typeof error === 'object' ? error.stage : '';
    if (named === 'blob' || named === 'jsImport' || named === 'render') {
      return named;
    }
    const message = error && error.message ? String(error.message) : String(error);
    if (/import|specifier|module/i.test(message)) {
      return 'jsImport';
    }
    if (/blob|object url/i.test(message)) {
      return 'blob';
    }
    return 'render';
  }

  // ---- what the page tells the recorder -----------------------------

  const api = {
    // start reads the registry's whole state, fills in the Where,
    // installs the tap and listens for the window's faults.
    async start() {
      if (running) {
        return api;
      }
      if (theRunning && theRunning !== api) {
        throw new Error('one recording runs per tab; finish the one that is running');
      }
      theRunning = api;
      running = true;
      t0 = performance.now();
      wall = new Date().toISOString();
      steps.length = 0;
      gaps.length = 0;
      capped = false;
      ending = nothing();
      previous = globalThis.fetch;
      native = previous.bind(globalThis);
      where = {
        page: String(page),
        url: location.href,
        base: String(base || location.origin),
        userAgent: navigator.userAgent,
        width: word32(window.innerWidth),
        height: word32(window.innerHeight),
      };
      opening = await snapshot();
      globalThis.fetch = tap;
      onError = (e) => {
        api.fault('error', e && e.message ? e.message : String(e), e && e.error ? e.error.stack : '');
      };
      onRejection = (e) => {
        const reason = e ? e.reason : null;
        api.fault(
          'unhandledrejection',
          reason && reason.message ? reason.message : String(reason),
          reason && reason.stack ? reason.stack : '',
        );
      };
      window.addEventListener('error', onError);
      window.addEventListener('unhandledrejection', onRejection);
      return api;
    },

    // finish reads the registry's state again, takes the tap off and
    // sorts the steps once, prd sections 6.5 and 6.7.
    async finish() {
      if (!running) {
        return api;
      }
      // A call that is in flight still writes its step: the page is
      // holding the response already.
      await Promise.allSettled([...pending]);
      const after = await snapshot();
      ending = after ? just(after) : nothing();
      api.cancel({ keep: true });
      // A call's `at` is when it began, so the list is in the order the
      // page saw and not the order the answers arrived.
      steps.sort((a, b) => a.at - b.at);
      return api;
    },

    // cancel takes the tap off and stops listening. `keep` is the
    // finish's own call, which keeps the steps; a cancel from the page
    // drops them, because a discarded recording is not a recording.
    cancel({ keep = false } = {}) {
      if (!running) {
        return api;
      }
      running = false;
      // The previous fetch is restored, whatever it was: another tool
      // may have wrapped it before this recorder did, and taking its
      // wrapper off is not this module's business. A page that wrapped
      // fetch after this tap went on keeps its own wrapper, because the
      // value is no longer the tap.
      if (globalThis.fetch === tap) {
        globalThis.fetch = previous;
      }
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
      onError = null;
      onRejection = null;
      theRunning = null;
      if (!keep) {
        steps.length = 0;
        gaps.length = 0;
        ending = nothing();
      }
      return api;
    },

    // sending builds the Feedback value the page posts, prd section 5.
    // `kind` is 'bug', 'idea' or 'question'; anything else is a bug,
    // which is the kind a person who does not choose means.
    sending(title, kind, said) {
      const word = kind === 'idea' || kind === 'question' ? kind : 'bug';
      return {
        format: 1,
        title: String(title || ''),
        kind: { [word]: null },
        recorded: wall || new Date().toISOString(),
        said: String(said || ''),
        where: where || {
          page: String(page),
          url: location.href,
          base: String(base || location.origin),
          userAgent: navigator.userAgent,
          width: word32(window.innerWidth),
          height: word32(window.innerHeight),
        },
        opening,
        steps: steps.map((s) => ({ at: s.at, what: s.what, note: s.note })),
        ending,
        gaps: [...gaps],
      };
    },

    // steps is the count the page shows beside the button.
    steps: () => steps.length,

    // running says whether the tap is on.
    running: () => running,

    // ---- the three marks of prd section 6.3 -------------------------

    // resolved marks the resolve stage, which a fetch tap can see but
    // cannot read the meaning of: the key that matched is the fact, and
    // it is in the answer and not in the call.
    //
    // One stage per type the ask named, so a page that asks for five
    // types and gets three hits has five stages and two of them failed.
    resolved(ask, answer) {
      const when = at();
      const hits = new Map(
        ((answer && answer.hits) || []).map((h) => [`${h.typeName.moduleName}.${h.typeName.name}`, h]),
      );
      for (const t of (ask && ask.types) || []) {
        const hit = hits.get(`${t.moduleName}.${t.name}`);
        stage(
          when,
          'resolve',
          t,
          hit ? hit.component : '',
          hit ? hit.version : '',
          hit ? hit.key : '',
          // A miss is not an error of the registry's, and it is a
          // failure of this stage: the page draws nothing from it.
          hit ? ok() : failed(`no binding for ${t.moduleName}.${t.name}`),
        );
      }
      return api;
    },

    // checked marks the fetch and the digest stages of one member.
    // `ref` is the manifest's FileRef, `url` the member's URL, `wanted`
    // the digest the manifest states and `got` the digest of the bytes.
    //
    // An empty `got` means no bytes arrived, so the fetch failed and
    // there is nothing to compare: the digest stage is not written.
    checked(ref, url, wanted, got) {
      const when = at();
      const target = String(url || (ref && ref.path) || '');
      const want = String(wanted || (ref && ref.sha256) || '');
      if (!got) {
        stage(when, 'fetch', null, '', '', target, failed(`no bytes arrived from ${target}`));
        return api;
      }
      stage(when, 'fetch', null, '', '', target, ok());
      stage(
        when,
        'digest',
        null,
        '',
        '',
        target,
        want && want !== String(got) ? mismatch(want, got) : ok(),
      );
      return api;
    },

    // mounted marks the blob, the import and the render stages of one
    // component, and stops at the first that failed.
    //
    // `error` is what the mount threw, or nothing where it drew. The
    // stage the error belongs to is the page's to say, through an
    // error with a `stage` field; [whichFailed] holds the rule and the
    // default for an error that says nothing.
    mounted(typeName, component, version, error) {
      const when = at();
      const chain = ['blob', 'jsImport', 'render'];
      const stops = error ? whichFailed(error) : '';
      const message = error && error.message ? String(error.message) : String(error);
      for (const which of chain) {
        if (stops === which) {
          stage(when, which, typeName, component, version, '', failed(message));
          return api;
        }
        stage(when, which, typeName, component, version, '', ok());
      }
      return api;
    },

    // ---- the gesture, the status line and the fault -----------------

    // gesture is one line the page writes where it acts, prd section
    // 6.4. `fields` is an object of the control's own values, or a list
    // of {key, value} already.
    gesture(name, fields) {
      const out = [];
      if (Array.isArray(fields)) {
        for (const f of fields) {
          out.push({ key: String(f.key), value: String(f.value === undefined ? '' : f.value) });
        }
      } else {
        for (const [key, value] of Object.entries(fields || {})) {
          out.push({ key: String(key), value: String(value === undefined ? '' : value) });
        }
      }
      push(at(), { gesture: { name: String(name), fields: out } });
      return api;
    },

    // status records the one line the page showed, in its own words.
    status(line) {
      push(at(), { status: cut(line, MAX_LINE) });
      return api;
    },

    // fault records one error the browser raised. The window's two
    // listeners call it, and a page may call it where it catches one
    // itself.
    fault(kind, message, stack) {
      push(at(), {
        fault: {
          kind: String(kind),
          message: cut(message, MAX_LINE),
          stack: cut(stack || '', MAX_STACK),
        },
      });
      return api;
    },

    // note puts a word on the step that was recorded last, which is the
    // Step.note of prd section 5. With no step there is nothing to put
    // it on, and it answers false.
    note(text) {
      if (steps.length === 0) {
        return false;
      }
      steps[steps.length - 1].note = cut(text, MAX_LINE);
      return true;
    },
  };

  return api;
}
