//go:build js && wasm

package main

// The phase 2 cases of docs/features/009-wasm-registry/plan.md: add,
// resolve, member, remove, through the js surface the page calls; a
// flipped byte refused whole; the slot order fixed — and phase 3's
// offline half: a down upstream hides no local hit. The live half is
// upstream_test.go, under the harness of `task wasm:test:upstream`.
//
// The runner is Node, through go_js_wasm_exec: `task wasm:test`.

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"testing"

	"syscall/js"

	"github.com/adl-lang/adl-go/adl/gojson"
	"github.com/adl-lang/adl-go/adl/sys/types"

	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/keys"
	"github.com/wxio/uireg/registry"
)

// theWidget is the one type the test packages answer.
var theWidget = uireg.MakeAll_TypeName("demo", "Widget")

// await settles a js Promise: the value, or the rejection's message
// as a Go error. The test goroutine blocks on the channel, which
// hands control to the event loop, so the then-callback runs.
func await(p js.Value) (js.Value, error) {
	var (
		done = make(chan struct{})
		val  js.Value
		rej  bool
		onOk js.Func
		onNo js.Func
	)
	onOk = js.FuncOf(func(this js.Value, args []js.Value) any {
		if len(args) > 0 {
			val = args[0]
		}
		close(done)
		return nil
	})
	onNo = js.FuncOf(func(this js.Value, args []js.Value) any {
		if len(args) > 0 {
			val = args[0]
		}
		rej = true
		close(done)
		return nil
	})
	p.Call("then", onOk, onNo)
	<-done
	onOk.Release()
	onNo.Release()
	if rej {
		return js.Value{}, errors.New(val.Get("message").String())
	}
	return val, nil
}

// newTestRegistry builds one registry through the global surface, the
// way the glue does.
func newTestRegistry(t *testing.T) js.Value {
	t.Helper()
	var (
		reg js.Value
		err error
	)
	js.Global().Set("uireg", api())
	if reg, err = await(js.Global().Get("uireg").Call("newRegistry")); err != nil {
		t.Fatalf("newRegistry: %v", err)
	}
	return reg
}

// testFiles is the members of one small package, less manifest.json.
func testFiles() map[string][]byte {
	return map[string][]byte{
		"component.js": []byte("export default {api:'1',veditor(){return null}};\n"),
		"adl/demo.adl": []byte("module demo { struct Widget { String s; }; };\n"),
	}
}

// testManifest is one manifest over the files given, with go/pack's
// digest rule.
func testManifest(t *testing.T, name, version string, files map[string][]byte) uireg.Manifest {
	t.Helper()
	var (
		adl   = []uireg.FileRef{}
		paths []string
	)
	for p := range files {
		if strings.HasPrefix(p, "adl/") {
			paths = append(paths, p)
		}
	}
	slices.Sort(paths)
	for _, p := range paths {
		adl = append(adl, uireg.MakeAll_FileRef(
			p, registry.HashBytes(files[p]), uint64(len(files[p])),
		))
	}
	return uireg.MakeAll_Manifest(
		name,
		version,
		"a package of the wasm API's test",
		"1",
		[]uireg.TypeName{theWidget},
		[]string{},
		[]string{},
		uireg.MakeAll_FileRef(
			"component.js",
			registry.HashBytes(files["component.js"]),
			uint64(len(files["component.js"])),
		),
		types.Make_Maybe_nothing[uireg.FileRef](),
		adl,
	)
}

// testArchive packs one component as the gzipped tar `uireg pack`
// writes: manifest.json, and the members beside it, in name order.
func testArchive(t *testing.T, m uireg.Manifest, files map[string][]byte) []byte {
	t.Helper()
	var (
		all   = map[string][]byte{}
		names []string
		buf   bytes.Buffer
		gz    = gzip.NewWriter(&buf)
		tw    = tar.NewWriter(gz)
		data  []byte
		err   error
	)
	if data, err = gojson.Marshal(&m, uireg.Encode_Manifest); err != nil {
		t.Fatalf("the manifest: %v", err)
	}
	for p, b := range files {
		all[p] = b
	}
	all["manifest.json"] = data
	for p := range all {
		names = append(names, p)
	}
	slices.Sort(names)
	for _, p := range names {
		if err = tw.WriteHeader(&tar.Header{
			Name:     p,
			Typeflag: tar.TypeReg,
			Mode:     0o644,
			Size:     int64(len(all[p])),
		}); err != nil {
			t.Fatalf("tar header %q: %v", p, err)
		}
		if _, err = tw.Write(all[p]); err != nil {
			t.Fatalf("tar body %q: %v", p, err)
		}
	}
	if err = tw.Close(); err != nil {
		t.Fatalf("tar close: %v", err)
	}
	if err = gz.Close(); err != nil {
		t.Fatalf("gzip close: %v", err)
	}
	return buf.Bytes()
}

// unmarshalIndex reads index()'s answer: the service's index shape.
func unmarshalIndex(text string, body *indexBody) error {
	return json.Unmarshal([]byte(text), body)
}

// toU8 copies Go bytes into a fresh Uint8Array, the shape add takes.
func toU8(data []byte) js.Value {
	var out = js.Global().Get("Uint8Array").New(len(data))
	js.CopyBytesToJS(out, data)
	return out
}

// bareBindingJSON is the ADL JSON of one vector: the bare binding of
// theWidget to the component given.
func bareBindingJSON(t *testing.T, component, rng string) string {
	t.Helper()
	var (
		bs = []uireg.Binding{
			registry.BindingOf(keys.Bare(theWidget), component, rng),
		}
		data []byte
		err  error
	)
	if data, err = gojson.Marshal(&bs, encodeBindings); err != nil {
		t.Fatalf("the bindings: %v", err)
	}
	return string(data)
}

// askJSON is the ADL JSON of one Ask: theWidget, no user, no roles,
// no flags.
func askJSON(t *testing.T) string {
	t.Helper()
	var (
		ask = uireg.MakeAll_Ask(
			[]uireg.TypeName{theWidget},
			types.Make_Maybe_nothing[string](),
			[]string{},
			[]string{},
		)
		data []byte
		err  error
	)
	if data, err = gojson.Marshal(&ask, uireg.Encode_Ask); err != nil {
		t.Fatalf("the ask: %v", err)
	}
	return string(data)
}

// addWidget adds one test package to a slot through the js surface,
// bound to its bare key, and answers the kept manifest.
func addWidget(t *testing.T, reg js.Value, slot, version string) uireg.Manifest {
	t.Helper()
	var (
		files = testFiles()
		m     = testManifest(t, "fixture.widget", version, files)
		got   js.Value
		kept  uireg.Manifest
		err   error
	)
	if got, err = await(reg.Call("add",
		slot,
		toU8(testArchive(t, m, files)),
		bareBindingJSON(t, "fixture.widget", "^1.0.0"),
	)); err != nil {
		t.Fatalf("add: %v", err)
	}
	if err = gojson.Unmarshal([]byte(got.String()), &kept, uireg.Decode_Manifest); err != nil {
		t.Fatalf("add's answer is not a Manifest: %v", err)
	}
	return kept
}

// resolveOne drives one resolve and answers the decoded Answer.
func resolveOne(t *testing.T, reg js.Value) uireg.Answer {
	t.Helper()
	var (
		got js.Value
		ans uireg.Answer
		err error
	)
	if got, err = await(reg.Call("resolve", askJSON(t))); err != nil {
		t.Fatalf("resolve: %v", err)
	}
	if err = gojson.Unmarshal([]byte(got.String()), &ans, uireg.Decode_Answer); err != nil {
		t.Fatalf("resolve's answer is not an Answer: %v", err)
	}
	return ans
}

// TestAPIAddResolveMemberRemove is the phase's spine: an added
// package resolves with an empty base, every member reads back
// byte-for-byte as a Uint8Array, the index and the bindings carry it,
// and a remove takes it all back.
func TestAPIAddResolveMemberRemove(t *testing.T) {
	var (
		reg   = newTestRegistry(t)
		files = testFiles()
		kept  = addWidget(t, reg, "dynamic", "1.2.0")
		ans   uireg.Answer
		body  indexBody
		bs    []uireg.Binding
		got   js.Value
		data  []byte
		err   error
	)
	if kept.Name != "fixture.widget" || kept.Version != "1.2.0" {
		t.Fatalf("add kept %s %s, want fixture.widget 1.2.0", kept.Name, kept.Version)
	}

	ans = resolveOne(t, reg)
	if ans.Base != "" {
		t.Errorf("the answer's base is %q, want empty: there is no URL to fill", ans.Base)
	}
	if len(ans.Hits) != 1 {
		t.Fatalf("the answer holds %d hits, want 1", len(ans.Hits))
	}
	if ans.Hits[0].Component != "fixture.widget" || ans.Hits[0].Version != "1.2.0" {
		t.Fatalf("the hit is %s %s, want fixture.widget 1.2.0",
			ans.Hits[0].Component, ans.Hits[0].Version)
	}

	for _, ref := range registry.Members(ans.Hits[0].Manifest) {
		if got, err = await(reg.Call("member", "fixture.widget", "1.2.0", ref.Path)); err != nil {
			t.Fatalf("member(%s): %v", ref.Path, err)
		}
		if !got.InstanceOf(js.Global().Get("Uint8Array")) {
			t.Fatalf("member(%s) is not a Uint8Array", ref.Path)
		}
		data = make([]byte, got.Get("length").Int())
		js.CopyBytesToGo(data, got)
		if !bytes.Equal(data, files[ref.Path]) {
			t.Errorf("the member %s is not the archive's bytes", ref.Path)
		}
	}
	if _, err = await(reg.Call("member", "fixture.widget", "1.2.0", "no-such.js")); err == nil {
		t.Error("member answered a path the manifest does not name")
	}

	if got, err = await(reg.Call("index")); err != nil {
		t.Fatalf("index: %v", err)
	}
	if err = unmarshalIndex(got.String(), &body); err != nil {
		t.Fatalf("index's answer: %v", err)
	}
	if len(body.Components) != 1 || body.Components[0].Name != "fixture.widget" {
		t.Fatalf("the index is %v, want the one added package", body.Components)
	}
	if !slices.Equal(body.Components[0].Stores, []string{"dynamic"}) {
		t.Errorf("the stores are %v, want the slot named", body.Components[0].Stores)
	}

	if got, err = await(reg.Call("bindings")); err != nil {
		t.Fatalf("bindings: %v", err)
	}
	if err = gojson.Unmarshal([]byte(got.String()), &bs, decodeBindings); err != nil {
		t.Fatalf("bindings' answer: %v", err)
	}
	if len(bs) != 1 || bs[0].Component != "fixture.widget" {
		t.Fatalf("the bindings are %v, want the add's one", bs)
	}

	if got, err = await(reg.Call("remove", "dynamic", "fixture.widget", "1.2.0")); err != nil {
		t.Fatalf("remove: %v", err)
	}
	if !got.Bool() {
		t.Fatal("remove answered false for a version the slot holds")
	}
	if got, err = await(reg.Call("remove", "dynamic", "fixture.widget", "1.2.0")); err != nil {
		t.Fatalf("the second remove: %v", err)
	}
	if got.Bool() {
		t.Error("a second remove answered true, want false: the version is gone")
	}
	if ans = resolveOne(t, reg); len(ans.Hits) != 0 {
		t.Errorf("a removed package answered %v, want a miss", ans.Hits)
	}
}

// TestAPIFlippedByteRefused: a member whose bytes are not the
// manifest's digest refuses the archive whole, with the member named,
// and the registry keeps nothing of it.
func TestAPIFlippedByteRefused(t *testing.T) {
	var (
		reg   = newTestRegistry(t)
		files = testFiles()
		m     = testManifest(t, "fixture.widget", "1.0.0", files)
		raw   []byte
		body  indexBody
		got   js.Value
		err   error
	)
	// The manifest describes the files above; the archive carries one
	// flipped byte in the module.
	files["component.js"] = bytes.Clone(files["component.js"])
	files["component.js"][0] ^= 0x01
	raw = testArchive(t, m, files)
	if _, err = await(reg.Call("add", "local", toU8(raw), "[]")); err == nil {
		t.Fatal("add took the flipped archive, want a refusal")
	}
	if !strings.Contains(err.Error(), "component.js") {
		t.Errorf("the refusal is %q, want the member named", err)
	}
	if got, err = await(reg.Call("index")); err != nil {
		t.Fatalf("index: %v", err)
	}
	if err = unmarshalIndex(got.String(), &body); err != nil {
		t.Fatalf("index's answer: %v", err)
	}
	if len(body.Components) != 0 {
		t.Errorf("the refused archive left %v in the registry", body.Components)
	}
}

// TestAPISlotOrderFixed: local, then dynamic, then built-in, always.
// Each slot holds one version of the widget, each add binds the same
// bare key last, and the resolve still answers local's.
func TestAPISlotOrderFixed(t *testing.T) {
	var (
		reg = newTestRegistry(t)
		ans uireg.Answer
	)
	addWidget(t, reg, "local", "1.0.0")
	addWidget(t, reg, "dynamic", "1.1.0")
	addWidget(t, reg, "built-in", "1.2.0")
	ans = resolveOne(t, reg)
	if len(ans.Hits) != 1 {
		t.Fatalf("the answer holds %d hits, want 1", len(ans.Hits))
	}
	if ans.Hits[0].Version != "1.0.0" {
		t.Errorf(
			"the hit is %s, want 1.0.0: the local slot outranks the others",
			ans.Hits[0].Version,
		)
	}
}

// TestAPIRefusals: a slot that is not one of the three, an argument of
// the wrong shape, and an upstream that is not a string each reject
// with the defect named. The upstream slot itself takes no add: it is
// read-only, so "add is the only door in" holds.
func TestAPIRefusals(t *testing.T) {
	var (
		reg = newTestRegistry(t)
		cfg = js.Global().Get("Object").New()
		err error
	)
	if _, err = await(reg.Call("add", "database", toU8(nil), "[]")); err == nil ||
		!strings.Contains(err.Error(), "local, dynamic and built-in") {
		t.Errorf("a bad slot answered %v, want the slots named", err)
	}
	if _, err = await(reg.Call("add", "upstream", toU8(nil), "[]")); err == nil ||
		!strings.Contains(err.Error(), "local, dynamic and built-in") {
		t.Errorf("an add to the upstream answered %v, want a refusal", err)
	}
	if _, err = await(reg.Call("add", "local", "not bytes", "[]")); err == nil ||
		!strings.Contains(err.Error(), "Uint8Array") {
		t.Errorf("a string archive answered %v, want the shape named", err)
	}
	if _, err = await(reg.Call("resolve")); err == nil {
		t.Error("resolve with no ask answered, want a refusal")
	}
	cfg.Set("upstream", 8099)
	if _, err = await(js.Global().Get("uireg").Call("newRegistry", cfg)); err == nil ||
		!strings.Contains(err.Error(), "not a string") {
		t.Errorf("a number upstream answered %v, want the shape named", err)
	}
}

// TestAPIDownUpstreamHidesNoLocalHit is half of phase 3's Done when:
// an upstream that answers nothing — a loopback port no one listens
// on — is an error taken apart, and the local slot's hit still
// answers. The other half, a live hit named to its store, is
// upstream_test.go's.
func TestAPIDownUpstreamHidesNoLocalHit(t *testing.T) {
	var (
		cfg = js.Global().Get("Object").New()
		reg js.Value
		ans uireg.Answer
		err error
	)
	js.Global().Set("uireg", api())
	cfg.Set("upstream", "http://127.0.0.1:1")
	if reg, err = await(js.Global().Get("uireg").Call("newRegistry", cfg)); err != nil {
		t.Fatalf("newRegistry with a down upstream: %v", err)
	}
	addWidget(t, reg, "local", "1.0.0")
	ans = resolveOne(t, reg)
	if len(ans.Hits) != 1 || ans.Hits[0].Version != "1.0.0" {
		t.Fatalf("the answer is %v, want the local hit: a down upstream hides nothing", ans.Hits)
	}
}
