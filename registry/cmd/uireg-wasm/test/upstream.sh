#!/bin/sh
# Phase 3's live case, scripted — docs/features/009-wasm-registry/plan.md.
#
# From the repository root, in the dev shell:
#
#   task wasm:test:upstream
#
# A wasm module opens no listener, so the registry the upstream tests
# need is started here: build the uireg binary, serve a fresh temporary
# root seeded with the library's fixture, then run the GOOS=js tests
# under Node with UIREG_TEST_UPSTREAM naming the registry. Without the
# variable those tests skip, so `task wasm:test` stays green offline.
# The service stops on exit, pass or fail.
set -eu

# ROOT_DIR is the repository root, where the module is: the script
# sits in registry/cmd/uireg-wasm/test.
ROOT_DIR=$(cd "$(dirname "$0")/../../../.." && pwd)
REG_ADDR=127.0.0.1:8121
TMP=$(mktemp -d)
REG_PID=''

cleanup() {
  [ -n "$REG_PID" ] && kill "$REG_PID" 2>/dev/null || true
  rm -rf "$TMP"
}
trap cleanup EXIT

say() { printf '\nupstream: %s\n' "$1"; }

cd "$ROOT_DIR"

say "build the uireg binary"
go build -o "$TMP/uireg" ./cmd/uireg

say "start uireg serve on a fresh root, seeded with the fixture"
"$TMP/uireg" serve --addr "$REG_ADDR" --root "$TMP/registry" \
  --components registry/testdata/components >"$TMP/serve.log" 2>&1 &
REG_PID=$!
for i in $(seq 1 50); do
  curl -fsS "http://$REG_ADDR/v1/index.json" >/dev/null 2>&1 && break
  sleep 0.1
done
curl -fsS "http://$REG_ADDR/v1/index.json" >/dev/null 2>&1 || {
  echo "upstream: FAIL — the registry did not come up"
  cat "$TMP/serve.log"
  exit 1
}

say "the js tests, the live upstream cases included"
# The runner is node_exec_fetch.sh, not the toolchain's
# go_js_wasm_exec: under Node, net/http turns fetch off
# (go.dev/issue/57613), and the wrapper turns it back on, so the test
# crosses the fetch path a page crosses.
#
# env -i is load-bearing: the wasm runtime packs argv and the
# environment into one fixed buffer, and the dev shell's environment
# alone overflows it. PATH and HOME are what go and node need;
# UIREG_TEST_UPSTREAM is the one addition.
env -i PATH="$PATH" HOME="$HOME" \
  UIREG_TEST_UPSTREAM="http://$REG_ADDR" GOOS=js GOARCH=wasm \
  go test -exec "$ROOT_DIR/registry/cmd/uireg-wasm/test/node_exec_fetch.sh" ./registry/cmd/uireg-wasm/...

say "PASS — the upstream answered through the module"
