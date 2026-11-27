# The loader proof

**The question.** Does a bare specifier inside a blob module resolve
through the page's import map? The spike's own argument asks it, and
the whole loader depends on the answer. If it is no, the
page must `import()` the registry's URL directly, and it cannot check
the bytes before it runs them.

This directory is a static page. It needs no build, no bundler and no
registry.

## Run it

**There is no task.** The page needs no build, so any static file
server over this directory serves it. Two that need no install:

```sh
python3 -m http.server 8098 --directory .   # or
npx --yes serve --listen 8098 .
```

Then open <http://127.0.0.1:8098/> in a browser. The port is free
beside the registry's 8099, and any other port works as well: the page
reads nothing from the address.

## The parts

| file           | what it is                                                     |
|----------------|----------------------------------------------------------------|
| `index.html`   | the import map, with one bare entry, `proof-shared`            |
| `shared.js`    | the page's one copy of the shared module; the map points at it |
| `component.js` | a one-file module whose only import is the bare specifier      |
| `relative.js`  | the same, with a relative import; it must fail                 |
| `proof.js`     | the page: it fetches, blobs, imports, and compares             |

`proof-shared` is not a path and not a file name. Nothing but the
import map can resolve it, so a load that works proves the map was
consulted.

## A pass

The verdict box is green and reads:

```
PASS — a bare specifier inside a blob module resolves through the
page's import map.
```

All four deciding checks read `PASS`:

1. **the blob module runs.** `import()` of the blob URL resolved.
2. **one copy of the shared module.** The object the blob module saw
   is the same object the page sees, by identity.
3. **the shared module ran once.** `proof-shared` was evaluated one
   time, and both scopes read `1`.
4. **the blob writes what the page reads.** The blob module changed
   the shared module's state twice, and the page reads `2`.

Check 5 is the known limit and does not decide the verdict. It reads
`PASS` when a relative specifier is **refused**, which is what the
research says happens.

## A failure

Check 1 reads `FAIL`, and the console carries one of these:

- `Failed to resolve module specifier "proof-shared"` — the map was
  not consulted. This is the failure PRD section 14.1 names, and it
  moves the decision to a direct `import(url)`.
- `An import map is added after module script load was triggered` —
  the map is in the wrong place in `index.html`. That is a fault in
  this page, not an answer to the question.

Checks 2 to 4 read `FAIL` while check 1 passes when the map resolved
to a **second copy** of `shared.js`. Two URLs for one file are two
copies: a module is identified by its URL, so one file under two URLs
runs twice and holds two sets of state.

## What a failure costs

The runner-up is `import(url)` on the registry's URL. It keeps one
Solid copy, because the map still answers the component's bare
imports, and it gives up the hash check: the browser fetches the
bytes itself, so the page never holds them. PRD section 10.3 is the
path that would change.
