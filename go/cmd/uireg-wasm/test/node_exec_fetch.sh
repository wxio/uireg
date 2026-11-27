#!/bin/sh
# The toolchain's go_js_wasm_exec, with the Fetch API turned back on.
#
# Under Node, Go's net/http turns fetch off and rides an in-process
# fake network instead — go.dev/issue/57613; the switch is the "node"
# prefix of process.argv0 (net/http/roundtrip_js.go). A test against a
# registry on a real port needs the fetch path, which is the one path
# a page has. This runner clears argv0 before the Go runtime starts,
# and is otherwise the toolchain's own: the same wasm_exec_node.js,
# the same stack size, the same argv shape.
#
# test/upstream.sh wires it as `go test -exec`.
set -eu

# process.argv0 is read-only and not configurable, so the global is
# shadowed instead: a derived object whose own argv0 differs, every
# other read falling through to the real process.
#
# With `node -e`, process.argv is [node, <args>...]: wasm_exec_node.js
# lands at argv[1], and the test binary at argv[2], where the runner
# reads it — the same positions the plain invocation gives it.
exec node --stack-size=8192 \
  -e 'globalThis.process = Object.create(process, { argv0: { value: "go-js-wasm-fetch" } }); require(process.argv[1]);' \
  "$(go env GOROOT)/lib/wasm/wasm_exec_node.js" "$@"
