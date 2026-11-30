//go:build js && wasm

package main

// Phase 3's live case of docs/features/009-wasm-registry/plan.md: the
// module, under Node, against a real registry over HTTP, crossing the
// fetch path a page gives the module.
//
// The harness is `task wasm:test:upstream`, test/upstream.sh: it
// serves a fresh root seeded with the library's fixture, names it in
// UIREG_TEST_UPSTREAM, and runs these tests under
// test/node_exec_fetch.sh — under plain Node, net/http turns fetch off
// and rides an in-process fake network (go.dev/issue/57613), so a
// registry on a real port is out of reach; the wrapper turns fetch
// back on. With no registry named, the tests skip, so a plain
// `task wasm:test` stays green offline.

import (
	"bytes"
	"os"
	"slices"
	"testing"

	"syscall/js"

	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry"
)

// liveUpstream is the registry the harness started, or a skip.
func liveUpstream(t *testing.T) string {
	t.Helper()
	var url = os.Getenv("UIREG_TEST_UPSTREAM")
	if url == "" {
		t.Skip("no live registry: UIREG_TEST_UPSTREAM is empty; `task wasm:test:upstream` runs this case")
	}
	return url
}

// TestAPIUpstreamHitNamesItsStore is the other half of phase 3's Done
// when: a resolve with empty slots answers the upstream's fixture, the
// index names the hit to the "upstream" store, and a member crosses
// only after the digest re-check.
func TestAPIUpstreamHitNamesItsStore(t *testing.T) {
	var (
		url  = liveUpstream(t)
		cfg  = js.Global().Get("Object").New()
		reg  js.Value
		ans  uireg.Answer
		body indexBody
		got  js.Value
		data []byte
		err  error
	)
	js.Global().Set("uireg", api())
	cfg.Set("upstream", url)
	if reg, err = await(js.Global().Get("uireg").Call("newRegistry", cfg)); err != nil {
		t.Fatalf("newRegistry with the live upstream: %v", err)
	}

	// The resolve: the three fed slots are empty, so the one hit is the
	// upstream's, and the base stays empty — there is no URL to fill.
	ans = resolveOne(t, reg)
	if len(ans.Hits) != 1 {
		t.Fatalf("the answer holds %d hits, want the upstream's one", len(ans.Hits))
	}
	if ans.Hits[0].Component != "fixture.widget" || ans.Hits[0].Version != "1.2.0" {
		t.Fatalf("the hit is %s %s, want fixture.widget 1.2.0",
			ans.Hits[0].Component, ans.Hits[0].Version)
	}
	if ans.Base != "" {
		t.Errorf("the answer's base is %q, want empty", ans.Base)
	}

	// The index names the store that answered.
	if got, err = await(reg.Call("index")); err != nil {
		t.Fatalf("index: %v", err)
	}
	if err = unmarshalIndex(got.String(), &body); err != nil {
		t.Fatalf("index's answer: %v", err)
	}
	if len(body.Components) != 1 || body.Components[0].Name != "fixture.widget" {
		t.Fatalf("the index is %v, want the upstream's fixture.widget", body.Components)
	}
	if !slices.Equal(body.Components[0].Stores, []string{"upstream"}) {
		t.Errorf("the stores are %v, want [upstream]", body.Components[0].Stores)
	}

	// Every member crosses as the manifest's bytes: the module hashes
	// what the upstream served before a byte reaches the caller.
	for _, ref := range registry.Members(ans.Hits[0].Manifest) {
		if got, err = await(reg.Call("member", "fixture.widget", "1.2.0", ref.Path)); err != nil {
			t.Fatalf("member(%s): %v", ref.Path, err)
		}
		data = make([]byte, got.Get("length").Int())
		js.CopyBytesToGo(data, got)
		if registry.HashBytes(data) != ref.Sha256 {
			t.Errorf("the member %s is not the manifest's bytes", ref.Path)
		}
	}
	if _, err = await(reg.Call("member", "fixture.widget", "1.2.0", "no-such.js")); err == nil {
		t.Error("member answered a path the manifest does not name")
	}
}

// TestAPIUpstreamLocalOutranksIt: the same version in the local slot
// and the upstream answers local's bytes — the upstream is the last
// slot, so a host's override is never buried.
func TestAPIUpstreamLocalOutranksIt(t *testing.T) {
	var (
		url   = liveUpstream(t)
		cfg   = js.Global().Get("Object").New()
		files = testFiles()
		reg   js.Value
		ans   uireg.Answer
		got   js.Value
		data  []byte
		err   error
	)
	js.Global().Set("uireg", api())
	cfg.Set("upstream", url)
	if reg, err = await(js.Global().Get("uireg").Call("newRegistry", cfg)); err != nil {
		t.Fatalf("newRegistry with the live upstream: %v", err)
	}
	// The local widget answers the same type as the fixture, under its
	// own name, bound to its bare key.
	addWidget(t, reg, "local", "1.0.0")
	ans = resolveOne(t, reg)
	if len(ans.Hits) != 1 {
		t.Fatalf("the answer holds %d hits, want 1", len(ans.Hits))
	}
	if ans.Hits[0].Component != "fixture.widget" || ans.Hits[0].Version != "1.0.0" {
		t.Fatalf("the hit is %s %s, want the local 1.0.0: local outranks the upstream",
			ans.Hits[0].Component, ans.Hits[0].Version)
	}
	if got, err = await(reg.Call("member", "fixture.widget", "1.0.0", "component.js")); err != nil {
		t.Fatalf("member: %v", err)
	}
	data = make([]byte, got.Get("length").Int())
	js.CopyBytesToGo(data, got)
	if !bytes.Equal(data, files["component.js"]) {
		t.Error("the member is not the local slot's bytes")
	}
}
