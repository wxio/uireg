//go:build js && wasm

package main

// The codec round-trip of PRD section 5 item 4, the first GOOS=js
// case: every type of adl/uireg.adl crosses the js boundary and comes
// back byte-for-byte. The encode is the generated codec's; the
// boundary is the page's own JSON — js.ValueOf in, JSON.parse and
// JSON.stringify inside js, a decode and a re-encode back out.
//
// The runner is Node, through go_js_wasm_exec: `task wasm:test`.

import (
	"testing"

	"syscall/js"

	"github.com/adl-lang/adl-go/adl/gojson"
	"github.com/adl-lang/adl-go/adl/sys/types"

	"github.com/wxio/uireg/registry/adl/uireg"
)

// roundTrip drives one value across the boundary and back.
//
// The js side parses the encoded text and serialises it again, which
// is what a page does with every value it holds. js keeps the
// insertion order of string keys, so the bytes that come back must
// equal the bytes that went in — and the decode of those bytes must
// equal the value that was encoded.
func roundTrip[T any](
	t *testing.T,
	v T,
	enc func(w *gojson.Writer, v *T) error,
	dec func(r *gojson.Reader, v *T) error,
	eq func(a, b *T) bool,
) {
	t.Helper()
	var (
		data   []byte
		jsJSON = js.Global().Get("JSON")
		parsed js.Value
		back   string
		got    T
		again  []byte
		err    error
	)
	if data, err = gojson.Marshal(&v, enc); err != nil {
		t.Fatalf("encode: %v", err)
	}
	parsed = jsJSON.Call("parse", string(data))
	back = jsJSON.Call("stringify", parsed).String()
	if back != string(data) {
		t.Fatalf("js changed the bytes:\n in: %s\nout: %s", data, back)
	}
	if err = gojson.Unmarshal([]byte(back), &got, dec); err != nil {
		t.Fatalf("decode after js: %v", err)
	}
	if !eq(&got, &v) {
		t.Fatalf("decoded value differs:\n in: %#v\nout: %#v", v, got)
	}
	if again, err = gojson.Marshal(&got, enc); err != nil {
		t.Fatalf("re-encode: %v", err)
	}
	if string(again) != string(data) {
		t.Fatalf("re-encode differs:\n in: %s\nout: %s", data, again)
	}
}

// manifest is one value with every field filled: both FileRef lists,
// and the styles branch taken. The sizes stay small, because a js
// Number carries 53 bits and the test must not blame the codec for
// that.
func manifest() uireg.Manifest {
	return uireg.MakeAll_Manifest(
		"geoloc",
		"1.0.0",
		"a point on a map",
		"adl-ui/1",
		[]uireg.TypeName{
			uireg.MakeAll_TypeName("ui_cust_comp", "Geoloc"),
		},
		[]string{"ui_cust_comp.Geoloc"},
		[]string{"react"},
		uireg.MakeAll_FileRef("component.js", "ab12", 2048),
		types.Make_Maybe_just(uireg.MakeAll_FileRef("styles.css", "cd34", 512)),
		[]uireg.FileRef{
			uireg.MakeAll_FileRef("ui_cust_comp.adl", "ef56", 256),
		},
	)
}

func TestCodecRoundTrip(t *testing.T) {
	t.Run("TypeName", func(t *testing.T) {
		roundTrip(t,
			uireg.MakeAll_TypeName("ui_cust_comp", "Geoloc"),
			uireg.Encode_TypeName, uireg.Decode_TypeName, uireg.Equal_TypeName,
		)
	})
	t.Run("FileRef", func(t *testing.T) {
		roundTrip(t,
			uireg.MakeAll_FileRef("component.js", "ab12", 2048),
			uireg.Encode_FileRef, uireg.Decode_FileRef, uireg.Equal_FileRef,
		)
	})
	t.Run("Selector", func(t *testing.T) {
		for _, s := range []uireg.Selector{
			uireg.Make_Selector_user("ana"),
			uireg.Make_Selector_role("admin"),
			uireg.Make_Selector_flag("beta-map"),
			uireg.Make_Selector_everyone(),
		} {
			roundTrip(t, s,
				uireg.Encode_Selector, uireg.Decode_Selector, uireg.Equal_Selector,
			)
		}
	})
	t.Run("Binding", func(t *testing.T) {
		roundTrip(t,
			uireg.MakeAll_Binding(
				uireg.Make_Selector_flag("beta-map"),
				uireg.MakeAll_TypeName("ui_cust_comp", "Geoloc"),
				"geoloc-leaflet",
				"^2.0.0",
			),
			uireg.Encode_Binding, uireg.Decode_Binding, uireg.Equal_Binding,
		)
	})
	t.Run("Manifest", func(t *testing.T) {
		roundTrip(t,
			manifest(),
			uireg.Encode_Manifest, uireg.Decode_Manifest, uireg.Equal_Manifest,
		)
	})
	t.Run("Manifest/noStyles", func(t *testing.T) {
		var (
			m = manifest()
		)
		m.Styles = types.Make_Maybe_nothing[uireg.FileRef]()
		roundTrip(t, m,
			uireg.Encode_Manifest, uireg.Decode_Manifest, uireg.Equal_Manifest,
		)
	})
	t.Run("Ask", func(t *testing.T) {
		roundTrip(t,
			uireg.MakeAll_Ask(
				[]uireg.TypeName{
					uireg.MakeAll_TypeName("ui_cust_comp", "Geoloc"),
				},
				types.Make_Maybe_just("ana"),
				[]string{"admin"},
				[]string{"beta-map"},
			),
			uireg.Encode_Ask, uireg.Decode_Ask, uireg.Equal_Ask,
		)
	})
	t.Run("Answer", func(t *testing.T) {
		roundTrip(t,
			uireg.MakeAll_Answer(
				"",
				[]uireg.Hit{
					uireg.MakeAll_Hit(
						uireg.MakeAll_TypeName("ui_cust_comp", "Geoloc"),
						"ui_cust_comp.Geoloc",
						"geoloc",
						"1.0.0",
						manifest(),
					),
				},
			),
			uireg.Encode_Answer, uireg.Decode_Answer, uireg.Equal_Answer,
		)
	})
}

// TestNamespace proves the global: the api object carries the build's
// label and the constructor, and nothing more. main is not run under
// `go test`, so the test registers the object the way main does.
func TestNamespace(t *testing.T) {
	js.Global().Set("uireg", api())
	var (
		obj   = js.Global().Get("uireg")
		names = js.Global().Get("Object").Call("keys", obj)
	)
	if got := obj.Get("version").String(); got != version {
		t.Fatalf("version is %q", got)
	}
	if got := obj.Get("newRegistry").Type(); got != js.TypeFunction {
		t.Fatalf("newRegistry is a %v, want a function", got)
	}
	if got := names.Length(); got != 2 {
		t.Fatalf(
			"the namespace carries %d names, want version and newRegistry alone: %s",
			got, js.Global().Get("JSON").Call("stringify", names).String(),
		)
	}
}
