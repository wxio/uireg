# 016-root-module: the module at the root, the commands beside the library

This feature moves the Go module from `go/` to the repository root
and splits its tree in two: **`registry/` is the library**, and
**`cmd/` is the commands**. The module becomes
`github.com/wxio/uireg`, so an import path reads as the directory it
names — `github.com/wxio/uireg/registry` is the registry package,
`github.com/wxio/uireg/cmd/uireg` is the CLI's main — and the awkward
`/go/` segment that the 2026-11-30 rename introduced goes away the
day after it arrived.

Three moves make the shape:

1. **`go/` becomes `registry/`**, and the old `go/registry/*` files
   lift one level, to the new directory's root. The library package
   `registry` is then the module's `registry/` directory itself, with
   `registry/upstream`, `registry/store`, `registry/server`,
   `registry/client` and the rest beneath it. The import path of the
   resolution rules shortens from `…/go/registry` to `…/registry`;
   every other library package swaps its `go/` segment for
   `registry/`.
2. **The opts-based commands move to `cmd/`** at the repository root:
   the four mains — `uireg`, `uireg-registry`, `uireg-playground`,
   `uireg-ide` — and the nine subcommand packages they assemble —
   `servecmd`, `playgroundcmd`, `idecmd`, `bindcmd`, `listcmd`,
   `newcmd`, `packcmd`, `publishcmd`, `feedbackcmd`. A command is a
   consumer of the library, and the directory split now says so.
3. **`uireg-wasm` stays under `registry/`**, at
   `registry/cmd/uireg-wasm`. It is not an opts command and not a
   service: it is the registry itself, compiled for a page, and it
   lives with what it compiles.

**Status.** Written and built 2026-11-30, in one sitting. All four
phases of [plan.md](plan.md) landed: the tree moved, the module is
`github.com/wxio/uireg` at the root, the store renamed to
`.registry/`, and `go build ./...`, `go vet ./...`, `go test ./...`
and `task wasm:test` pass. The Docker image builds from the new
paths.

## Decisions at a glance

### the module

- [x] **one module, at the repository root**, named
      `github.com/wxio/uireg`: `registry/...` and `cmd/...` are
      packages of it, one `go.mod` covers both, and `go install
      github.com/wxio/uireg/cmd/uireg@latest` is the install line
- [ ] a module per directory (`…/registry` and `…/cmd`): two
      `go.mod`s, a `require` between them that needs a tag or a
      `replace`, and nothing bought for the cost
- [ ] the module stays in its directory as `…/registry`, with `cmd/`
      as a second module: the same cost as above, plus a main that
      lives outside the module that is its whole reason

### the store's directory

- [x] **the on-disk store renames to `.registry/`**: the source now
      owns the `registry/` name, and the two cannot share it. The
      store is built state, as `bin/` and `components/` are, and a
      dot-name keeps it out of the listing
- [ ] the store keeps `registry/` and the source takes another name:
      the import path is the point of the feature; the state yields,
      not the source

### the wasm main

- [x] **`registry/cmd/uireg-wasm`**: the wasm build is the library
      with a JS surface, not a service with flags. Its tests, its
      glue and its fixture paths stay one directory from the library
      they exercise
- [ ] `cmd/uireg-wasm` beside the services: it would be the one
      `cmd/` entry with no opts, no flags and no listener, and every
      relative path in its test harness would lengthen for nothing

### history

- [x] **feature docs stay as written**: the PRDs and plans of 000–015
      name `go/` paths as they were when each was built. A record is
      not updated when the tree moves; the living pages — README,
      overview, tutorial, the kb pages, the AGENTS files — are
- [ ] rewrite every `go/` path in `docs/features/`: churn in closed
      records, and the diffs would bury the real change

## 1. The layout after the move

| path                      | what it holds                                   |
|---------------------------|-------------------------------------------------|
| `go.mod`, `go.sum`        | the one module, `github.com/wxio/uireg`         |
| `go.work`                 | `use .`; kept for the tool directive's comment  |
| `registry/`               | the library: the `registry` package at its root |
| `registry/<pkg>/`         | `store`, `server`, `client`, `keys`, `pack`,    |
|                           | `fetch`, `scaffold`, `seed`, `feedback`, `adl`, |
|                           | `upstream`                                      |
| `registry/cmd/uireg-wasm` | the wasm build, its glue and its Node tests     |
| `registry/adl.cfg.json`   | goadlc's config; `../adl` still resolves        |
| `cmd/uireg` …             | the four mains                                  |
| `cmd/<name>cmd/`          | the nine opts subcommand packages               |
| `.registry/`              | the store `task serve` writes; gitignored       |

## 2. The import rewrite

Three rules, applied in this order, cover every import:

1. `github.com/wxio/uireg/go/registry` → `github.com/wxio/uireg/registry`
   — the lift: the old `go/registry` package and its `upstream` child
   land at the new root.
2. `github.com/wxio/uireg/go/<name>cmd` → `github.com/wxio/uireg/cmd/<name>cmd`
   — the nine subcommand packages.
3. `github.com/wxio/uireg/go/` → `github.com/wxio/uireg/registry/`
   — everything else is library.

## 3. What else the paths touch

- **Taskfile.yml**: every task that ran in `go/` runs at the root or
  in `registry/`; the vars (`ROOT`, `BIN*`, `SITE`, `PLAYGROUND_SITE`,
  `IDE_SITE`, `EXAMPLE*`, `COMPONENTS`) become root-relative.
- **the serve default**: `--root` defaults to `./.registry`, so a
  `uireg serve` run at a clone's root cannot write into the source.
- **Dockerfile.dockerignore**: the `**/registry` store exclusion — and
  its `!**/go/registry` take-back — become one `**/.registry` line.
- **adl.cfg.json** moves to the root: goadlc reads `go.mod` beside
  its output config, and the paths (`adl/`, `registry/adl`) are named
  from the root. `task generate` runs there too.
- **.gitignore**: `/registry/` (the store) becomes `/.registry/`; the
  three embedded-site lines swap their `go/` prefix.
- **deploy/Dockerfile**: the `COPY` lines name `go.mod`, `go.sum`,
  `registry/` and `cmd/`; the build runs at `/src`, with no `cd go`.
- **the wasm harness**: `upstream.sh` seeds from `testdata/components`
  (one level shorter after the lift); `imports_test.go`'s relative
  package list shortens from `../../<name>cmd` to `../<name>cmd`.
- **the living pages**: README.md, docs/overview.md, docs/tutorial.md,
  the AGENTS files and the kb pages that name `go/` paths.

## 4. Tags

The module path changes, so the tag series restarts: the next tag is
`v0.2.0` on the root module, and `go/v0.1.0` stays as the record of
the one-day `…/go` module. Nothing republishes `go/v0.1.0` under the
new path.
