# 016-root-module: the plan

The checklist for [prd.md](prd.md). Each phase ends green: `go build
./...`, `go vet ./...` and `go test ./...` at the root.

## Phase 1 — move the tree

- [x] `mv go registry`; lift `registry/registry/*` to `registry/`.
- [x] `mkdir cmd`; move the four mains from `registry/cmd/` to
      `cmd/`, all but `uireg-wasm`.
- [x] Move the nine `<name>cmd` packages from `registry/` to `cmd/`.
- [x] Move `go.mod` and `go.sum` to the root. Set the module to
      `github.com/wxio/uireg`. Point `go.work` at `.`.

## Phase 2 — rewrite the paths

- [x] Rewrite every import by the three rules of prd section 2.
- [x] Fix `cmd/uireg/imports_test.go`: the relative package list and
      the forbidden import paths.
- [x] Fix `registry/cmd/uireg-wasm/test/upstream.sh`: the fixture
      path and the comments.
- [x] Fix the web paths into the Go tree: `web/ide`'s fixture tests
      and script, `web/playground`'s reading list.
- [x] `go build ./...` and `go test ./...` pass at the root.

## Phase 3 — the build around the code

- [x] Taskfile.yml: root-relative vars; each task's `dir` is the
      root or `registry/`.
- [x] .gitignore: the store is `/.registry/`; the site lines drop
      `go/`.
- [x] The serve default `--root` is `./.registry`.
- [x] Move `adl.cfg.json` to the root; `task generate` runs there.
- [x] deploy/Dockerfile.dockerignore: one `**/.registry` line.
- [x] deploy/Dockerfile: `COPY` the root `go.mod`, `go.sum`,
      `registry/` and `cmd/`; build at `/src`.
- [x] `task test`, `task build`, `task wasm:test` pass.
- [x] `docker build -f deploy/Dockerfile --target uireg .` passes.

## Phase 4 — the pages

- [x] AGENTS.md: the layout table and the `go/` prose.
- [x] README.md, docs/overview.md, docs/tutorial.md, docs/AGENTS.md,
      docs/features/AGENTS.md, the kb pages: swap the live `go/`
      paths.
- [x] docs/features/README.md: add the 016 line.
- [x] PRD status paragraph: built.
