# syntax=docker/dockerfile:1.7
#
# The registry's image: four static binaries, the bundled components,
# the rendered tutorial, the playground page and the IDE's page.
# `uireg serve` is the local assembly, with the tutorial on board;
# `uireg-registry` is the deployed one, HTTPS by default and no
# tutorial (007 prd section 5); `uireg-playground` serves the one page
# of 008 and no /v1/; `uireg-ide` is the web IDE and the MCP server
# (010), a client of a registry and not a registry. compose.yaml
# beside this file runs them, and README.md beside it is the page.
#
# **One Dockerfile, two repositories.** This project is published as a
# repository of its own, and a host repository holds the same
# directory. Both build this file, and only the context differs, so
# the build argument SRC names this directory inside the context:
#
#   docker build -f deploy/Dockerfile --target uireg .
#   docker build -f <dir>/deploy/Dockerfile --build-arg SRC=<dir> \
#     --target uireg <the context that holds <dir>>
#
# SRC defaults to `.`, which is the clone. A host repository passes
# its own directory name, and no line here names it.
#
# The toolchain is this project's own flake, so the image is built
# with the versions the dev shell pins: go, task, node, pnpm and the
# renderer. Nothing above this directory is read.

ARG SRC=.

# ---- the dev shell -------------------------------------------------
# The flake alone, so a change to the source does not fetch the shell
# again. The flake reads no other file of this project.
FROM nixos/nix:2.35.3 AS shell
ARG SRC
ENV NIX_CONFIG="experimental-features = nix-command flakes"
COPY ${SRC}/flake.nix ${SRC}/flake.lock /flake/
RUN nix develop /flake --command true

# ---- the build -----------------------------------------------------
# The parts the build reads, by name: the Go module and its workspace,
# the ADL, the docs the tutorial is rendered from, the page workspace
# the playground and IDE are built from, and the example components.
# A host repository's other directories are in the context and in no
# layer.
FROM shell AS build
ARG SRC
WORKDIR /src
COPY ${SRC}/go.mod ${SRC}/go.sum ${SRC}/go.work ${SRC}/go.work.sum ${SRC}/Taskfile.yml ${SRC}/pages.txt /src/
COPY ${SRC}/registry /src/registry
COPY ${SRC}/cmd /src/cmd
COPY ${SRC}/adl /src/adl
COPY ${SRC}/docs /src/docs
COPY ${SRC}/web /src/web
COPY ${SRC}/example /src/example
# Four steps, in this order.
#
# 1. The site. `task site` renders the pages of pages.txt with
#    `repo-tools artifacts`. **It must run before `go build`**:
#    `//go:embed site` reads the directory at compile time. A pin of
#    repo-tools without the artifacts command leaves the route at its
#    committed placeholder, which answers 503 and names the task; the
#    registry serves everything else. The build does not fail on it.
# 2. The playground's and the IDE's pages. `task playground:site` and
#    `task ide:site` build web/playground and web/ide with pnpm and
#    Vite and copy each beside its committed placeholder. **Both must
#    run before `go build`** too, for the same embed reason. **A
#    failure here fails the build**, unlike step 1: pnpm and node are
#    pinned by the flake, so a failure is a real one, and the
#    alternative is a service that answers 503 and its placeholder on
#    every route.
# 3. The four binaries, static, so the last stage can be FROM scratch.
# 4. The bundled components, one unpacked package per sub-directory,
#    which `uireg serve --components` publishes at start-up. Each is a
#    pnpm project with its own lock file, so pnpm runs in the
#    component's directory.
#
# geoloc-leaflet is not bundled: it is the upgrade this project
# demonstrates by hand.
RUN --mount=type=cache,target=/root/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    --mount=type=cache,target=/root/.local/share/pnpm/store \
    nix develop /flake --command sh -euc ' \
      export CGO_ENABLED=0; \
      if repo-tools artifacts --help >/dev/null 2>&1; then \
        task site; \
      else \
        echo "site: this repo-tools has no artifacts command;" \
             "/tutorial/ answers the placeholder" >&2; \
      fi; \
      task playground:site; \
      task ide:site; \
      go build -ldflags="-s -w" -o /out/uireg ./cmd/uireg; \
      go build -ldflags="-s -w" -o /out/uireg-registry ./cmd/uireg-registry; \
      go build -ldflags="-s -w" -o /out/uireg-playground ./cmd/uireg-playground; \
      go build -ldflags="-s -w" -o /out/uireg-ide ./cmd/uireg-ide; \
      for c in geoloc datepicker; do \
        pnpm --dir example/$c install --silent; \
        pnpm --dir example/$c build; \
        go run ./cmd/uireg pack --unpacked \
          --dir example/$c --out /out/components/$c; \
      done \
    '

# ---- uireg: the registry of custom UI components --------------------
# The landing page, the admin page and the tutorial are in the binary,
# an embed.FS. The bundled components are **not**: they are a
# directory of their own at /components, which the service reads at
# start-up and publishes. The store is a directory too, which a
# compose file gives it as a named volume: a publish then survives a
# stop and a start. Under `uireg-registry`, the generated TLS pair
# lives in the store too, at /registry/tls, so a restart keeps the
# certificate.
#
# The image carries all four binaries, and which one runs is the
# compose service's command (007 prd section 5). So it is CMD and not
# ENTRYPOINT: a compose `command:` then replaces the whole line, the
# binary included. The default, with no command, is `uireg serve`, and
# every flag is the caller's, so one image serves a clone's own stack
# and a host repository's.
FROM scratch AS uireg
COPY --from=build /out/uireg /app/uireg
COPY --from=build /out/uireg-registry /app/uireg-registry
COPY --from=build /out/uireg-playground /app/uireg-playground
COPY --from=build /out/uireg-ide /app/uireg-ide
COPY --from=build /out/components/ /components/
CMD ["/app/uireg", "serve"]
