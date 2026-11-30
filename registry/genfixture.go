//go:build ignore

// genfixture writes testdata/components/widget/manifest.json from the
// members beside it, with go/pack's digest rule. Run it once, by hand,
// when a member of the fixture changes:
//
//	go run genfixture.go
package main

import (
	"bytes"
	"encoding/json"
	"log"
	"os"
	"path/filepath"

	"github.com/adl-lang/adl-go/adl/gojson"
	"github.com/adl-lang/adl-go/adl/sys/types"

	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry"
)

func main() {
	var (
		dir  = filepath.Join("testdata", "components", "widget")
		js   []byte
		css  []byte
		adl  []byte
		m    uireg.Manifest
		data []byte
		out  bytes.Buffer
		err  error
	)
	if js, err = os.ReadFile(filepath.Join(dir, "component.js")); err != nil {
		log.Fatal(err)
	}
	if css, err = os.ReadFile(filepath.Join(dir, "component.css")); err != nil {
		log.Fatal(err)
	}
	if adl, err = os.ReadFile(filepath.Join(dir, "adl", "demo.adl")); err != nil {
		log.Fatal(err)
	}
	m = uireg.MakeAll_Manifest(
		"fixture.widget",
		"1.2.0",
		"the embedded fixture of the built-in store's test",
		"1",
		[]uireg.TypeName{
			uireg.MakeAll_TypeName("demo", "Widget"),
		},
		[]string{},
		[]string{},
		uireg.MakeAll_FileRef("component.js", registry.HashBytes(js), uint64(len(js))),
		types.Make_Maybe_just(
			uireg.MakeAll_FileRef("component.css", registry.HashBytes(css), uint64(len(css))),
		),
		[]uireg.FileRef{
			uireg.MakeAll_FileRef("adl/demo.adl", registry.HashBytes(adl), uint64(len(adl))),
		},
	)
	if data, err = gojson.Marshal(&m, uireg.Encode_Manifest); err != nil {
		log.Fatal(err)
	}
	if err = json.Indent(&out, data, "", "  "); err != nil {
		log.Fatal(err)
	}
	out.WriteByte('\n')
	if err = os.WriteFile(filepath.Join(dir, "manifest.json"), out.Bytes(), 0o644); err != nil {
		log.Fatal(err)
	}
}
