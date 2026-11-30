package registry

import (
	"bytes"
	"embed"
	"errors"
	"io/fs"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/adl-lang/adl-go/adl/gojson"
	"github.com/adl-lang/adl-go/adl/sys/types"

	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/keys"
)

// fixtureFS is the test host's embed: the fixture package of
// testdata/components, in the binary as a host's components would be.
//
//go:embed testdata/components
var fixtureFS embed.FS

// fixtureRoot is the embed with the testdata prefix taken off, so its
// root is the components directory, as a host's fs.Sub would give it.
func fixtureRoot(t *testing.T) fs.FS {
	t.Helper()
	var (
		fsys fs.FS
		err  error
	)
	if fsys, err = fs.Sub(fixtureFS, "testdata/components"); err != nil {
		t.Fatalf("fs.Sub: %v", err)
	}
	return fsys
}

// openFixture opens the built-in store over the embedded fixture.
func openFixture(t *testing.T) *FSStore {
	t.Helper()
	var (
		s   *FSStore
		err error
	)
	if s, err = OpenFS(fixtureRoot(t)); err != nil {
		t.Fatalf("OpenFS: %v", err)
	}
	return s
}

// askFor is one Ask with no user, no roles and no flags, for the
// named types.
func askFor(ts ...uireg.TypeName) uireg.Ask {
	return uireg.MakeAll_Ask(
		ts,
		types.Make_Maybe_nothing[string](),
		[]string{},
		[]string{},
	)
}

// theWidget is the type the fixture renders.
var theWidget = uireg.MakeAll_TypeName("demo", "Widget")

// TestFSStoreResolvesTheFixture is the test host of the plan's phase
// 2: the embed resolves, and every member reads back byte-for-byte.
func TestFSStoreResolvesTheFixture(t *testing.T) {
	var (
		s    = openFixture(t)
		ans  uireg.Answer
		hit  uireg.Hit
		want []byte
		got  []byte
		err  error
	)
	if ans, err = s.Resolve(askFor(theWidget)); err != nil {
		t.Fatalf("Resolve: %v", err)
	}
	if ans.Base != "" {
		t.Errorf("the answer's base is %q, want empty: the base is the adapter's", ans.Base)
	}
	if len(ans.Hits) != 1 {
		t.Fatalf("the answer holds %d hits, want 1", len(ans.Hits))
	}
	hit = ans.Hits[0]
	if hit.Component != "fixture.widget" || hit.Version != "1.2.0" {
		t.Fatalf("the hit is %s %s, want fixture.widget 1.2.0", hit.Component, hit.Version)
	}
	if hit.Key != "demo.Widget" {
		t.Errorf("the hit's key is %q, want the bare key demo.Widget", hit.Key)
	}
	// Every member the manifest names reads back as the bytes of the
	// embed, and hashes to what the manifest says.
	for _, ref := range Members(hit.Manifest) {
		if want, err = fs.ReadFile(fixtureFS, "testdata/components/widget/"+ref.Path); err != nil {
			t.Fatalf("reading the embed's %s: %v", ref.Path, err)
		}
		if got, err = s.Member(hit.Component, hit.Version, ref.Path); err != nil {
			t.Fatalf("Member(%s): %v", ref.Path, err)
		}
		if !bytes.Equal(got, want) {
			t.Errorf("the member %s is not the embed's bytes", ref.Path)
		}
		if HashBytes(got) != ref.Sha256 {
			t.Errorf("the member %s does not hash to the manifest's %s", ref.Path, ref.Sha256)
		}
	}
}

// TestFSStoreIndexAndManifest: the index holds the fixture, and the
// manifest reads back.
func TestFSStoreIndexAndManifest(t *testing.T) {
	var (
		s     = openFixture(t)
		comps []Component
		m     uireg.Manifest
		err   error
	)
	if comps, err = s.Index(); err != nil {
		t.Fatalf("Index: %v", err)
	}
	if len(comps) != 1 || comps[0].Name != "fixture.widget" {
		t.Fatalf("the index is %v, want the one fixture", comps)
	}
	if len(comps[0].Versions) != 1 || comps[0].Versions[0] != "1.2.0" {
		t.Errorf("the versions are %v, want [1.2.0]", comps[0].Versions)
	}
	if m, err = s.Manifest("fixture.widget", "1.2.0"); err != nil {
		t.Fatalf("Manifest: %v", err)
	}
	if m.Name != "fixture.widget" || len(m.Adl) != 1 {
		t.Errorf("the manifest is %s with %d adl members, want fixture.widget with 1", m.Name, len(m.Adl))
	}
	if _, err = s.Manifest("fixture.widget", "9.9.9"); !errors.Is(err, ErrNotFound) {
		t.Errorf("a missing version answers %v, want ErrNotFound", err)
	}
}

// TestFSStoreDerivesBareBindings: with no bindings.json, the table is
// the manifests' bare keys with the seed's range.
func TestFSStoreDerivesBareBindings(t *testing.T) {
	var (
		s   = openFixture(t)
		bs  []uireg.Binding
		err error
	)
	if bs, err = s.Bindings(); err != nil {
		t.Fatalf("Bindings: %v", err)
	}
	if len(bs) != 1 {
		t.Fatalf("the table holds %d bindings, want 1", len(bs))
	}
	if KeyOf(bs[0]).String() != "demo.Widget" {
		t.Errorf("the key is %s, want demo.Widget", KeyOf(bs[0]).String())
	}
	if bs[0].Component != "fixture.widget" || bs[0].VersionRange != "^1.0.0" {
		t.Errorf(
			"the binding is %s %s, want fixture.widget ^1.0.0",
			bs[0].Component, bs[0].VersionRange,
		)
	}
}

// TestFSStoreMemberMisses: a version or a member the store does not
// hold answers ErrNotFound, and a path outside the manifest is never
// read.
func TestFSStoreMemberMisses(t *testing.T) {
	var (
		s   = openFixture(t)
		err error
	)
	if _, err = s.Member("fixture.widget", "9.9.9", "component.js"); !errors.Is(err, ErrNotFound) {
		t.Errorf("a missing version answers %v, want ErrNotFound", err)
	}
	if _, err = s.Member("fixture.widget", "1.2.0", "manifest.json"); !errors.Is(err, ErrNotFound) {
		t.Errorf("manifest.json answers %v, want ErrNotFound: the adapter encodes it", err)
	}
	if _, err = s.Member("fixture.widget", "1.2.0", "../widget/component.js"); !errors.Is(err, ErrNotFound) {
		t.Errorf("a climbing path answers %v, want ErrNotFound", err)
	}
}

// mapPackage writes one unpacked package into a MapFS under dir, as
// `uireg pack --unpacked` does, with go/pack's digest rule.
func mapPackage(t *testing.T, fsys fstest.MapFS, dir, name, version string, renders []uireg.TypeName) {
	t.Helper()
	var (
		js   = []byte("export default {api:'1',veditor(){return null}};\n")
		m    uireg.Manifest
		data []byte
		err  error
	)
	m = uireg.MakeAll_Manifest(
		name,
		version,
		"a package of the built-in store's test",
		"1",
		renders,
		[]string{},
		[]string{},
		uireg.MakeAll_FileRef("component.js", HashBytes(js), uint64(len(js))),
		types.Make_Maybe_nothing[uireg.FileRef](),
		[]uireg.FileRef{},
	)
	if data, err = gojson.Marshal(&m, uireg.Encode_Manifest); err != nil {
		t.Fatalf("the manifest: %v", err)
	}
	fsys[dir+"/manifest.json"] = &fstest.MapFile{
		Data: data,
	}
	fsys[dir+"/component.js"] = &fstest.MapFile{
		Data: js,
	}
}

// TestFSStoreRefusesABadDigest: a member whose bytes do not match its
// manifest fails the open, and the refusal names the member.
func TestFSStoreRefusesABadDigest(t *testing.T) {
	var (
		fsys = fstest.MapFS{}
		err  error
	)
	mapPackage(t, fsys, "widget", "fixture.widget", "1.0.0", []uireg.TypeName{theWidget})
	fsys["widget/component.js"] = &fstest.MapFile{
		Data: []byte("export default {};\n"),
	}
	if _, err = OpenFS(fsys); err == nil {
		t.Fatal("OpenFS took the broken embed, want a refusal")
	}
	if !strings.Contains(err.Error(), "component.js") {
		t.Errorf("the refusal is %q, want the member named", err)
	}
}

// TestFSStoreRefusesAnExtraMember: a file the manifest does not name
// fails the open, named.
func TestFSStoreRefusesAnExtraMember(t *testing.T) {
	var (
		fsys = fstest.MapFS{}
		err  error
	)
	mapPackage(t, fsys, "widget", "fixture.widget", "1.0.0", []uireg.TypeName{theWidget})
	fsys["widget/extra.js"] = &fstest.MapFile{
		Data: []byte("//\n"),
	}
	if _, err = OpenFS(fsys); err == nil || !strings.Contains(err.Error(), "extra.js") {
		t.Errorf("the refusal is %v, want extra.js named", err)
	}
}

// TestFSStoreRefusesADirectoryWithNoManifest: an embed is fixed at
// build time, so a directory that is not a package is a defect, not a
// skip.
func TestFSStoreRefusesADirectoryWithNoManifest(t *testing.T) {
	var (
		fsys = fstest.MapFS{}
		err  error
	)
	mapPackage(t, fsys, "widget", "fixture.widget", "1.0.0", []uireg.TypeName{theWidget})
	fsys["notes/README.md"] = &fstest.MapFile{
		Data: []byte("# notes\n"),
	}
	if _, err = OpenFS(fsys); err == nil || !strings.Contains(err.Error(), "manifest.json") {
		t.Errorf("the refusal is %v, want manifest.json named", err)
	}
}

// TestFSStoreRefusesADuplicateVersion: one name and version in two
// directories is a defect of the embed, refused at the open.
func TestFSStoreRefusesADuplicateVersion(t *testing.T) {
	var (
		fsys = fstest.MapFS{}
		err  error
	)
	mapPackage(t, fsys, "one", "fixture.widget", "1.0.0", []uireg.TypeName{theWidget})
	mapPackage(t, fsys, "two", "fixture.widget", "1.0.0", []uireg.TypeName{theWidget})
	if _, err = OpenFS(fsys); err == nil || !strings.Contains(err.Error(), "both hold") {
		t.Errorf("the refusal is %v, want the two directories named", err)
	}
}

// TestFSStoreFirstPackageBindsTheSharedKey: two packages that render
// one type derive one binding, and directory order decides it, as the
// seed's first component does.
func TestFSStoreFirstPackageBindsTheSharedKey(t *testing.T) {
	var (
		fsys = fstest.MapFS{}
		s    *FSStore
		bs   []uireg.Binding
		err  error
	)
	mapPackage(t, fsys, "a_widget", "fixture.widget.a", "1.0.0", []uireg.TypeName{theWidget})
	mapPackage(t, fsys, "b_widget", "fixture.widget.b", "1.0.0", []uireg.TypeName{theWidget})
	if s, err = OpenFS(fsys); err != nil {
		t.Fatalf("OpenFS: %v", err)
	}
	if bs, err = s.Bindings(); err != nil {
		t.Fatalf("Bindings: %v", err)
	}
	if len(bs) != 1 || bs[0].Component != "fixture.widget.a" {
		t.Errorf("the table is %v, want the one binding of a_widget", bs)
	}
}

// TestFSStoreBindingsFileOverrides: a bindings.json beside the
// packages replaces the derived table whole.
func TestFSStoreBindingsFileOverrides(t *testing.T) {
	var (
		fsys  = fstest.MapFS{}
		other = uireg.MakeAll_TypeName("demo", "Other")
		s     *FSStore
		bs    []uireg.Binding
		ans   uireg.Answer
		data  []byte
		err   error
	)
	mapPackage(t, fsys, "widget", "fixture.widget", "1.0.0", []uireg.TypeName{theWidget})
	if data, err = gojson.Marshal(&[]uireg.Binding{
		BindingOf(keys.Bare(other), "fixture.widget", "*"),
	}, func(w *gojson.Writer, v *[]uireg.Binding) error {
		return gojson.EncodeVector(w, v, uireg.Encode_Binding)
	}); err != nil {
		t.Fatalf("the bindings: %v", err)
	}
	fsys["bindings.json"] = &fstest.MapFile{
		Data: data,
	}
	if s, err = OpenFS(fsys); err != nil {
		t.Fatalf("OpenFS: %v", err)
	}
	if bs, err = s.Bindings(); err != nil {
		t.Fatalf("Bindings: %v", err)
	}
	if len(bs) != 1 || KeyOf(bs[0]).String() != "demo.Other" {
		t.Fatalf("the table is %v, want the file's one binding", bs)
	}
	// The derived bare key is gone: the file replaces, it does not add.
	if ans, err = s.Resolve(askFor(theWidget, other)); err != nil {
		t.Fatalf("Resolve: %v", err)
	}
	if len(ans.Hits) != 1 || ans.Hits[0].Key != "demo.Other" {
		t.Errorf("the hits are %v, want demo.Other alone", ans.Hits)
	}
}

// TestFSStoreRefusesABadBindingsFile: a binding the resolution rule
// could not read fails the open: the store is read-only, so a bad
// line can never be rebound away.
func TestFSStoreRefusesABadBindingsFile(t *testing.T) {
	var (
		fsys = fstest.MapFS{}
		data []byte
		err  error
	)
	mapPackage(t, fsys, "widget", "fixture.widget", "1.0.0", []uireg.TypeName{theWidget})
	if data, err = gojson.Marshal(&[]uireg.Binding{
		BindingOf(keys.Bare(theWidget), "fixture.widget", ">=1.0.0"),
	}, func(w *gojson.Writer, v *[]uireg.Binding) error {
		return gojson.EncodeVector(w, v, uireg.Encode_Binding)
	}); err != nil {
		t.Fatalf("the bindings: %v", err)
	}
	fsys["bindings.json"] = &fstest.MapFile{
		Data: data,
	}
	if _, err = OpenFS(fsys); err == nil || !strings.Contains(err.Error(), "bindings.json") {
		t.Errorf("the refusal is %v, want bindings.json named", err)
	}
}

// TestFSStoreEmpty: an fs with no package directory is a legal empty
// store.
func TestFSStoreEmpty(t *testing.T) {
	var (
		s   *FSStore
		ans uireg.Answer
		err error
	)
	if s, err = OpenFS(fstest.MapFS{}); err != nil {
		t.Fatalf("OpenFS: %v", err)
	}
	if ans, err = s.Resolve(askFor(theWidget)); err != nil {
		t.Fatalf("Resolve: %v", err)
	}
	if len(ans.Hits) != 0 {
		t.Errorf("an empty store answered %v", ans.Hits)
	}
}
