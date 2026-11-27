# The wasm registry proof

**The question.** Does the registry, compiled to WebAssembly, serve a
page with no registry behind it — the slots fed as data, the local
slot in the page's own storage, the digests checked on every byte?
[docs/features/009-wasm-registry/prd.md](../docs/features/009-wasm-registry/prd.md)
is the argument, and this page is phase 4's proof.

This directory is a static page, beside [proof/](../proof/), the
loader proof. It needs no build step of its own and no bundler, but it
does need the built module: `dist/` here is staged, not committed.

## Run it

```sh
task wasm:proof
```

stages `dist/`: the module, the Go runtime's glue, this feature's
glue, one bundled archive packed from `go/registry`'s fixture with its
bindings beside it, and a tampered copy of the same archive. Then any
static file server over this directory serves it — wasm needs http,
not `file://`:

```sh
python3 -m http.server 8098 --directory .   # or
npx --yes serve --listen 8098 .
```

Then open <http://127.0.0.1:8098/>. The port is free beside the
registry's 8099.

## The parts

| file            | what it is                                               |
|-----------------|----------------------------------------------------------|
| `index.html`    | the page: the fences, the checks, the three inputs       |
| `wasm-proof.js` | the proof: boot, bundle, side-load, upstream, re-hash    |
| `dist/`         | staged by `task wasm:proof`; `.gitignore`'s `dist/` line |

The automated half of the same Done-when runs under Node, against the
same module and the same glue: `task wasm:test:glue`. This page is the
hand pass on top of it.

## A pass

The verdict box is green. Checks 1 to 5 read `PASS` on every load:

1. **the module loads and answers.** The glue instantiated
   `uireg.wasm` and the constructor answered.
2. **the bundled archive lands in the built-in slot.** The index
   names `fixture.widget`, store `built-in`.
3. **a resolve answers it, with an empty base.** There is no URL to
   fill; a loader reads members through `member`.
4. **a member crosses verified.** The page re-hashes the bytes with
   `crypto.subtle` against the manifest's digest — its own check, not
   the module's word.
5. **the tampered archive is refused whole.** One flipped byte in
   `component.js`; the refusal names the member, and the slot keeps
   nothing.

Check 6 is the reload half of the storage story, and it decides only
once storage holds a side-load:

- First visit: it reads `INFO` and says what to do — side-load
  `dist/fixture.widget.tgz` into `local`, then reload.
- After the reload: it reads `PASS` when the feed replayed the
  side-load into the local slot with no add from the page.

The hand pass, whole: each slot on the index (`built-in` from the
bundle, `local` and `dynamic` from the file input), the tampered file
refused — through check 5, and again by side-loading
`dist/fixture.widget-tampered.tgz` by hand — the side-load surviving a
reload, and the upstream line answering against `task serve` on 8099
(its GET routes answer CORS, so the origin split is no bar).

## A failure

- Check 1 fails and the console names a fetch of `dist/uireg.wasm` —
  the staging is missing. Run `task wasm:proof`, then serve this
  directory, not the repository root.
- The upstream line is refused with a network error — nothing serves
  the URL. Start `task serve`, or name the registry you meant.
- Check 6 fails after a reload — the feed did not replay what storage
  holds, which is a defect in the glue, not in this page. The Node
  cases of `task wasm:test:glue` corner it.

## What this page is not

Not a loader: nothing here runs a component, so the blob-URL and
import-map questions stay in [proof/](../proof/). Not a sandbox: the
page says so above its verdict, and README.md's "This is not a
sandbox" holds for every byte the module serves.
