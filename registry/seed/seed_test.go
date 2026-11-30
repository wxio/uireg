package seed

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/adl-lang/adl-go/adl/gojson"
	"github.com/adl-lang/adl-go/adl/sys/types"

	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/keys"
	"github.com/wxio/uireg/registry"
	"github.com/wxio/uireg/registry/store"
)

// theJS is one component's module. The bytes are not run here: the
// seed never reads a member but to hash it.
const theJS = "export default {api:'1',renders:[],keys:[],veditor(){return null}};\n"

// theAdl is one .adl member: bytes to the registry, prd section 3.4.
const theAdl = "module ui_cust_comp { struct Geoloc { Double lat; Double long; }; };"

// newStore opens a store on a temporary root.
func newStore(t *testing.T) *store.Store {
	t.Helper()
	var (
		st  *store.Store
		err error
	)
	if st, err = store.Open(t.TempDir()); err != nil {
		t.Fatalf("store.Open: %v", err)
	}
	return st
}

// bindingsOf reads the table and fails the test on an error, which
// the disk store never answers.
func bindingsOf(t *testing.T, st *store.Store) []uireg.Binding {
	t.Helper()
	var (
		bs  []uireg.Binding
		err error
	)
	if bs, err = st.Bindings(); err != nil {
		t.Fatalf("Bindings: %v", err)
	}
	return bs
}

// indexOf reads the index and fails the test on an error, which the
// disk store never answers.
func indexOf(t *testing.T, st *store.Store) []registry.Component {
	t.Helper()
	var (
		comps []registry.Component
		err   error
	)
	if comps, err = st.Index(); err != nil {
		t.Fatalf("Index: %v", err)
	}
	return comps
}

// write writes one unpacked package into dir/<sub>, as
// `uireg pack --unpacked` does: a manifest, a module, and one .adl.
//
// `renders` is the types the component draws, so a case can give a
// component two of them and read the two keys the seed binds.
func write(t *testing.T, dir, sub, name, version string, renders []uireg.TypeName) {
	t.Helper()
	var (
		at   = filepath.Join(dir, sub)
		js   = []byte(theJS)
		adl  = []byte(theAdl)
		m    uireg.Manifest
		data []byte
		err  error
	)
	m = uireg.MakeAll_Manifest(
		name,
		version,
		"a bundled component, for a test",
		"1",
		renders,
		[]string{},
		[]string{},
		uireg.MakeAll_FileRef("component.js", registry.HashBytes(js), uint64(len(js))),
		types.Make_Maybe_nothing[uireg.FileRef](),
		[]uireg.FileRef{
			uireg.MakeAll_FileRef("adl/ui_cust_comp.adl", registry.HashBytes(adl), uint64(len(adl))),
		},
	)
	if data, err = gojson.Marshal(&m, uireg.Encode_Manifest); err != nil {
		t.Fatalf("the manifest: %v", err)
	}
	if err = os.MkdirAll(filepath.Join(at, "adl"), 0o755); err != nil {
		t.Fatalf("mkdir: %v", err)
	}
	for member, bytes := range map[string][]byte{
		"manifest.json":        data,
		"component.js":         js,
		"adl/ui_cust_comp.adl": adl,
	} {
		if err = os.WriteFile(filepath.Join(at, filepath.FromSlash(member)), bytes, 0o644); err != nil {
			t.Fatalf("writing %s: %v", member, err)
		}
	}
}

// theGeoloc is the two types the bundled geoloc component renders: its
// own, and the spike page's own declaration of the same fields.
var theGeoloc = []uireg.TypeName{
	uireg.MakeAll_TypeName("ui_cust_comp", "Geoloc"),
	uireg.MakeAll_TypeName("demo", "Geoloc"),
}

// TestSeedPublishesAndBinds: the first run publishes the version and
// binds one bare key per type the component renders.
func TestSeedPublishesAndBinds(t *testing.T) {
	var (
		st  = newStore(t)
		dir = t.TempDir()
		got Result
		err error
	)
	write(t, dir, "geoloc", "ui_cust_comp.Geoloc", "1.0.0", theGeoloc)
	if got, err = Run(st, dir); err != nil {
		t.Fatalf("Run: %v", err)
	}
	if len(got.Skipped) != 0 {
		t.Fatalf("skipped: %v", got.Skipped)
	}
	if len(got.Published) != 1 || got.Published[0] != "ui_cust_comp.Geoloc 1.0.0" {
		t.Errorf("published %v, want the one component", got.Published)
	}
	if len(got.Bound) != 2 {
		t.Errorf("bound %v, want one key per renders entry", got.Bound)
	}
	// The registry holds the version and both keys.
	if _, err = st.Get("ui_cust_comp.Geoloc", "1.0.0"); err != nil {
		t.Errorf("the store does not hold the version: %v", err)
	}
	for _, want := range []string{"ui_cust_comp.Geoloc", "demo.Geoloc"} {
		var found bool
		for _, b := range bindingsOf(t, st) {
			if registry.KeyOf(b).String() == want {
				found = true
				if b.VersionRange != "^1.0.0" {
					t.Errorf("%s has the range %q, want ^1.0.0", want, b.VersionRange)
				}
			}
		}
		if !found {
			t.Errorf("%s is not bound", want)
		}
	}
}

// TestSeedIsIdempotent: a second run publishes nothing and binds
// nothing. A restart of the service is a second run.
func TestSeedIsIdempotent(t *testing.T) {
	var (
		st  = newStore(t)
		dir = t.TempDir()
		got Result
		err error
	)
	write(t, dir, "geoloc", "ui_cust_comp.Geoloc", "1.0.0", theGeoloc)
	if _, err = Run(st, dir); err != nil {
		t.Fatalf("the first run: %v", err)
	}
	if got, err = Run(st, dir); err != nil {
		t.Fatalf("the second run: %v", err)
	}
	if len(got.Published) != 0 {
		t.Errorf("published %v on the second run, want nothing", got.Published)
	}
	if len(got.Bound) != 0 {
		t.Errorf("bound %v on the second run, want nothing", got.Bound)
	}
	if len(got.Held) != 1 {
		t.Errorf("held %v, want the one version it left alone", got.Held)
	}
	if len(bindingsOf(t, st)) != 2 {
		t.Errorf("the second run changed the binding table: %d keys", len(bindingsOf(t, st)))
	}
}

// TestSeedLeavesAMovedBinding: a key a person pointed somewhere else
// stays there. This is the rule that makes the seed safe on a registry
// with a history, prd section 20.2.
func TestSeedLeavesAMovedBinding(t *testing.T) {
	var (
		st    = newStore(t)
		dir   = t.TempDir()
		moved = registry.BindingOf(
			keys.Bare(uireg.MakeAll_TypeName("demo", "Geoloc")),
			"ui_cust_comp.Geoloc.leaflet",
			"^2.0.0",
		)
		err error
	)
	write(t, dir, "geoloc", "ui_cust_comp.Geoloc", "1.0.0", theGeoloc)
	if _, err = Run(st, dir); err != nil {
		t.Fatalf("the first run: %v", err)
	}
	if err = st.Bind(moved); err != nil {
		t.Fatalf("Bind: %v", err)
	}
	if _, err = Run(st, dir); err != nil {
		t.Fatalf("the second run: %v", err)
	}
	for _, b := range bindingsOf(t, st) {
		if registry.KeyOf(b).String() == "demo.Geoloc" && b.Component != "ui_cust_comp.Geoloc.leaflet" {
			t.Errorf("the seed took the key back: it points at %s", b.Component)
		}
	}
}

// TestSeedRefusesABadHash: a member whose bytes do not match its
// manifest is refused, the reason names the member, and nothing is
// published.
func TestSeedRefusesABadHash(t *testing.T) {
	var (
		st  = newStore(t)
		dir = t.TempDir()
		got Result
		err error
	)
	write(t, dir, "geoloc", "ui_cust_comp.Geoloc", "1.0.0", theGeoloc)
	if err = os.WriteFile(
		filepath.Join(dir, "geoloc", "component.js"),
		[]byte("export default {api:'1'};\n"),
		0o644,
	); err != nil {
		t.Fatalf("rewriting the module: %v", err)
	}
	if got, err = Run(st, dir); err != nil {
		t.Fatalf("Run: %v", err)
	}
	if len(got.Published) != 0 {
		t.Errorf("published %v, want nothing", got.Published)
	}
	if len(got.Skipped) != 1 || !strings.Contains(got.Skipped[0], "component.js") {
		t.Fatalf("skipped %v, want one line naming component.js", got.Skipped)
	}
	if len(indexOf(t, st)) != 0 {
		t.Errorf("the store holds %d components, want none", len(indexOf(t, st)))
	}
}

// TestSeedSkipsADirectoryWithNoManifest: manifest.json is what makes a
// directory a component, prd section 20.1. A directory without one is
// named and stepped over, and the others are still registered.
func TestSeedSkipsADirectoryWithNoManifest(t *testing.T) {
	var (
		st  = newStore(t)
		dir = t.TempDir()
		got Result
		err error
	)
	write(t, dir, "geoloc", "ui_cust_comp.Geoloc", "1.0.0", theGeoloc)
	if err = os.MkdirAll(filepath.Join(dir, "notes"), 0o755); err != nil {
		t.Fatalf("mkdir: %v", err)
	}
	if err = os.WriteFile(filepath.Join(dir, "notes", "README.md"), []byte("# notes\n"), 0o644); err != nil {
		t.Fatalf("writing the note: %v", err)
	}
	if got, err = Run(st, dir); err != nil {
		t.Fatalf("Run: %v", err)
	}
	if len(got.Published) != 1 {
		t.Errorf("published %v, want the one component", got.Published)
	}
	if len(got.Skipped) != 1 || !strings.Contains(got.Skipped[0], ManifestMember) {
		t.Errorf("skipped %v, want one line naming %s", got.Skipped, ManifestMember)
	}
}

// TestSeedWithNoDirectory: an absent directory is no error. A registry
// with no bundle is a legal registry, and the service still listens.
func TestSeedWithNoDirectory(t *testing.T) {
	var (
		st  = newStore(t)
		got Result
		err error
	)
	if got, err = Run(st, filepath.Join(t.TempDir(), "nothing-here")); err != nil {
		t.Fatalf("Run on an absent directory: %v", err)
	}
	if !got.Empty() {
		t.Errorf("the result is %+v, want an empty one", got)
	}
	if got, err = Run(st, ""); err != nil {
		t.Fatalf("Run with no directory: %v", err)
	}
	if !got.Empty() {
		t.Errorf("the result is %+v, want an empty one", got)
	}
}

// TestSeedRefusesAMemberTheManifestDoesNotName: a file that arrived in
// the directory after the pack is refused, because a package is what
// its manifest says it is.
func TestSeedRefusesAMemberTheManifestDoesNotName(t *testing.T) {
	var (
		st  = newStore(t)
		dir = t.TempDir()
		got Result
		err error
	)
	write(t, dir, "geoloc", "ui_cust_comp.Geoloc", "1.0.0", theGeoloc)
	if err = os.WriteFile(filepath.Join(dir, "geoloc", "extra.js"), []byte("//\n"), 0o644); err != nil {
		t.Fatalf("writing the extra member: %v", err)
	}
	if got, err = Run(st, dir); err != nil {
		t.Fatalf("Run: %v", err)
	}
	if len(got.Skipped) != 1 || !strings.Contains(got.Skipped[0], "extra.js") {
		t.Errorf("skipped %v, want one line naming extra.js", got.Skipped)
	}
}

// TestSeedTwoComponents: two directories are two components, and the
// keys of each are bound.
func TestSeedTwoComponents(t *testing.T) {
	var (
		st  = newStore(t)
		dir = t.TempDir()
		got Result
		err error
	)
	write(t, dir, "geoloc", "ui_cust_comp.Geoloc", "1.0.0", theGeoloc)
	write(t, dir, "datepicker", "ui_date.Date", "1.0.0", []uireg.TypeName{
		uireg.MakeAll_TypeName("ui_date", "Date"),
		uireg.MakeAll_TypeName("demo", "Date"),
	})
	if got, err = Run(st, dir); err != nil {
		t.Fatalf("Run: %v", err)
	}
	if len(got.Published) != 2 {
		t.Errorf("published %v, want both components", got.Published)
	}
	if len(got.Bound) != 4 {
		t.Errorf("bound %v, want four keys", got.Bound)
	}
	if len(indexOf(t, st)) != 2 {
		t.Errorf("the index holds %d components, want 2", len(indexOf(t, st)))
	}
}

// TestSeedReadsTheManifestAsWritten: the manifest in the directory is
// the ADL JSON of prd section 5.1, which is what `uireg pack` writes.
// A hand-written one with the same shape is read the same way.
func TestSeedReadsTheManifestAsWritten(t *testing.T) {
	var (
		st  = newStore(t)
		dir = t.TempDir()
		raw map[string]any
		at  = filepath.Join(dir, "geoloc", ManifestMember)
		buf []byte
		err error
	)
	write(t, dir, "geoloc", "ui_cust_comp.Geoloc", "1.0.0", theGeoloc)
	if buf, err = os.ReadFile(at); err != nil {
		t.Fatalf("reading the manifest: %v", err)
	}
	if err = json.Unmarshal(buf, &raw); err != nil {
		t.Fatalf("the manifest is not JSON: %v", err)
	}
	for _, field := range []string{"name", "version", "api", "renders", "keys", "jsModule"} {
		if _, ok := raw[field]; !ok {
			t.Errorf("the manifest has no %q, which configures the component", field)
		}
	}
	if _, err = Run(st, dir); err != nil {
		t.Fatalf("Run: %v", err)
	}
}
