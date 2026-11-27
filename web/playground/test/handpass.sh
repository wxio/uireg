#!/bin/sh
# Phase 3's hand pass, scripted — docs/features/008-playground/plan.md.
#
# From the repository root, in the dev shell:
#
#   sh web/playground/test/handpass.sh
#
# It builds the page and the binaries, starts `uireg serve` on a
# fresh temporary root seeded with the bundled examples, runs the
# live loader tests (test/live.test.ts) against it, then starts the
# playground service pointed at it and reads the page back. Both
# services stop on exit, pass or fail.
set -eu

ROOT=$(cd "$(dirname "$0")/../../.." && pwd)
REG_ADDR=127.0.0.1:8119
PLAY_ADDR=127.0.0.1:8120
TMP=$(mktemp -d)
REG_PID=''
PLAY_PID=''

cleanup() {
  [ -n "$REG_PID" ] && kill "$REG_PID" 2>/dev/null || true
  [ -n "$PLAY_PID" ] && kill "$PLAY_PID" 2>/dev/null || true
  rm -rf "$TMP"
}
trap cleanup EXIT

say() { printf '\nhandpass: %s\n' "$1"; }

say "build the page, the bundled components and the binaries"
cd "$ROOT"
task playground:site
task components
task build

say "start uireg serve on a fresh root, seeded with the bundle"
./bin/uireg serve --addr "$REG_ADDR" --root "$TMP/registry" \
  --components ./components >"$TMP/serve.log" 2>&1 &
REG_PID=$!
for i in $(seq 1 50); do
  curl -fsS "http://$REG_ADDR/v1/index.json" >/dev/null 2>&1 && break
  sleep 0.1
done

say "the seeded index, and one resolve"
curl -fsS "http://$REG_ADDR/v1/index.json"
echo
curl -fsS "http://$REG_ADDR/v1/resolve?type=ui_cust_comp.Geoloc" | head -c 400
echo

say "the live loader tests: resolve, fetch, digest, the refusal"
cd "$ROOT/web/playground"
UIREG_LIVE_BASE="http://$REG_ADDR" pnpm exec vitest run test/live.test.ts

say "start the playground service against that registry"
cd "$ROOT"
./bin/uireg-playground --addr "$PLAY_ADDR" \
  --registry "http://$REG_ADDR" >"$TMP/playground.log" 2>&1 &
PLAY_PID=$!
for i in $(seq 1 50); do
  curl -fsS "http://$PLAY_ADDR/config.json" >/dev/null 2>&1 && break
  sleep 0.1
done

say "/config.json carries the registry"
curl -fsS "http://$PLAY_ADDR/config.json"
echo

say "the page carries the import map, and the shims answer"
curl -fsS "http://$PLAY_ADDR/" | grep -q 'importmap' || {
  echo "handpass: FAIL — no import map in the page"; exit 1; }
for shim in solid-js solid-js-web solid-js-store; do
  curl -fsS "http://$PLAY_ADDR/shims/$shim.js" | head -c 1 >/dev/null || {
    echo "handpass: FAIL — /shims/$shim.js does not answer"; exit 1; }
done

say "PASS — the chain, the bar's data, and the page all answered"
