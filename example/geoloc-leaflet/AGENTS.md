# ui_cust_comp.Geoloc.leaflet

**This directory is one custom UI component.** The page fetches it from
a registry at run time, checks its bytes, and runs it from a blob URL.
It is not part of the page's build, and it is not a member of any
other repository's workspace.

`uireg new ui_cust_comp.Geoloc.leaflet` wrote every file here.

The host contract is **api 1**. `src/index.tsx` exports it,
and `uireg.json` declares it. A page that implements another major
refuses this component, and names the major it wanted.

The ADL this component draws is `adl/ui_cust_comp.adl`. Every other file is
at the path the table names. **A cell of the table is fixed text**: a
Markdown table in a repository is aligned by a hook, so a cell that
held a rendered name would be re-aligned after generation, and a
re-generation would then never match the directory again.

| the file                   | what it is                                 |
|----------------------------|--------------------------------------------|
| `src/index.tsx`            | the component: the default export          |
| `src/component.module.css` | its styles, built to `component.css`       |
| `adl/`                     | the ADL that declares the types it draws   |
| `test/component.test.tsx`  | the contract and the view, with no page    |
| `uireg.json`               | the manifest, without the file hashes      |
| `vite.config.ts`           | the build; **read the three rules below**  |
| `package.json`             | the dependencies; **read the three rules** |
| `dist/`                    | the built bundle, which `uireg pack` reads |

## Three rules you must not undo

Each rule answers a failure that is silent. A build that breaks one
still succeeds, and the page breaks later.

**1. `solid-js` is a peer dependency and a dev dependency. It is never
a dependency.** The page holds the one copy of Solid, and its import
map sends this component's bare specifiers to that copy. A second copy
breaks every signal that crosses the boundary: a value changes and
nothing redraws. **The production build does not warn.** So
`package.json` declares the peer, and the build marks the three Solid
names external.

**2. The bundle is one file.** A relative specifier inside a blob
module does not resolve, in any browser. The page runs this component
from a blob URL, so a bundle in two files cannot load its second one.
`vite.config.ts` sets `inlineDynamicImports: true` and
`build.lib` with one entry. Do not add a second entry, and do not turn
code splitting on.

**3. Every asset is a data URL.** A package carries `component.js`,
`component.css` and the `.adl` files, and nothing else, so an image
Vite emits beside them is in no package and the page asks for it in
vain. The host adds the CSS to **its own** document, so a relative
`url()` in it resolves against the page and not against the registry.
A library build inlines every asset already, whatever the limit says,
and `vite.config.ts` sets `assetsInlineLimit: Infinity` so the rule is
written down: a build that leaves `build.lib` still emits no file. Do
not lower it, and do not name a file in `public/`.

A library that finds its own images by reading the loaded CSS needs
more than the setting: a data URL is not a path it can cut a file name
off. Import each image in `src/index.tsx` and give the library the URL
the import answers with.

## The types

`src/index.tsx` imports `@host/adl-ui/model` **for types only**.
Every value this component needs arrives on the `host` argument: the
resolver, the factory, the generic walk `createVEditorFor`,
`mappedVEditor`, `annotationJson`, and the field builders
`stringField`, `numberField` and `boolField`.

**A value import from `@host/adl-ui` is a defect.** That package
imports values from the page's ADL runtime, so a value import puts a
second copy of `declResolver` and `createJsonBinding` in this bundle.
`vite.config.ts` marks the two `@host/adl-ui` entries external as
a safety net; the net is not permission to use the import. A component
that needs something the host does not carry is the reason to raise the
contract's major, and the host's own repository is where that is done.

**`@host/adl-ui` is the host page's import map key.** The page
answers the specifier at run time, so this directory never installs it.
`uireg new --host-package <specifier>` writes another one.

The import is erased at build, and this directory holds no copy of
`@host/adl-ui`, so `tsc` reports the module as missing while
`pnpm build` and `pnpm test` both pass. There is no `typecheck` script
for that reason. An editor shows the import in red until the package is
on the path.

## The commands

```sh
task build     # dist/component.js, one file
task test      # the VEditor contract, with no page
task publish   # pack, post, and bind the bare key for each type
```

`task publish` reads `UIREG_URL`, which `.envrc` sets to
`http://127.0.0.1:8099`. **A version is published once.** Raise
`version` in `uireg.json` before the next publish; a second publish of
a version the registry holds is refused, with the hash it holds.

A new `1.1.0` under an existing `^1.0.0` binding reaches every reader
at the next resolve. A new `2.0.0` reaches nobody until a key is bound
to it.

## What this directory is not

The registry has no auth, and this component runs with the page's full
authority: its cookies, its storage and its session. Publish to a
registry you control, on your own machine.
