// The proof of PRD section 14.1: does a bare specifier inside a blob
// module resolve through the page's import map?
//
// The page holds the only copy of `proof-shared`, behind the import
// map in index.html. This module imports it as the page's own code
// does. Then it fetches component.js as text, makes a blob, imports
// the blob URL, and compares what the blob module saw with what the
// page sees.
//
// A pass needs all four of checks 1 to 4. Check 5 records the known
// limit of a blob module and does not decide the verdict.
//
// README.md beside this file says what a pass and a failure look
// like.

import { shared, evaluations } from 'proof-shared';

/** What each check is called in the report. */
const TITLES = {
  0: 'the proof itself',
  1: 'the blob module runs',
  2: 'one copy of the shared module',
  3: 'the shared module ran once',
  4: 'the blob writes what the page reads',
  5: 'the known limit: a relative specifier',
};

/** One row of the report. */
const checks = [];

function check(name, ok, detail) {
  checks.push({ name, ok, detail });
}

/** Fetch a module's text and run it from a blob URL. */
async function importText(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  const text = await res.text();
  const url = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
  try {
    return await import(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function run() {
  let mod = null;
  try {
    mod = await importText('./component.js');
    check(1, true, 'the blob module loaded, so its bare import resolved');
  } catch (err) {
    check(1, false, `the blob module threw: ${err}`);
  }

  if (mod === null) {
    check(2, false, 'not reached: the blob module did not load');
    check(3, false, 'not reached: the blob module did not load');
    check(4, false, 'not reached: the blob module did not load');
  } else {
    const seen = mod.default.sharedSeen;
    check(
      2,
      seen === shared,
      seen === shared
        ? 'the blob module and the page hold one object'
        : `two objects: the page has ${JSON.stringify(shared)}, the blob ${JSON.stringify(seen)}`,
    );

    const total = globalThis.__proofSharedEvaluations;
    check(
      3,
      total === 1 && evaluations === 1 && mod.default.evaluationsSeen === 1,
      `proof-shared ran ${total} time(s); the page read ${evaluations}, the blob read ${mod.default.evaluationsSeen}`,
    );

    const after = mod.default.bumpTwice();
    check(
      4,
      after === 2 && shared.bumps === 2,
      `the blob bumped to ${after}; the page reads ${shared.bumps}`,
    );
  }

  // The known limit, recorded and not counted. A blob URL is not a
  // hierarchical base, so a relative specifier has nothing to
  // resolve against.
  try {
    await importText('./relative.js');
    check(5, true, 'a relative specifier resolved, which the research says it does not');
  } catch (err) {
    check(5, true, `a relative specifier is refused, as expected: ${err}`);
  }

  report();
}

function report() {
  const decided = checks.filter((c) => c.name !== 5);
  const passed = decided.every((c) => c.ok);
  const list = document.getElementById('checks');
  for (const c of checks) {
    const li = document.createElement('li');
    li.dataset.check = String(c.name);
    li.dataset.ok = c.ok ? 'yes' : 'no';
    li.textContent = `${c.ok ? 'PASS' : 'FAIL'} — ${TITLES[c.name]}: ${c.detail}`;
    list.append(li);
  }
  const verdict = document.getElementById('verdict');
  verdict.dataset.state = passed ? 'pass' : 'fail';
  verdict.textContent = passed
    ? 'PASS — a bare specifier inside a blob module resolves through the page’s import map.'
    : 'FAIL — a bare specifier inside a blob module does not resolve through the page’s import map.';
  document.title = `${passed ? 'PASS' : 'FAIL'} — uireg loader proof`;
  // Playwright reads this, so a run needs no screen.
  globalThis.__uiregProof = {
    passed,
    userAgent: navigator.userAgent,
    checks,
  };
}

run().catch((err) => {
  check(0, false, `the proof itself threw: ${err}`);
  report();
});
