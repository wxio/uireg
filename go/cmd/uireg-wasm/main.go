//go:build js && wasm

// Command uireg-wasm is the registry as a WebAssembly module: one
// assembly of the library a host page embeds, with no service behind
// it. docs/features/009-wasm-registry/prd.md section 1 is the
// argument.
//
// The build is `task wasm`: GOOS=js GOARCH=wasm, with the three files
// of PRD section 1 placed in cmd/uireg-wasm/dist. The glue,
// uireg-wasm.js, loads the module and calls the API this main
// registers.
//
// The global `uireg` object carries two names: `version`, the build's
// own label, and `newRegistry`, the constructor of PRD section 2. The
// registry it answers holds the six methods — add, remove, resolve,
// member, index, bindings — and nothing more; api.go is the surface.
// The main then blocks, because the module answers calls for the
// page's whole life.
//
// The fences of PRD section 4 start here: the module touches nothing
// it is not handed. No filesystem, no listener, no DOM, no storage.
package main

import (
	"syscall/js"
)

// version names the build, so a page can say what it is holding. The
// phase is the plan's: phase 2 is the API over the fed slots, and
// phase 3 adds the upstream.
const version = "uireg-wasm phase-2"

// api is the global `uireg` object: the constructor, and the build's
// label. The js.Func values live as long as the program, and the
// program blocks forever, so nothing here is released.
func api() js.Value {
	var (
		obj = js.Global().Get("Object").New()
	)
	obj.Set("version", version)
	obj.Set("newRegistry", js.FuncOf(jsNewRegistry))
	return obj
}

func main() {
	js.Global().Set("uireg", api())
	// Block forever: the module serves its caller until the page goes.
	select {}
}
