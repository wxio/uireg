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
// **Phase 1 registers a stub namespace.** The global `uireg` object
// carries `ping` and `version` and nothing more; phase 2 fills the
// methods of PRD section 2. The main then blocks, because the module
// answers calls for the page's whole life.
//
// The fences of PRD section 4 start here: the module touches nothing
// it is not handed. No filesystem, no listener, no DOM, no storage.
package main

import (
	"syscall/js"
)

// version names the stub. Phase 2 replaces it with the API; the
// string says what a page that loads the phase 1 build is holding.
const version = "uireg-wasm phase-1 stub"

// api is the global `uireg` object: the stub namespace of phase 1.
// The js.Func values live as long as the program, and the program
// blocks forever, so nothing here is released.
func api() js.Value {
	var (
		obj = js.Global().Get("Object").New()
	)
	obj.Set("ping", js.FuncOf(func(this js.Value, args []js.Value) any {
		return "pong"
	}))
	obj.Set("version", js.FuncOf(func(this js.Value, args []js.Value) any {
		return version
	}))
	return obj
}

func main() {
	js.Global().Set("uireg", api())
	// Block forever: the module serves its caller until the page goes.
	select {}
}
