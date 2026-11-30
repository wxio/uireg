# uireg

**This repository is `uireg`: one Go binary that publishes a
component once per version, binds a scope key to a version, and
answers a page's resolve.** It began as a spike, and this page is the
findings that spike produced. The question it asked: can a page draw a
form with a component it fetches from a service it was told about by
URL? A page that draws a form from an ADL type at run time asks a
`CustomRegistry` before every recursion, and that registry was a table
in the page's own source. `uireg` replaces the table with a service.
[`docs/features/000-meta/prd-origin.md`](docs/features/000-meta/prd-origin.md)
records where the code came from.

**All six findings are in.** "The six findings" below answers each
question of PRD section 14, and "What it would cost to take further"
ends the page.

**The PRD this page cites is not in this repository.** The code began
as a spike in a private host repository, and its argument and its
checklist stay there;
[`docs/features/000-meta/prd-origin.md`](docs/features/000-meta/prd-origin.md)
says so. A citation below names a section of that PRD, and this page
restates every fact it depends on. **Read "This is not a sandbox"
below before you run anything**: a component runs with the page's full
authority, the service has no auth, and this is not a sandbox.

The spike has three parts:

| part            | what it is                                      |
|-----------------|-------------------------------------------------|
| `registry/`     | the registry as a library, and the wasm build   |
| `cmd/`          | the CLI and the three services                  |
| `adl/uireg.adl` | the protocol, generated to Go and to TypeScript |
| `web/`          | the page half: the runtime, adl-ui, two pages   |

**The Go module sits at the repository root, with a `go.work` of its
own, so it is outside any host repository's workspace.**
`go test ./...` at the root is its whole check. The page half is `web/`, a pnpm workspace of its own:
`adl-runtime`, the generated ADL runtime; `adl-ui`, the library that
draws a form from a type; `playground`, the page that shows the two;
and `ide`, the builder page of feature 010, which `uireg-ide`
serves. `task web:typecheck` and `task web:test` are its checks. The
page that first showed the two was a host repository's testing
ground, which retired on 2026-11-27; the playground, feature 008,
takes its place, and `uireg-playground` serves it.

## This is not a sandbox

**A component runs with the page's full authority, and the service has
no auth.** Read this before you run anything below. PRD section 13
lists eight holes, one by one, and says what would close each; **none
of the closures is in this spike.**

| the hole                          | what it lets somebody do                         |
|-----------------------------------|--------------------------------------------------|
| 13.1 publish and bind, no auth    | publish a `1.0.1` under a `^1.0.0` binding       |
| 13.2 a component runs as the page | read the DOM, storage, cookies and the form      |
| 13.3 one shared runtime           | patch `createSignal` for every other component   |
| 13.4 one origin with the explorer | sit beside the explorer's storage and session    |
| 13.5 the keys are claims          | ask as anyone, and target one named person       |
| 13.6 the supply chain             | ship opaque bytes, with a hash they wrote        |
| 13.7 the input handling           | send a traversal, a bomb or an unbounded body    |
| 13.8 one link is enough           | `?registry=https://evil.example/`, and 13.2 runs |

**Two of the eight are reduced, and neither is closed.** `serve`
refuses an address that is not loopback unless
`--insecure-anyone-may-publish` is given, so the default exposure of
13.1 is one machine; and `publish` and `bind` answer no CORS header, so
a hostile page in another tab cannot make the browser publish for it,
which stops no program. 13.7 is the one item the spike does answer in
full: "The input handling" below is a refusal per fault.

**`--feedback-dir` opens a write surface, and it is off by default.**
Give it, and anyone who reaches the port may write a feedback report
into that directory; give `--insecure-anyone-may-publish` with it, and
that is anyone on the network. With no flag there is no feedback route
at all, so a build that does not ask for feedback has no such surface.
Nothing from a request is ever a path, the body is capped at 8 MB
before it is parsed, and the recorder reads no request header and no
cookie, so a report carries no credential. "Feedback, recorded on the
page" below is the feature.

**`uireg-ide` builds and runs unreviewed code, and that is its
purpose.** The IDE service of feature 010 restates the holes at its
own altitude —
[`docs/features/010-ide-mcp/prd.md`](docs/features/010-ide-mcp/prd.md)
section 4 — and each line holds here:

- **The service builds and runs what a caller sends.** The preview is
  the point, and it is not a sandbox.
- **The preview runs on the IDE's origin.** A previewed component
  reaches the IDE's own surface — the drafts, the build route — and
  not the registry's publish route directly; release crosses only
  through the service's client, behind the separate operation.
- **The agent's input is attacker content.** Forked sources, shared
  drafts and registry descriptions all enter the agent's context. The
  iterate/release split is the one mitigation the service owns:
  `POST /v1/drafts/{id}/release` answers 403 unless the service runs
  with `--allow-release`, and the page's publish door does not read
  the flag.
- **An MCP endpoint is a new caller for a no-auth service.** The
  loopback refusal is the whole of the defence, as everywhere:
  `uireg-ide` refuses a non-loopback address unless
  `--insecure-anyone-may-publish` is given, same name, same warning.


## Run it

`Taskfile.yml` beside this page holds every command. A host
repository that nests this directory includes the same file under a
prefix, so `task serve` there reads `task <prefix>:serve`.

```sh
task generate   # registry/adl/uireg, from adl/uireg.adl
task test       # go test ./... and go vet ./... at the root
task build      # the uireg binary, into bin/
task new        # a component's directory, with the host package set
task components # the bundled components, into components/
task serve      # one registry, on 127.0.0.1:8099 over .registry/
task example    # example/geoloc: build, test, publish, bind
task example:beta  # example/geoloc-leaflet: 2.0.1, on flag:beta-map
```

The loader proof has no task: it is a static page with no build.
[`proof/README.md`](proof/README.md) says how to serve it. The wasm
module's own proof page is `proof-wasm/`; `task wasm` builds the
module and `task wasm:proof` stages what that page loads.

`task example` needs `task serve` running in another shell.
"The example" below is what it publishes, and "The upgrade, by a flag"
is what `example:beta` adds.

**A fresh registry is not empty.** `serve` registers the bundled
components of `components/` before it listens, so
`task serve` answers with two of them and the demo page draws a
custom editor with nothing typed. "The bundled components" below is the
directory and the two rules of the seed.

**A host repository may run the registry as a service of its own
stack.** It then stands behind that stack's proxy, its store is a
named volume, and a published version survives a restart. **Anyone who
reaches the service may publish and bind**, which is PRD section 13.1
on a network instead of one machine. The host repository's own pages
say how to start it; `deploy/` here holds the Dockerfile.

## Write a component

One command writes a directory that builds, tests and publishes with no
further setup:

```sh
uireg new ui_cust_comp.Geoloc
```

The name is the component's, as `<module>.<Type>`. `--dir` defaults to
the last part of the name, lower-cased; `--renders` to the name itself,
and a second implementation of one type gives it the type it draws.
`registry/scaffold/templates/` holds the sixteen files, and
PRD section 8 lists each.

**Three of the files carry a rule a person must not undo.** Each rule
answers a failure that no build reports:

| the file         | the rule                                   |
|------------------|--------------------------------------------|
| `package.json`   | `solid-js` is a peer, never a dependency   |
| `vite.config.ts` | one entry, one file, shared names external |
| `AGENTS.md`      | every rule in words, for the next agent    |

- **A second copy of Solid breaks every signal that crosses the
  boundary**, and the production build does not warn. So `solid-js` is
  in `peerDependencies` and in `devDependencies`, and never in
  `dependencies`.
- **The bundle is one file.** A relative specifier inside a blob module
  does not resolve, in either browser we ran, so `inlineDynamicImports`
  is set and the build splits nothing. "The loader mechanism" below is
  the proof.
- **Every asset is a data URL.** A package carries `component.js`,
  `component.css` and the `.adl` members, so an image emitted beside
  them is in no package, and the host adds the CSS to its own document.
  `assetsInlineLimit: Infinity` writes that down; "What the second
  component cost" below is the case.
- **`AGENTS.md` says all three in words**, so an agent that edits the
  directory later does not undo them. `CLAUDE.md` beside it is the
  one-line import.

`vite.config.ts` marks **five** names external: the three Solid entries
of the import map, and `@host/adl-ui/model` and
`@host/adl-ui/solid`. The two adl-ui entries are a safety net alone.
A component imports that package **for types only**, so the import is
erased at build and the external never fires; a **value** import from
`@host/adl-ui` is a defect, which `AGENTS.md` names. Every value a
component needs arrives on the `host` argument.

A generated directory is **outside** the host repository's pnpm
workspace: it
carries its own `pnpm-workspace.yaml`, so it stands alone wherever it
sits. It has no `typecheck` script: the spike publishes no copy of
`@host/adl-ui`, so `tsc` reports the type import as missing while
`pnpm build` and `pnpm test` both pass.

**Checked on 2026-11-25.** `uireg new ui_cust_comp.Geoloc --dir
/tmp/geoloc`, then `pnpm install && pnpm build`, writes one
`dist/component.js` of 3.4 kB and one `dist/component.css`. The bundle's
two import lines are `solid-js/web` and `solid-js`, both bare, and it
defines no part of Solid. `pnpm test` is green, seven cases: four over
the contract and three over the view the editor draws.

## The example

`example/geoloc/` is the first real component, and it was **written
through the scaffold**, so the scaffold is tested by use. It draws
`ui_cust_comp.Geoloc` as an SVG graticule with a pin a person drags,
and the two number boxes stay beside it
(PRD section 12.2). It
fetches nothing, so a machine with no route out draws the same map.

Two commands put it in front of a reader:

```sh
task serve     # one shell: the registry, on 127.0.0.1:8099
task example   # another: install, build, test, publish, bind
```

The second ends with the component listed and the bare key bound:

```
ui_cust_comp.Geoloc                  1.0.0
ui_cust_comp.Geoloc                          ui_cust_comp.Geoloc@^1.0.0
```

**The pin and the two boxes are one state.** The state holds the text
of each box, so a half typed number is text and not a value. A drag
sends both numbers in one event; a keystroke in a box moves the pin.
There is no second copy of the coordinates, and no effect that copies
one into the other.

**The boxes do not clamp.** A latitude of 100 is invalid, and
`valueFromState` says which box and what the bound is; it does not
quietly become 90. A drag cannot leave the map, so a drag never makes
an invalid state. While a number is out of range the pin is drawn at
the edge it ran past and the map marks it as off.

### What the scaffold got wrong

PRD section 14.6 asks
what a person edits in a generated directory before the first publish.
Every such edit is a defect in a template. The example changed
**three** files, and each is content a component owns:

| the file                   | why it changed                 |
|----------------------------|--------------------------------|
| `src/index.tsx`            | the map, in place of two boxes |
| `src/component.module.css` | the map's styles               |
| `test/component.test.tsx`  | the map's own cases            |

Two faults in the templates came out of writing it, and both are
fixed:

- **The test template said `render` could not be tested**, and left
  the fifth member of the contract with no case. It can: `createRoot`
  gives the owner and the directory's own `node_modules` holds the dev
  copy of Solid. The template now mounts the editor and reads the DOM,
  so a fresh directory has seven cases, not four. What jsdom cannot do
  is lay anything out, so a gesture that reads a box takes its
  arithmetic from a pure function the component exports, and the test
  gives it the box a browser would have measured.
- **A generated Markdown table cannot hold a rendered name.** The
  table of `AGENTS.md` named the ADL file, and a Markdown table in a
  repository is aligned by a hook, so the committed copy would be
  re-aligned and a re-generation would never match the directory
  again. The path is now a sentence above the table, and every cell of
  the table is fixed text.

Nothing else was edited: `adl/ui_cust_comp.adl` is the type of
PRD section 12.1 as the
template writes it, annotation and all, and `uireg.json`,
`package.json`, `vite.config.ts`, `tsconfig.json`, `Taskfile.yml`,
`flake.nix`, `.envrc`, `.gitignore`, `pnpm-workspace.yaml`,
`README.md`, `CLAUDE.md` and `AGENTS.md` are the generated bytes.

**Checked on 2026-11-25.** `uireg new ui_cust_comp.Geoloc --dir
/tmp/geoloc-regen` against the committed `example/geoloc` differs in
those three files alone, `dist/` aside. `pnpm test` in the example is
green, sixteen cases, five of which mount the map in jsdom.
`task example` against a running `task serve` ends with
the two lines above, and `uireg resolve ui_cust_comp.Geoloc` answers
`ui_cust_comp.Geoloc@1.0.0`, matched on the bare key.

## The upgrade, by a flag

`example/geoloc-leaflet/` is the **second version** of the same map:
`ui_cust_comp.Geoloc.leaflet` 2.0.0, on Leaflet and OpenStreetMap
tiles, with a draggable marker and the same two boxes
(PRD section 12.3). It
draws the same type and answers the same `@CustomRenderer` key, so one
binding chooses between the two and the form changes whole.

**Two commands, then one gesture.**

```sh
task example        # 1.0.0, bound to the bare key: everyone
task example:beta   # 2.0.0, with --no-bind, then one flag key
```

`example:beta` ends with two components and two bindings:

```
ui_cust_comp.Geoloc                  1.0.0
ui_cust_comp.Geoloc.leaflet          2.0.0
ui_cust_comp.Geoloc                          ui_cust_comp.Geoloc@^1.0.0
flag:beta-map/ui_cust_comp.Geoloc            ui_cust_comp.Geoloc.leaflet@^2.0.0
```

**`--no-bind` is the point.** A publish binds the bare key for every
type in `renders`, so without that flag the second version would reach
every reader at once and the fallback would have nothing to fall back
to. A 2.0.0 reaches nobody until a key is bound to it (PRD section 9).

**The gesture is a tick box.** Open the page, pick a type that holds a
`Geoloc`, and tick `beta-map` in the bar:

| the flag | the key the bar shows               | the map it draws  |
|----------|-------------------------------------|-------------------|
| unticked | `ui_cust_comp.Geoloc`               | the SVG graticule |
| ticked   | `flag:beta-map/ui_cust_comp.Geoloc` | the OSM tiles     |

The bar offers the tick box itself: it reads `GET /v1/bindings.json`
and draws one box per flag a binding names, so nobody has to know that
the flag is spelled `beta-map`. Nothing in the registry changes between
the two rows — **one gesture is the whole of PRD section 4 on screen**.

### What the second component cost

**Leaflet is bundled; Solid is not.** No import map answers `leaflet`,
so it is a `dependency` and the build puts it in the one file. The
three Solid names stay external, so the page's one copy still runs the
component.

| the member      | 1.0.0, the SVG map | 2.0.0, Leaflet |
|-----------------|--------------------|----------------|
| `component.js`  | 10,156 B           | 318,695 B      |
| `component.css` | 1,830 B            | 16,520 B       |

Gzipped, that is 4,255 B against 85,738 B: **the tiled map is twenty
times the bytes**. The stylesheet carries Leaflet's three marker
images as data URLs, which is most of its 16 kB.

**Leaflet's stylesheet cannot be a CSS module.** Leaflet writes its own
class names into the DOM, so a hashed name reaches no element.
`src/component.css` is plain and carries `leaflet.css`;
`src/component.module.css` beside it holds the component's own rules,
and `cssCodeSplit: false` makes the two one `component.css`.

**The marker images are data URLs, and had to be.** A package carries
`component.js`, `component.css` and the `.adl` members, so an image
emitted beside them is in no package; and the host adds the CSS to its
**own** document, so a relative `url()` in it is asked of the page's
origin. A library build inlines every asset already — Vite's rule is
"if `build.lib`, inline", before it reads `assetsInlineLimit` — so the
template now sets `assetsInlineLimit: Infinity` to write the rule down
rather than to cause it. Leaflet needed one thing more: it finds its
default marker by reading a URL out of the loaded CSS and cutting the
file name off the end, which a data URL has no end to cut, so
`src/index.tsx` imports the three images and names them in one
`L.Icon`.

**The tiles leave the browser.** Every tile request carries the
person's address and the coordinates they are editing to
`tile.openstreetmap.org`. PRD section 13.2 counts it; the component's
own `README.md` opens with it.

## The CLI

**The CLI is its own deliverable.**
[`docs/features/011-cli/prd.md`](docs/features/011-cli/prd.md) is the
argument: a person who never runs a service still scaffolds, tests
and ships a component with it. Every subcommand that speaks to a
registry speaks `/v1/` through `registry/client` and nothing else, so one
`--registry` points the same commands at `serve`'s local registry, a
deployed `uireg-registry`, or a host's embedded adapter; an import
test, `cmd/uireg/imports_test.go`, refuses a disk dependency. The
deployed services — `uireg-registry` (007), `uireg-playground` (008),
`uireg-ide` (010) — are other binaries and take nothing from the
table below. `serve` stays on board on purpose: it is the registry a
person gets by typing one word, the dev loop's one process.

One binary, `uireg`, with eleven subcommands. PRD section 7 is the
list, and `feedback` arrived with the feedback feature:

| subcommand | what it does                                        |
|------------|-----------------------------------------------------|
| `serve`    | the registry on an address, over a root directory   |
| `new`      | write a component's starting directory              |
| `pack`     | build the tarball from a component directory        |
| `publish`  | pack, then post; binds the bare key unless told not |
| `bind`     | point a key at a component and a range              |
| `unbind`   | remove a key                                        |
| `list`     | the components, or with `--bindings`, the keys      |
| `show`     | one version's manifest                              |
| `fetch`    | unpack one version into a directory                 |
| `resolve`  | ask as the page asks, and print what matched        |
| `feedback` | `feedback render`: a recording into its report      |

```sh
uireg serve --addr 127.0.0.1:8099 --root ./.registry
uireg new ui_cust_comp.Geoloc --dir ./geoloc
uireg publish --dir ./geoloc --registry http://127.0.0.1:8099
uireg bind flag:beta-map/ui_cust_comp.Geoloc ui_cust_comp.Geoloc@^2.0.0
uireg resolve ui_cust_comp.Geoloc --flag beta-map
uireg fetch ui_cust_comp.Geoloc@1.0.0 --dir ./fetched
```

**Every subcommand that speaks to a registry takes `--registry`**, and
reads `UIREG_URL` where the flag is absent; the last source is
`http://127.0.0.1:8099`. `registry/client/` holds that order, and every
subcommand goes through it. `--ca` rides beside it, reading `UIREG_CA`
the same way: the PEM that trusts a self-signed `uireg-registry`,
which landed with feature 007.

**Every subcommand but `serve` and `feedback render` takes `--json`**,
which prints what it did and nothing else, so the programmatic reader
scrapes nothing. The document is the ADL JSON of the protocol type the
command is about:

| subcommand     | what `--json` prints                            |
|----------------|-------------------------------------------------|
| `pack`, `show` | the `Manifest`                                  |
| `fetch`        | the `Manifest` of what it wrote                 |
| `publish`      | `{"manifest": …, "bindings": […]}`              |
| `bind`         | the `Binding`                                   |
| `unbind`       | the `Binding` it removed, or `null`             |
| `list`         | the index; with `--bindings`, `Vector<Binding>` |
| `resolve`      | the `Answer`, as the page is given it           |
| `new`          | the directory and the files it wrote            |

`serve` has no `--json`: it does not end, and it has no one answer to
print. `feedback render` has none either: its one answer is the
Markdown itself. `new` is the one whose document is not a protocol
type — a scaffold writes files, and no ADL type describes a directory.

**A key is written one way.** `bind` and `unbind` take a key in the
four forms of PRD section 4, and `registry/keys/` is the one parser of it.
Either command builds the same key from `--flag`, `--role` or `--user`
with `--type` instead; `--type` defaults to the component's own name,
so `uireg bind ui_cust_comp.Geoloc@^2.0.0 --flag beta-map` is the whole
command.

### Publish it, and upgrade it

```sh
task build && task pack         # dist/component.js, then the .tgz
task publish                    # uireg publish --dir .
```

`uireg publish` packs, posts, and then — unless `--no-bind` — writes
the bare binding for every type in `renders`, with the range
`^<major>.0.0`. So the first publish of a component is one command and
the page sees it. `--dry-run` packs, prints what it would post and
bind, and speaks to no registry.

**An upgrade is a publish, and then either nothing or a bind.**

- A new `1.1.0` under an existing `^1.0.0` binding reaches every reader
  at the next resolve, with no second command.
- A new `2.0.0` reaches nobody until a key is bound to it:
  `uireg bind flag:beta-map/ui_cust_comp.Geoloc
  ui_cust_comp.Geoloc@^2.0.0` gives it to one reader. PRD section 12.3
  is that demo.

**A version is published once.** A second publish of a name and a
version is refused with `409`, and the refusal names the hash the
registry holds, so the publisher can see whether the bytes changed.
Raise `version` in `uireg.json` before the next publish.

**Checked on 2026-11-25**, against `task serve`: `uireg new`,
`pnpm install && pnpm build`, `uireg pack` (2464 bytes, four members),
`uireg publish` (bound `ui_cust_comp.Geoloc -> ui_cust_comp.Geoloc@^1.0.0`),
then `list`, `list --bindings`, `list --json`, `show`, `resolve`,
`bind`, `unbind` and `fetch`. The fetched `component.js`,
`component.css` and `.adl` each `diff` clean against the built bytes.

## The protocol

`adl/uireg.adl` is the one definition. `task generate` writes the Go
output; **never hand-edit it**.

| output                | the generator              |
|-----------------------|----------------------------|
| `registry/adl/uireg/` | `goadlc`, a `go tool` here |

**The TypeScript is the host repository's.** A page that reads this
protocol runs `adlc typescript` over `adl/uireg.adl` in its own
generate task, and keeps its own output. A host may read this
directory; this directory may not read a host, so the task here stops
at the Go half.

The task carries a platform guard. `adlc` has no upstream build for
aarch64-linux, so it prints a one-line skip there and the committed
output stands.

**Three field names differ from PRD section 5.1**, because ADL or Go
refuses the name the PRD wrote:

| the PRD  | the ADL        | why                                   |
|----------|----------------|---------------------------------------|
| `module` | `jsModule`     | `module` is a reserved word in ADL    |
| `type`   | `typeName`     | `type` is a reserved word in ADL      |
| `range`  | `versionRange` | a Go keyword breaks the default below |

The third row is a goadlc fault, not an ADL rule. A field named
`range` with a default makes goadlc write `Default_range_` and call
`Default_range`, so the generated Go does not build.

## The scope keys

`registry/keys/` reads and writes a binding key, the four written forms of
PRD section 4:

```
ui_cust_comp.Geoloc                       the bare key
flag:beta-map/ui_cust_comp.Geoloc         a feature flag
role:analyst/ui_cust_comp.Geoloc          a role
user:dj@wx.io/ui_cust_comp.Geoloc         one person
```

`keys.Order` is the class order, most specific first. The store walks
it and takes the first class that has a binding, so the simpler key is
always the fallback.

## The registry as a library

**The registry is a Go library, and the binary is one caller of it.**
[`docs/features/005-embeddable-library/prd.md`](docs/features/005-embeddable-library/prd.md)
is the argument, built in seven phases. `registry` holds the
`Store` and `Writer` interfaces, the resolution rule — written once,
every store answers `Resolve` through it — and the shared value rules
of the protocol. A host application composes the stores it wants,
mounts the HTTP adapter on its own mux, or calls the operations with
no HTTP at all. Four stores answer the interfaces:

| store    | package             | holds                            |
|----------|---------------------|----------------------------------|
| database | `registry/store`    | the tree under `--root`, on disk |
| built-in | `registry.FSStore`  | an `fs.FS` fixed at build time   |
| dynamic  | `registry.DynStore` | packages handed over at run time |
| upstream | `registry/upstream` | another instance's `/v1/` routes |

**`registry.Resolver` composes them in the host's order.** Per type,
the first store that answers a hit wins, and the store order outranks
the key order: a side-loaded bare binding beats a built-in `user:`
one. A store that errors is skipped, apart, so a down upstream hides
no built-in's answer; the adapter logs the errors and answers the
hits. `GET /v1/index.json` names the store that holds each version,
and the admin page shows the column. Only a store with a `Writer`
takes a publish or a bind, so a publish to a read-only store is
refused by the compiler, not at run time.

**`uireg serve` is one assembly of the library** — the database store,
the adapter, a listener — and `--upstream <url>` is the first composed
one: the database store answers first, the upstream second, reads
only, every member digest-checked before it is served. The other
assemblies are features 007 to 011 of
[`docs/features/README.md`](docs/features/README.md), and the
browser-side store is the wasm module of feature 009, built below.

**The first of those assemblies is built: `uireg-registry`, the
registry as its own service.**
[`docs/features/007-registry-service/prd.md`](docs/features/007-registry-service/prd.md)
is the argument. `cmd` holds the five mains, and `cmd/servecmd`
holds the registry's two assemblies over one set of flags: the
service's are `serve`'s minus `--host-package`, and the tutorial is
not on board.
It serves HTTPS by default, from a pair it generates under
`<root>/tls/` at first start and reuses on restart; `--cert`/`--key`
take a real pair, and `--http` serves plain, for a terminating proxy.
The CLI trusts the generated pair by `--ca` on every registry
subcommand, with `UIREG_CA` where the flag is absent. TLS is privacy
on the wire, not auth: the loopback refusal and
`--insecure-anyone-may-publish` carry over unchanged. The image of
`deploy/` carries both binaries, and its compose file runs both
services; [`deploy/README.md`](deploy/README.md) is the page.

**The second is built too: `uireg-playground`, the playground as its
own service.**
[`docs/features/008-playground/prd.md`](docs/features/008-playground/prd.md)
is the argument. It serves one page, embedded with `go:embed` from
`web/playground`'s build, and nothing else: no `/v1/`, no store, no
write route. The page draws a form from a committed sample AST,
shows the value live, and loads a bound component through the
proof's chain — resolve, fetch, digest, blob, import — with the hash
check kept; the bar names each loaded component with the store that
answered. `--registry` names the `/v1/` base, served to the page at
`/config.json`, and `?registry=` in the page's own URL wins over it.
The service mutates nothing and still carries the warning: a
component the registry binds runs on that origin with the page's
full authority. `task playground:site` builds the page into the
embed directory; a binary built without it answers 503 and a
committed placeholder.

**The third is built too: `uireg.wasm`, the registry as a wasm module
a host page embeds.**
[`docs/features/009-wasm-registry/prd.md`](docs/features/009-wasm-registry/prd.md)
is the argument. `task wasm` compiles `registry/cmd/uireg-wasm` with the
standard toolchain, `GOOS=js GOARCH=wasm`, and places three files in
`registry/cmd/uireg-wasm/dist/`: the module, the Go runtime's `wasm_exec.js`,
and the glue `uireg-wasm.js`. The glue's `createRegistry` answers six
methods — `add`, `remove`, `resolve`, `member`, `index`, `bindings` —
over three fed slots, local, dynamic and built-in, in that fixed
order, with an optional upstream registry as the read-only last slot
and the module's one network call. Every store is fed as data through
`add`, every archive is digest-checked whole before it is kept, and
`member` re-checks before it answers; hand the glue a `Storage` and
side-loads survive a reload under one key. The module touches no DOM,
no storage and no filesystem, and it is still not a sandbox: a
component a page loads from it runs with that page's full authority.
It is 13.4 MB raw and 3.4 MB gzipped, starts in about 150 ms under
Node 24, and answers a warm resolve in 0.4 ms — under half the
service's loopback round trip; PRD section 5 holds the methods. The
tests run under Node: `task wasm:test`, `task wasm:test:glue`, and
`task wasm:test:upstream` against a live registry. `proof-wasm/` is
its proof page, with no registry behind it; `task wasm:proof` stages
what the page loads.

**The fourth is built too: `uireg-ide`, the web IDE and the MCP
server.**
[`docs/features/010-ide-mcp/prd.md`](docs/features/010-ide-mcp/prd.md)
is the argument, and features 001 to 003 carried theirs — the editor
and the build, the builder page, the agent surface — which landed as
its phases. It is the one service that is a client of a registry
rather than a registry: `--registry` names the `/v1/` base its
server-side client publishes to and resolves against, and the page
never asks the registry itself. It serves the builder page from
`web/ide`'s build, embedded as the playground's is, on
127.0.0.1:8101: a CodeMirror editor over a draft's files, a preview
through the standard loader on the IDE's own origin, the manifest as
a form, and the build output. `POST /v1/build` is esbuild in the
binary; a draft is a directory under `--root` (`./drafts`), plain
files in `uireg pack`'s own layout, with a change counter that makes
a racing write visible; the page's publish button walks save, build,
publish through the service's client. The agent surface of 003 rides
the same drafts — errors, render, checks, `/v1/context.json`, the
served rules — and release stands apart:
`POST /v1/drafts/{id}/release` answers 403 unless the service runs
with `--allow-release`. `/mcp` is the same surface as eleven MCP
tools over streamable HTTP, each tool one route's handler called
in-process, so the routes and the tools cannot drift. The service
builds and runs what a caller sends, so the loopback refusal applies,
same flag, same warning; "This is not a sandbox" above carries its
four lines. `task ide:site` builds the page into the embed directory;
a binary built without it answers 503 and a committed placeholder.

## The store

`registry/store/` holds the **database store**: the tree below. It
implements `registry`'s `Store` and `Writer`, speaks no HTTP and
knows no URL. `uireg serve` is the only thing above it, and "The
service" below is that layer.

**A registry is a directory, and a person reads it by hand.** PRD
section 6 is the layout:

```
<root>/
  blobs/sha256/<hh>/<hash>            the bytes, once each
  c/<name>/<version>/manifest.json    the manifest
  c/<name>/<version>/files.json       path -> hash
  bindings.json                       every binding, one list
  index.json                          every component, derived
```

| the file        | what it holds                                  |
|-----------------|------------------------------------------------|
| a blob          | one member's bytes, under their SHA-256        |
| `manifest.json` | the `Manifest` of PRD section 5.1, as ADL JSON |
| `files.json`    | one line per member: the path, and its hash    |
| `bindings.json` | a JSON array of `Binding`, written whole       |
| `index.json`    | the components and their versions, by name     |

Every file is laid out and ends with a newline, so a `cat` and a
`diff` both read. Every one is written through a temporary file and a
rename: a half-written manifest or binding table is worse than a lost
one.

Four rules hold the tree together:

- **A version's directory holds no bytes: it names them.** Two
  versions that share a `component.js` cost one blob and one write.
  `blobs/sha256/<hh>/` is a fan-out on the hash's first two
  characters, so one directory never holds every blob.
- **A blob's name is the hash of its bytes.** The store refuses a
  write whose bytes hash to something else, and checks the bytes
  again on the way out. So a corrupt store is an error and not a
  wrong answer on the page.
- **A version is published once.** A second publish of the same name
  and version is refused, and the refusal names the hash the store
  holds, so the publisher can see whether the bytes are the same ones.
  `POST /v1/publish` answers that refusal with 409.
- **`index.json` is derived.** `Open` rebuilds it from the tree and
  never reads it. Nothing is cached that a restart would not rebuild.

**A member is looked up in `files.json`, never joined onto a path from
a request**, and a component's name is matched against
`^[a-z_][a-z0-9_]*(\.[A-Za-z0-9_]+)*$` before it becomes a directory.
PRD section 13.7 names both.

### The resolution

`Resolve(ask)` answers one `Ask`, through the one rule `registry`
holds. For each type it walks the candidate keys in the order of PRD
section 4 — `user:`, then each role, then each flag, then the bare
key — and takes **the first key that has a binding**. The `Hit` carries the key that matched, so the page reports
what the registry decided and guesses nothing.

Two cases the PRD left open, and the choice the store makes:

- **Two flags are on, and both have a binding.** The ask's own list is
  the priority, as it is for the roles: the first flag in the list
  wins. The page chooses its order; the registry invents none, so the
  answer is reproducible from the request alone. This is PRD section
  14.5's question.
- **A binding whose range matches no published version.** The first
  binding ends the walk, so the type gets no hit and the page draws
  the generic form. The walk does not fall on to a less specific key:
  a reader bound to a version that is absent is not given another
  reader's component. The runner-up — treat such a binding as absent
  — hides the publishing mistake instead.

A version range is a small subset of semver, with no dependency:

| the range | the versions it matches                     |
|-----------|---------------------------------------------|
| `*`       | every version; an empty range reads as this |
| `1.2.3`   | that version alone                          |
| `^1.2.3`  | up to, and not including, `2.0.0`           |
| `~1.2.0`  | up to, and not including, `1.3.0`           |

A version is three numbers, as `1.0.0`. A prerelease and a build
suffix are refused at the publish, and a range the store cannot read
is refused at the bind, so no resolution has to guess.

## The service

`uireg serve` is the one thing above the stores: `registry/server/` reads a
request, calls one method of `registry`'s interfaces, and writes
the answer. It is thin on purpose. The library holds the resolution
rule, the name check and the member lookup, so a route cannot answer
one thing and a command another.

```sh
task serve                                  # 127.0.0.1:8099, over ./registry
curl -s http://127.0.0.1:8099/v1/index.json       # {"components":[]} on a fresh root
curl -s 'http://127.0.0.1:8099/v1/resolve?type=ui_cust_comp.Geoloc'
```

**The port is 8099.** The host repository this project began in takes
8080 to 8093 for its own services, and the loader proof takes 8098, so
8099 is the first free one above them.

**There is no auth, and the service listens on loopback.** Anyone who
reaches the port may publish a component and bind a key, and a binding
is mutable, so an attacker publishes a `1.0.1` under an existing
`^1.0.0` binding and every reader takes it at the next resolve. PRD
section 13.1 is the item. `serve` refuses an address that is not
loopback — `127.0.0.1`, `::1` or `localhost` — and the one way past it
is `--insecure-anyone-may-publish`, whose name is the warning. So the
default exposure is one machine, which is the whole of the defence.

| method and path                     | what it does                      |
|-------------------------------------|-----------------------------------|
| `GET /v1/index.json`                | every component, and its versions |
| `GET /v1/bindings.json`             | every binding                     |
| `POST /v1/resolve`                  | an `Ask`, and an `Answer` back    |
| `GET /v1/resolve?type=…&flag=…`     | the same, for a browser or a curl |
| `GET /v1/c/{name}/{version}/{file}` | a member of a version             |
| `POST /v1/publish`                  | the tarball; `201`, or `409`      |
| `PUT /v1/bind`                      | one `Binding`; `204`              |
| `DELETE /v1/bind?key=…`             | remove one binding; `204`         |
| `GET /`                             | the landing page                  |
| `GET /registry/`                    | the admin page                    |
| `GET /registry/{file}`              | its stylesheet and its module     |
| `GET /tutorial/`                    | the tutorial, built               |
| `GET /feedback/{file}`              | the recorder, and the reader page |
| `POST /v1/feedback`                 | one recording; a report, `201`    |
| `GET /v1/feedback`                  | the reports, newest first         |
| `GET /v1/feedback/{name}/{file}`    | one report's two files            |
| `GET /feedback/`                    | the feedback reader               |

**The last four need `--feedback-dir`**, and without it they do not
exist. "Feedback, recorded on the page" below is the feature.

A request and an answer cross as the **ADL JSON** of their `uireg`
type, through the generated codecs. The one shape that is not on the
wire of PRD section 5.1 is the index, which is the store's own
`index.json`.

Four rules hold the routes:

- **Every `GET`, and `POST /v1/resolve`, answer
  `Access-Control-Allow-Origin: *`.** The page is on another origin.
  `publish` and `bind` answer **no CORS header at all**, and no
  preflight, so a hostile page in another tab cannot make the browser
  publish for it. It does not stop a program; PRD sections 5.2 and
  13.4 hold the split.
- **A member is served with its hash as the `ETag` and a long
  `Cache-Control`**, `public, max-age=31536000, immutable`: a version
  never changes. A resolve answers `no-store`, because a binding
  changes under it, and so do the index and the bindings.
- **`Answer.base` is the URL of the `c/` collection**, with its slash,
  derived from the request. The store leaves the field empty, because
  it does not know the address it is served at, and the page reads a
  member as `<base><component>/<version>/<path>`. **Its scheme comes
  from `X-Forwarded-Proto`** where there is one, because a proxy that
  ends the TLS forwards plain HTTP and a base of the wrong scheme is a
  URL the browser refuses; `--public-url` overrides the whole of it,
  and the compose stack gives it. PRD section 18.4 is the case, and it
  cost a stack that drew no component.
- **Every pattern names its method**, so a `GET` of a publish route is
  a 405 from the mux and no handler reads it.

### One binary, five pages

**`uireg serve` is the whole spike**, unless `--no-pages` is given.
PRD sections 24 and 25 are the design.

| the route    | what it is          | where it comes from             |
|--------------|---------------------|---------------------------------|
| `/`          | the landing page    | `registry/server/landing.html`  |
| `/registry/` | the admin page      | `registry/server/admin/`        |
| `/tutorial/` | the tutorial        | `registry/server/site/tutorial` |
| `/feedback/` | the feedback reader | `registry/server/feedback/`     |

The feedback reader is served only where `--feedback-dir` is given; a
reader with nothing to read is a dead page.

The landing page, the admin page and the feedback reader are
hand-written and committed. The tutorial is **built**, by `task site`,
and embedded by `//go:embed site`:

```sh
task site     # docs/tutorial.md into registry/server/site/tutorial
task build    # the binary, with the site in it
```

**The testing ground retired on 2026-11-27.** A host repository built
a page, and this binary served it at `/adl-ui/` from a directory the
flag `--adl-ui-dir` named. The route, the flag and the landing page's
card are all gone. The playground that takes its place is this
project's own feature 008, built as its own service,
`uireg-playground`; the paragraphs below are the record of what the
route was.

Nothing here renders markdown. `repo-tools artifacts` does, and it
carries its head, its tail and its index as embedded assets, so every
repository that builds the tutorial builds the same bytes.

**A binary built without the site still serves the registry.** The two
built routes then answer **503** with `registry/server/site/placeholder.html`,
which names the task to run. That file is the one committed member of
the directory, and it is also what makes the embed compile on a fresh
checkout: a pattern that matches no file is a build error.

### The admin page

**`uireg serve` serves an admin page at `/registry/`**, unless
`--no-pages` is given. It moved off `/` in phase 15, where the landing
page is now. It is three files in the binary —
`registry/server/admin/index.html`, `admin.css` and `admin.js` — with no
build step and no framework, as `proof/` has none.

| the panel           | what it does                                                |
|---------------------|-------------------------------------------------------------|
| the components      | one row per version: what it draws, its keys, its `api`     |
| the bindings        | one row per key: the class, the component, the range        |
| bind a key          | the four classes, with the written key shown as it is typed |
| resolve as a reader | an `Ask` with a user, roles and flags; the key that matched |
| publish a package   | the `.tgz` that `uireg pack` writes                         |

**No page adds a route, unless `--feedback-dir` is given.** Each reads
the index, the bindings, a version's `manifest.json` and a resolve,
and the admin page writes through `publish` and `bind`, so everything
any of them does a `curl` does. Feedback is the one exception, and the
flag is what makes it an explicit act: with no flag there is no
feedback route, and the rule holds whole. `--no-pages` takes away the
pages and no capability — and it takes away PRD section 13.9 with
them, because no page on the registry's origin then loads a component.

**It may publish because it is same-origin.** `publish` and `bind`
answer no CORS header, so a page of another origin cannot reach them.
This page is the registry's own, so it needs none. The defence that is
left is the listen address, PRD section 13.1.

Two differences from the CLI. The page **binds nothing after a
publish**, where `uireg publish` writes the bare binding for each
`renders` entry; and it reads one manifest per version to fill the
first table, which is one request per row and does not scale past a
small registry.

The page keeps every control in place while a list grows: each list has
a height of its own and scrolls inside it, and the manifest box is
always on the page. A publish, a bind, a resolve and a show were each
measured in Chrome, and no control moved. The host page's rule is
"Controls stay put".

### Feedback, recorded on the page

**A person presses one button, and the registry writes a report an
engineer can act on.**
[`docs/features/004-feedback-recording/prd.md`](docs/features/004-feedback-recording/prd.md)
is the argument, and it was built in eight phases.

The admin page carries the button, **Record feedback**, in the header
beside the status line; `Alt+Shift+F` does the same. While a recording
runs, every call to a `/v1/` route, every stage of the loader, every
gesture, every status line and every error the browser raises becomes
a step, with the registry's whole state at the start and at the
finish. The finish asks for a title, a kind and a few words, and
**Send** posts one typed value, the ADL JSON of a `Feedback`.

A report is a directory, named by the minute and the title, holding
two files:

| the file        | what it is                                   |
|-----------------|----------------------------------------------|
| `feedback.json` | the recording, as the ADL JSON of the module |
| `report.md`     | the Markdown, rendered from that value in Go |

One flag turns the whole of it on:

| the flag               | what the registry does                       |
|------------------------|----------------------------------------------|
| none                   | no route; **Send** downloads `feedback.json` |
| `--feedback-dir <dir>` | the three `/v1/` routes, and the reader page |

`uireg feedback render <feedback.json>` writes `report.md` beside the
file, and `--out -` writes it to standard output; `--force` is the way
past a file that exists. It is the one function the route calls, so a
report rendered from a download and a report the registry wrote are
the same bytes. **`/feedback/recorder.js` is served with the flag and
without it**, so any page of this origin may record and download.

`GET /feedback/` is the reader: the reports newest first, one report
as a table of steps, and the chosen step's value as JSON. It is not a
replay. A blob is named by its path, its size and its SHA-256 and the
bytes are never carried, so a recording says which member is missing
rather than holding a 40 MB report.

**A recording is a test.** `registry/feedback/replay.go` opens a store over
a fresh root, applies a recording's write steps in order, and compares
the result with the state the recording ended with; a publish whose
blob it does not have is skipped and counted.
`docs/features/004-feedback-recording/recordings/unbind-miss.json` is
the one committed recording — a key bound, unbound, and a resolve that
then misses — and `go test ./feedback/...` replays it.

### The bundled components

**A fresh registry holds two components**, and neither is in the
binary. `task components` builds `components/`, one **unpacked
package** per sub-directory, and `serve --components` registers each
one before it listens. PRD section 20 is the design.

```
components/geoloc/
  manifest.json          what configures the component for the registry
  component.js           one ES module
  component.css          the stylesheet
  adl/ui_cust_comp.adl   the types it declares
```

| the component         | version | renders                              | key          |
|-----------------------|---------|--------------------------------------|--------------|
| `ui_cust_comp.Geoloc` | 1.1.0   | `ui_cust_comp.Geoloc`, `demo.Geoloc` | `geoloc`     |
| `ui_date.Date`        | 1.0.0   | `ui_date.Date`, `demo.Date`          | `datepicker` |

Each renders the spike page's own declaration of the same fields,
`demo.Geoloc` and `demo.Date`, beside its own type. So a person opens
`/adl-ui/`, picks `Delivery`, and sees a map and a month with **nothing
typed**. Neither component carries `demo.adl`: the page declares those
types itself, and a second text at one member path is the conflict "The
page half" names.

**Two rules make the seed safe to run on a registry with a history.**

- **It publishes a version the registry does not hold**, and leaves one
  it holds as it is, whatever the bytes in the directory say. A version
  is immutable, and a start-up step is not a person with a `--force`.
- **It binds a key that is free**, and leaves a key that is bound. Move
  `demo.Geoloc` to another component on the admin page, and the next
  restart does not take it back.

So a restart publishes nothing and binds nothing, and the log says so,
line by line. A directory with no `manifest.json` is not a component:
the seed names it and steps over it. A directory whose members do not
hash to what its manifest says is **refused**, and the service still
starts and serves the rest.

The directory is **built, not committed**, and `geoloc-leaflet` is not
in it: that is the upgrade this page demonstrates by hand, and a bundle
that published it would answer the question before it is asked.

### The input handling

PRD section 13.7 lists the ordinary server faults that are in this
service's path. Each is refused in `registry/server/unpack.go`, which phase
5's `uireg fetch` takes as it is, so the guards have one home.

| the fault            | the refusal                                           |
|----------------------|-------------------------------------------------------|
| a path traversal     | a member that is absolute, holds `..` or is not clean |
| a link               | a member that is not a file or a directory            |
| a decompression bomb | a cap on the total, on a member, and on the count     |
| an unbounded body    | `--max-upload`, 8 MB, on the publish                  |
| a path escape        | the member is looked up in `files.json`               |

The caps are on the **decompressed** bytes, and follow from
`--max-upload`: eight times for the whole package, four times for one
member, and 64 members. A gzip of a million zeros is a few kilobytes,
so a cap on the body is not a cap on the tar. A body past
`--max-upload` is a `413`; every other refusal is a `400`, and
**nothing is written** before it: `registry/server/unpack_test.go` asserts
the status and the empty tree in the same case.

## The loader mechanism

**The page fetches a component as bytes, checks them, and runs them
from a blob URL.** PRD section 14.1 asked whether that works at all,
because a component's own imports are bare specifiers and a blob URL
is not a place a browser can resolve a specifier against.

**It works.** `proof/` is the ten-line page that settled it. Serve
that directory with any static file server;
[`proof/README.md`](proof/README.md) says what a pass and a failure
look like.

| browser          | version      | the verdict                   |
|------------------|--------------|-------------------------------|
| Chrome, headless | 156.0.8078.4 | pass, on 2026-11-25           |
| Firefox          | 157.0        | pass, on 2026-11-25           |
| WebKit           | —            | not run: no page on this host |

Four checks decide it, and all four pass in both browsers:

1. `import()` of the blob URL resolves, so the bare specifier inside
   the blob module resolved.
2. The object the blob module holds and the object the page holds are
   **one object**, by identity.
3. The shared module was evaluated **once**. Both scopes read `1`.
4. A write the blob module makes is the value the page reads.

**A relative specifier inside a blob module still fails**, in both
browsers, which the proof records as its fifth check. Chrome says
`Invalid relative url or base scheme isn't hierarchical`; Firefox says
`Error resolving module specifier`. So **a published bundle is one
file**, and the scaffold's `inlineDynamicImports: true` is not a
preference.

### The map has three entries

The demo page's `index.html`, in the host repository, carries an
import map of three bare names, and all three point at one module:

```json
{"imports": {
  "solid-js":       "/adl-ui/assets/host-runtime.js",
  "solid-js/web":   "/adl-ui/assets/host-runtime.js",
  "solid-js/store": "/adl-ui/assets/host-runtime.js"
}}
```

**It is not five.** An earlier draft added `@host/adl-ui/model` and
`@host/adl-ui/solid`. That is wrong: `adl-ui` imports **values**
from the host's own ADL runtime, so a component that imported
`adl-ui` at run time would need the ADL runtime in the map as well, or
it would carry a second `declResolver` and a second
`createJsonBinding`. The contract is the other way round: **a
component imports `adl-ui` for types only, and every value it needs
arrives in `host`** — `createVEditorFor`, the factory, the
`DeclResolver`, `mappedVEditor`, `annotationJson`, and the three
`FieldFns` builders. The host package's `model/host.ts` is the
contract, and PRD section 11.2 is the argument.

Two Solid copies break reactivity, and the production build does not
warn, so the check is a development build:
`globalThis.Solid$$` is `true` and the console says nothing about
"multiple instances of Solid".

### Two rules about the build, and a defect each

The demo page's `vite.config.ts` holds both. Each was a real failure,
not a precaution.

- **`output.entryFileNames` is a function, not a string.** The import
  map must hold a fixed name, so the host runtime cannot carry a
  hash. A string takes the hash off **every** entry, the app's
  included, and a browser then serves a stale page out of its cache.
  The function names the one chunk.
- **`preserveEntrySignatures: 'allow-extension'`.** Vite sets this to
  `false` for an application build, and Rollup then tree-shakes an
  entry's exports down to what the other entries import. The host
  runtime's whole purpose is the exports **nothing in the app
  imports**: a component asks for `createEffect` at run time. Without
  the line the built page answers `The requested module 'solid-js'
  does not provide an export named 'createEffect'`, and the dev
  server does not, so the fault shows up in a build alone.

`src/host/runtime.ts` ends with an explicit re-export of thirteen
names. `solid-js/web` re-exports twelve of them from `solid-js`, and
`solid-js/store` re-exports `DEV`. In ESM each resolves to one
binding, so a browser is content; TypeScript reports an ambiguous
star export (TS2308), and the explicit line settles it. It is the same
binding, not a second copy.

### The import map is written per mode

A static map works in one mode only. The dev server serves source
modules, so a map that names `/adl-ui/assets/host-runtime.js`
resolves to nothing under the host page.s dev server, which is the loop every
person uses. A Vite plugin writes the map for the mode:
`/adl-ui/src/host/runtime.ts` under `dev`, the built name in a build.

The plugin replaces the `<head>` tag itself, with `order: 'post'`. The
browser locks the map at the first resolve, and Vite's dev client is a
module script that Vite injects at the head's start, so a map appended
after it is ignored.

## The page half

**The page is told about a registry by URL, and it loads a component
from it.** The host repository's demo page is that page: the adl-ui
spike's demo, with a bar above its three panes and five files under
its own `src/uireg/`.

| the file                  | what it does                                       |
|---------------------------|----------------------------------------------------|
| `src/uireg/client.ts`     | the routes: `index`, `resolve`, `manifest`, `file` |
| `src/uireg/catalog.ts`    | the index walk, and which types one ask names      |
| `src/uireg/loader.ts`     | fetch, hash, blob, import, check `api`, the cache  |
| `src/uireg/toRegistry.ts` | the loaded modules as a `CustomRegistry`           |
| `src/uireg/settings.ts`   | the four settings, in storage and in the query     |
| `src/RegistryBar.tsx`     | the five controls, and what loaded                 |

`src/uireg/adl/` beside them is generated, by `task generate`.
Never hand-edit it.

### The bar

| control  | what it holds                                        |
|----------|------------------------------------------------------|
| registry | the URL; empty means no registry, and today's page   |
| user     | the id sent as `user`                                |
| roles    | a comma-separated list, in priority order            |
| flags    | a tick box per flag a binding names, and per flag on |
| reload   | drop every loaded module and resolve again           |

Each is held in `localStorage` and each may be set by a query
parameter, so **a walkthrough is a link**:

```
http://localhost:5173/adl-ui/?registry=http://127.0.0.1:8099&flags=beta-map
```

A query parameter wins over the stored value, and is written to
storage as it is read.

**The bar reports what the answer said.** Under the controls, one line
per loaded component: the name, the version, and **the key the
registry matched**, as `Hit.key` holds it. The page resolves nothing
of its own and recomputes nothing, so the line is evidence of the
fallback of "The scope keys" above.

**The controls keep their place.** Every box has a fixed width and the
report is a row of its own, one line high whatever it says. A
component that loads moves no control and pushes no pane down. The
host page's rule is "Controls stay put".

### The order of a compile

1. The URL changes, or reload is pressed: `GET /v1/index.json`, then
   each component's `manifest.json`, then each `.adl` member it names.
2. Those `.adl` texts go into the next compile as **prelude sources**,
   beside `common/ui.adl`, so the person's text can say
   `import ui_cust_comp.Geoloc;` and the type resolves.
3. The person's text compiles as it did before.
4. The page collects the scoped names reachable from the chosen
   declaration, turns each `@CustomRenderer` key in it into the types
   the components with that key draw, and sends **one** `Ask`.
5. For each `Hit`, the module is loaded once per version and kept:
   fetch, SHA-256, blob, `import()`, then the `api` check.
6. A `CustomRegistry` is built over the loaded modules — `byType` per
   `renders`, `byAnnotation` per `keys` — and the editor is derived as
   it was before.

**An `Ask` names types, and not keys.** The protocol has no `keys`
field, so step 4 is where a key becomes a type: a component the index
named, whose `keys` holds a key the declaration carries, puts the
types it draws into the ask. The registry still resolves by type
alone, and the fallback is unchanged.

### The prelude hole

**Step 1 does not scale, and it leaks.** Both faults are open, and
PRD section 10.2 counts them; `src/uireg/catalog.ts` names each one at
the code that has it.

- Fetching every component's ADL to compile one person's text is right
  for five components and wrong for five hundred.
- **Step 1 runs before the resolve of step 4**, so the preludes are not
  scoped by any binding. A component bound to `user:someone-else` still
  puts its ADL into this reader's compile, and its type then appears in
  the picker. **A binding decides what runs. It is not a privacy
  boundary**, which PRD section 13.5 says again.

The fix for both is one change, and it is not in this spike: resolve
first, from the `import` lines in the person's text, and fetch the ADL
of the hits alone.

### Run the page half

```sh
task serve     # one shell: the registry on 127.0.0.1:8099
task example   # another: build, publish and bind example/geoloc
```

Then put `http://127.0.0.1:8099` in the bar, and type a type that uses
the component's:

```adl
module demo {

import ui_cust_comp.Geoloc;

struct Place {
  String name;
  Geoloc where;
};

};
```

Pick `struct Place`, and the `where` field is the map.

## The six findings

PRD section 14 is the list of questions the spike was run to settle.
Each is answered here, in its own paragraph, from what the
implementation measured.

**1. A bare specifier inside a blob module resolves through the page's
import map.** This was the one unknown that could have changed the
design, and the answer is **yes**, in Chrome 156.0.8078.4 and in
Firefox 157.0, on 2026-11-25. Four checks decide it and all four pass
in both browsers: the blob module runs; the page and the blob hold one
object by identity; the shared module was evaluated once; and a write
the blob module makes is the value the page reads. WebKit was not run,
because Playwright's build opens no page on this host, so one browser
engine of three is unanswered. The companion limit is as firm as the
answer: **a relative specifier inside a blob is refused by both
browsers**, so a published bundle is one file, and
`inlineDynamicImports: true` in the scaffold is a requirement and not a
preference.

**2. One Solid copy is achieved, for a hand-written component and for a
published bundle.** The check only means something in a development
build, because the production build does not warn, so it was run
against the host page.s dev server with `globalThis.Solid$$` read as `true`: the
detector is armed, and the console carries no "multiple instances of
Solid" in any run. Reactivity crosses both ways — a `createMemo` made
inside the component reads the state signal the host owns, and the
host's value pane shows what the component's `valueFromState`
returned. The cost of that one copy is that the import map holds three
names and not five: a component imports `@host/adl-ui` for types
only, and every value it needs arrives on `host`, because `adl-ui`
imports values from the ADL runtime and a fourth map entry would drag
that runtime in.

**3. A component is 4 kB or 86 kB gzipped, and the library it carries
decides which.** `component.js` is 10,156 B for the SVG map against
318,695 B for the Leaflet one, and `component.css` 1,830 B against
16,520 B; `gzip -9` of each `dist/` is **4,255 B against 85,738 B**, so
the tiled map is **twenty times** the bytes. The number is gzip and not
brotli, which a server would do better with. Most of the CSS growth is
not CSS: it is Leaflet's three marker images, carried as base64,
because a package has three member kinds and an image emitted beside
them is in no package. **Neither bundle holds a byte of the page's
Solid**, which is the whole point of the import map: a component that
bundled it instead would carry Solid's own bytes **and** break every
signal that crosses the boundary.

**4. From the resolve to the component on screen: 24 ms, or 144 ms the
first time Leaflet loads.** The measure is a `MutationObserver` on the
component's root, from the resolve request to the root entering the
DOM, in Chrome against a loopback registry. 1.0.0 took **24.0** and
**31.7 ms** cold, and **13.7** and **7.3 ms** warm; 2.0.0 took **144.0
ms** cold, and **17.4** and **15.5 ms** warm. The resolve round trip
alone is **2.3 to 3.4 ms** in every run, so the registry is not the
cost. Cold 2.0.0 spends about **104 ms** between the module arriving
and the stylesheet going in — the SHA-256 and the blob import
evaluating 318 kB — which says that the bundle's size is the latency,
and that the hash check is not free on a large one. Two things are
**not** in these numbers: the registry is on loopback, so no real
network is measured, and the map's tiles arrive after the root is in
the DOM, so the reader waits longer than 144 ms for a picture.

**5. The binding table is the right model, and the range per binding is
the part that earns least.** The fallback of PRD section 4 covered
every case the implementation met, and the registry names the key it
matched, so the page reports the decision and guesses nothing. Four
findings qualify that:

- **Two flags, both bound.** The first flag in the ask's list wins, as
  the first role does; one rule covers both classes and the answer is
  reproducible from the request alone. What the page cannot do is
  **state** a priority: a flag turned on goes to the end of the list, so
  the order is the order the tick boxes were ticked. The rule is well
  defined and the priority is incidental.
- **A range per binding is too much for what it earns.** It buys one
  thing — a `1.1.0` under a `^1.0.0` binding reaches every reader with
  no second command — and it costs a failure the page cannot report: a
  binding whose range matches no published version gives no hit, the
  walk stops there, and the reader silently gets the generic form. A
  binding that named a version alone would lose the free upgrade and
  gain a registry that cannot be wrong about a version it holds.
- **The walk stops at the first key that has a binding**, not at the
  first key that resolves. That is deliberate: a reader bound to an
  absent version must not be handed another reader's component. It
  makes the unsatisfiable binding above a silent failure, so the model
  needs a report at the bind, or a mark in `list --bindings`.
- **The model covers resolution and not its opposite.** A binding
  chooses what runs; nothing unloads what ran. A component's stylesheet
  outlives the component on screen, because only `drop()` removes one,
  so a component with global CSS can style the page after it is no
  longer drawn. The fix is a sweep after each resolve, and it is not in
  this spike.

**6. The scaffold got three things wrong, and a committed generated
directory drifts.** PRD section 14.6 counts every edit a person makes
to a generated directory before the first publish as a template defect.
The first example edited **3 of 16** files, and all three are content a
component owns: `src/index.tsx`, `src/component.module.css` and
`test/component.test.tsx`. The second edited **6 and added 1** —
`package.json` for the `leaflet` dependency, `uireg.json` for the
version, `README.md` for the tiles, and `src/component.css` for a
stylesheet that cannot be a CSS module. Three template faults came out
of writing the two, and all three are fixed: the test template said
`render` could not be tested and left the fifth member of the contract
with no case; a generated Markdown table held a rendered name, which
the `md-table-fmt` hook re-aligns, so a re-generation never matches the
directory again; and the templates said nothing about an asset, which a
component with an image needs. **Phase 10 found the drift the other
way.** The third fix reached the templates and not `example/geoloc`, so
its `AGENTS.md` and `vite.config.ts` were two rules behind until a
re-generation and a `diff -rq` caught it. The check costs one command
and nothing runs it. Two gaps are left and neither is a template's
fault: `uireg new` has no `--version`, so a second version edits a
generated `uireg.json`; and a generated directory has no `typecheck`,
because the spike publishes no copy of the contract's types.

## What it would cost to take further

- **A sandbox is a different design, not a setting.** 13.2 and 13.3 are
  the whole of the question: a component is page code, and one shared
  runtime is what makes a signal cross. A cross-origin iframe or a
  worker with a message protocol closes both and costs the VEditor
  contract, which hands Solid nodes across the boundary today. The
  host repository holds the research page on remote UI components;
  its section 6 compares the three boundaries.
- **Auth, then signing.** A bearer token or mTLS on `publish` and
  `bind`, the user and the roles derived from the caller and never from
  the request body, and `bindings.json` off the public routes, is the
  smallest change that makes 13.1 and 13.5 untrue. A signature over the
  manifest, checked before the blob is made, is the next one, and the
  loader's hash check is already the one place it goes.
- **Resolve before compile.** One change closes both faults of "The
  prelude hole": read the `import` lines in the person's text, resolve
  those, and fetch the ADL of the hits alone. It makes the registry
  scale past five components, and it makes a binding scope what a reader
  sees named as well as what runs.
- **Publish the contract's types.** `@host/adl-ui/model` as a package
  gives a generated directory a `typecheck` script and an editor that
  does not show the import in red. It is the spike's main open end for
  anyone who writes a component.
- **Sweep the stylesheets after a resolve**, and raise `api` when the
  host gains a value. Both are small, and the first is a correctness
  fix, not a tidy-up.
- **An annotation on a declaration draws one editor per field.** The
  `keys` half of the contract reaches the component at the wrong depth,
  because the root context of `createVEditorFor` carries no declaration.
  The fix is in the host package's `model/create.ts` and its tests;
  the `renders` half is unaffected.
- **Nothing here is in the explorer, or in the gate.** The loader lives
  in the demo page at `/adl-ui/`, the Go half has its own `go.work`,
  and no scenario drives either. A registry the explorer trusts is
  feature 069's decision, not this spike's.
