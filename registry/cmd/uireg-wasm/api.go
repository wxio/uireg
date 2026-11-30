//go:build js && wasm

package main

// The API of PRD 009 section 2: one constructor, and six methods on
// the registry it answers. Values cross the boundary as ADL JSON text
// — the wire of adl/uireg.adl, one codec — and members cross as bytes,
// a Uint8Array each way.
//
// Every method answers a Promise. The in-memory stores answer at
// once, but phase 3's upstream rides the page's fetch, and a method
// that blocks inside a js callback would deadlock the event loop. The
// shape is set now, so the surface does not change when the upstream
// lands.
//
// An error crosses as a rejected Promise, holding a js Error whose
// message is the Go error's text.

import (
	"encoding/json"
	"fmt"
	"syscall/js"

	"github.com/adl-lang/adl-go/adl/gojson"

	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/client"
	"github.com/wxio/uireg/registry"
	"github.com/wxio/uireg/registry/upstream"
)

// slotOrder is the fixed order of PRD section 3: local, then dynamic,
// then built-in — and the upstream after them, when the config names
// one. `add` names its slot; the order among them is this one, always,
// so a host cannot accidentally bury its own override.
var slotOrder = []string{"local", "dynamic", "built-in"}

// upstreamSlot is the upstream's name on the index, the name `uireg
// serve --upstream` uses too. It is not a fed slot: no add and no
// remove names it, so nothing crosses to the upstream.
const upstreamSlot = "upstream"

// wasmRegistry is one registry behind the js API: the three fed
// slots, each a dynamic store, composed in a [registry.Resolver] in
// the fixed order — and the upstream store after them, when the
// config names one.
type wasmRegistry struct {
	// slots maps a slot's name to its store, for add and remove.
	slots map[string]*registry.DynStore
	// res is the composed read side: resolve, member, index, bindings.
	res *registry.Resolver
}

// indexBody is the shape of `index()`: the object the service's GET
// /v1/index.json answers, so a bar in the host's page reads both the
// same way. Each version entry carries the store that holds it, in
// the `stores` field.
type indexBody struct {
	Components []registry.Component `json:"components"`
}

// newWasmRegistry builds the three fed slots and composes them. An
// upstream URL that is not empty wires 005 phase 6's store as the last
// entry, after built-in, the order PRD section 3 names. Under js,
// net/http rides the page's own fetch, so the store needs no transport
// of its own; TLS trust is the page's business, and no CA crosses the
// config.
func newWasmRegistry(upstreamURL string) (*wasmRegistry, error) {
	var (
		r = &wasmRegistry{
			slots: map[string]*registry.DynStore{},
		}
		entries []registry.Entry
		c       *client.Client
		err     error
	)
	for _, name := range slotOrder {
		var s = registry.NewDynStore()
		r.slots[name] = s
		entries = append(entries, registry.Entry{
			Name:  name,
			Store: s,
		})
	}
	if upstreamURL != "" {
		// The one network destination of PRD section 4: the named
		// upstream, or nothing.
		if c, err = client.New(upstreamURL, ""); err != nil {
			return nil, fmt.Errorf("the upstream registry: %w", err)
		}
		entries = append(entries, registry.Entry{
			Name:  upstreamSlot,
			Store: upstream.New(c),
		})
	}
	r.res = registry.NewResolver(entries...)
	return r, nil
}

// jsNewRegistry is `uireg.newRegistry(config?)`, the constructor the
// glue's createRegistry calls. It answers a Promise of the registry
// object.
//
// The config is one optional object. Its one key is `upstream`, a URL
// as a string: the registry this module also reads, composed after the
// three fed slots. An empty string, null and undefined each compose no
// upstream; any other shape is refused, not silently dropped, so a
// host cannot believe an upstream serves when none does.
func jsNewRegistry(this js.Value, args []js.Value) any {
	var (
		up     js.Value
		upsURL string
	)
	if len(args) > 1 {
		return rejected(fmt.Errorf(
			"newRegistry takes one optional config object; it was given %d arguments",
			len(args),
		))
	}
	if len(args) == 1 && args[0].Type() != js.TypeUndefined && args[0].Type() != js.TypeNull {
		if args[0].Type() != js.TypeObject {
			return rejected(fmt.Errorf("the config is not an object"))
		}
		up = args[0].Get("upstream")
		switch up.Type() {
		case js.TypeUndefined, js.TypeNull:
		case js.TypeString:
			upsURL = up.String()
		default:
			return rejected(fmt.Errorf("the config's upstream is not a string"))
		}
	}
	return promise(func() (any, error) {
		var (
			r   *wasmRegistry
			err error
		)
		if r, err = newWasmRegistry(upsURL); err != nil {
			return nil, err
		}
		return r.object(), nil
	})
}

// object is the registry as the page holds it: the six methods of PRD
// section 2, each answering a Promise, and nothing more.
func (r *wasmRegistry) object() js.Value {
	var obj = js.Global().Get("Object").New()
	obj.Set("add", js.FuncOf(r.jsAdd))
	obj.Set("remove", js.FuncOf(r.jsRemove))
	obj.Set("resolve", js.FuncOf(r.jsResolve))
	obj.Set("member", js.FuncOf(r.jsMember))
	obj.Set("index", js.FuncOf(r.jsIndex))
	obj.Set("bindings", js.FuncOf(r.jsBindings))
	return obj
}

// jsAdd is `add(store, archive, bindingsJson)`. The store is a slot's
// name; the archive is the gzipped tar `uireg pack` writes, as a
// Uint8Array; the bindings are the ADL JSON of a vector of Binding.
// It answers the kept manifest as ADL JSON, so the caller holds the
// name and the version a remove takes.
func (r *wasmRegistry) jsAdd(this js.Value, args []js.Value) any {
	var (
		archive  []byte
		slot     string
		bindings string
		err      error
	)
	if err = want(args, "add(store, archive, bindingsJson)",
		argString, argBytes, argString); err != nil {
		return rejected(err)
	}
	slot = args[0].String()
	archive = copyBytes(args[1])
	bindings = args[2].String()
	return promise(func() (any, error) {
		return r.add(slot, archive, bindings)
	})
}

// add is the Go side of jsAdd. The slot's store verifies the archive
// whole — a digest that does not match refuses it, and nothing of a
// refused archive is kept.
func (r *wasmRegistry) add(slot string, archive []byte, bindingsJSON string) (any, error) {
	var (
		s    *registry.DynStore
		bs   []uireg.Binding
		kept uireg.Manifest
		data []byte
		ok   bool
		err  error
	)
	if s, ok = r.slots[slot]; !ok {
		return nil, badSlot("add", slot)
	}
	if err = gojson.Unmarshal([]byte(bindingsJSON), &bs, decodeBindings); err != nil {
		return nil, fmt.Errorf("the bindings are not the ADL JSON of a vector of Binding: %w", err)
	}
	if kept, err = s.Add(archive, bs); err != nil {
		return nil, err
	}
	if data, err = gojson.Marshal(&kept, uireg.Encode_Manifest); err != nil {
		return nil, err
	}
	return string(data), nil
}

// jsRemove is `remove(store, name, version)`. It answers whether the
// slot held the version, as the store's own Remove does.
func (r *wasmRegistry) jsRemove(this js.Value, args []js.Value) any {
	var (
		slot    string
		name    string
		version string
		err     error
	)
	if err = want(args, "remove(store, name, version)",
		argString, argString, argString); err != nil {
		return rejected(err)
	}
	slot = args[0].String()
	name = args[1].String()
	version = args[2].String()
	return promise(func() (any, error) {
		var (
			s  *registry.DynStore
			ok bool
		)
		if s, ok = r.slots[slot]; !ok {
			return nil, badSlot("remove", slot)
		}
		return s.Remove(name, version), nil
	})
}

// jsResolve is `resolve(askJson)`: an Ask in, an Answer out, both ADL
// JSON. The answer's base stays empty — there is no URL to fill, and
// the page's loader reads members through `member`.
func (r *wasmRegistry) jsResolve(this js.Value, args []js.Value) any {
	var (
		ask string
		err error
	)
	if err = want(args, "resolve(askJson)", argString); err != nil {
		return rejected(err)
	}
	ask = args[0].String()
	return promise(func() (any, error) {
		return r.resolve(ask)
	})
}

// resolve is the Go side of jsResolve: the composed ResolveApart, the
// hits answered, each store error warned apart, so a down store hides
// no other store's answer and is not hidden either.
func (r *wasmRegistry) resolve(askJSON string) (any, error) {
	var (
		ask  uireg.Ask
		ans  uireg.Answer
		errs []error
		data []byte
		err  error
	)
	if err = gojson.Unmarshal([]byte(askJSON), &ask, uireg.Decode_Ask); err != nil {
		return nil, fmt.Errorf("the ask is not the ADL JSON of an Ask: %w", err)
	}
	ans, errs = r.res.ResolveApart(ask)
	warn(errs)
	if data, err = gojson.Marshal(&ans, uireg.Encode_Answer); err != nil {
		return nil, err
	}
	return string(data), nil
}

// jsMember is `member(name, version, path)`: the bytes of one member,
// as a fresh Uint8Array, only after the digest check.
func (r *wasmRegistry) jsMember(this js.Value, args []js.Value) any {
	var (
		name    string
		version string
		path    string
		err     error
	)
	if err = want(args, "member(name, version, path)",
		argString, argString, argString); err != nil {
		return rejected(err)
	}
	name = args[0].String()
	version = args[1].String()
	path = args[2].String()
	return promise(func() (any, error) {
		return r.member(name, version, path)
	})
}

// member is the Go side of jsMember. The add verified the archive
// whole; this is the re-check of PRD section 4, the last line before
// a byte crosses the API: the bytes are hashed again against the
// holder's manifest, and a mismatch answers no byte.
func (r *wasmRegistry) member(name, version, path string) (any, error) {
	var (
		m    uireg.Manifest
		ref  uireg.FileRef
		data []byte
		out  js.Value
		ok   bool
		err  error
	)
	if m, err = r.res.Manifest(name, version); err != nil {
		return nil, err
	}
	for _, f := range registry.Members(m) {
		if f.Path == path {
			ref = f
			ok = true
			break
		}
	}
	if !ok {
		return nil, fmt.Errorf("%s %s names no member %q", name, version, path)
	}
	if data, err = r.res.Member(name, version, path); err != nil {
		return nil, err
	}
	if got := registry.HashBytes(data); got != ref.Sha256 {
		return nil, fmt.Errorf(
			"the member %q hashes to %s, and the manifest says %s", path, got, ref.Sha256,
		)
	}
	if uint64(len(data)) != ref.Size {
		return nil, fmt.Errorf(
			"the member %q is %d bytes, and the manifest says %d", path, len(data), ref.Size,
		)
	}
	out = js.Global().Get("Uint8Array").New(len(data))
	js.CopyBytesToJS(out, data)
	return out, nil
}

// jsIndex is `index()`: every component and its versions, each tagged
// with the slot that holds it, as the JSON text of [indexBody].
func (r *wasmRegistry) jsIndex(this js.Value, args []js.Value) any {
	var err error
	if err = want(args, "index()"); err != nil {
		return rejected(err)
	}
	return promise(func() (any, error) {
		var (
			comps []registry.Component
			errs  []error
			data  []byte
			err   error
		)
		comps, errs = r.res.IndexApart()
		warn(errs)
		if data, err = json.Marshal(indexBody{
			Components: comps,
		}); err != nil {
			return nil, err
		}
		return string(data), nil
	})
}

// jsBindings is `bindings()`: every slot's table, in the slot order,
// as the ADL JSON of a vector of Binding — the bytes the service's
// bindings.json answers.
func (r *wasmRegistry) jsBindings(this js.Value, args []js.Value) any {
	var err error
	if err = want(args, "bindings()"); err != nil {
		return rejected(err)
	}
	return promise(func() (any, error) {
		var (
			bs   []uireg.Binding
			errs []error
			data []byte
			err  error
		)
		bs, errs = r.res.BindingsApart()
		warn(errs)
		if data, err = gojson.Marshal(&bs, encodeBindings); err != nil {
			return nil, err
		}
		return string(data), nil
	})
}

// badSlot is the refusal of a name that is not a slot's. It names the
// three slots, so the caller does not guess.
func badSlot(method, slot string) error {
	return fmt.Errorf(
		"%s names one of the slots local, dynamic and built-in; it was given %q",
		method, slot,
	)
}

// warn writes each apart error to the page's console. The hits still
// answer: a down store hides nothing, and is not hidden (005 prd
// section 3). The console is the module's one log, as the service's
// logger is its.
func warn(errs []error) {
	var console = js.Global().Get("console")
	for _, err := range errs {
		console.Call("warn", "uireg-wasm: "+err.Error())
	}
}

// encodeBindings writes a vector of Binding with the generated codec.
func encodeBindings(w *gojson.Writer, v *[]uireg.Binding) error {
	return gojson.EncodeVector(w, v, uireg.Encode_Binding)
}

// decodeBindings reads a vector of Binding with the generated codec.
func decodeBindings(r *gojson.Reader, v *[]uireg.Binding) error {
	return gojson.DecodeVector(r, v, uireg.Decode_Binding)
}

// argKind is one argument's expected shape at the boundary.
type argKind int

const (
	// argString wants a js string.
	argString argKind = iota
	// argBytes wants a Uint8Array.
	argBytes
)

// want checks a call's arguments against its signature, and names the
// signature in the refusal.
func want(args []js.Value, sig string, kinds ...argKind) error {
	if len(args) != len(kinds) {
		return fmt.Errorf(
			"%s takes %d arguments; it was given %d", sig, len(kinds), len(args),
		)
	}
	for i, k := range kinds {
		switch k {
		case argString:
			if args[i].Type() != js.TypeString {
				return fmt.Errorf("%s: argument %d is not a string", sig, i+1)
			}
		case argBytes:
			if !args[i].InstanceOf(js.Global().Get("Uint8Array")) {
				return fmt.Errorf("%s: argument %d is not a Uint8Array", sig, i+1)
			}
		}
	}
	return nil
}

// copyBytes snapshots a Uint8Array into Go memory at call time, so a
// caller that mutates the array after the call cannot change what the
// store verifies.
func copyBytes(v js.Value) []byte {
	var out = make([]byte, v.Get("length").Int())
	js.CopyBytesToGo(out, v)
	return out
}

// promise runs work in a goroutine and settles a js Promise with it.
// The work must not touch the event loop's caller: its inputs are
// snapshotted before this call.
func promise(work func() (any, error)) js.Value {
	var handler js.Func
	handler = js.FuncOf(func(this js.Value, args []js.Value) any {
		var (
			resolve = args[0]
			reject  = args[1]
		)
		go func() {
			defer handler.Release()
			var (
				v   any
				err error
			)
			if v, err = work(); err != nil {
				reject.Invoke(jsError(err))
				return
			}
			resolve.Invoke(v)
		}()
		return nil
	})
	return js.Global().Get("Promise").New(handler)
}

// rejected is a Promise already rejected with the error: the answer
// of a call whose arguments are wrong, before any work runs.
func rejected(err error) js.Value {
	return js.Global().Get("Promise").Call("reject", jsError(err))
}

// jsError wraps a Go error as a js Error, so a rejection carries the
// text where a page expects it: `err.message`.
func jsError(err error) js.Value {
	return js.Global().Get("Error").New(err.Error())
}
