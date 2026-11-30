package registry

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"errors"
	"slices"
	"strings"
	"testing"

	"github.com/adl-lang/adl-go/adl/gojson"
	"github.com/adl-lang/adl-go/adl/sys/types"

	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/keys"
)

// dynManifest is one manifest over the files given, with go/pack's
// digest rule, for the dynamic store's tests.
func dynManifest(t *testing.T, name, version string, files map[string][]byte) uireg.Manifest {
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
		adl = append(adl, uireg.MakeAll_FileRef(p, HashBytes(files[p]), uint64(len(files[p]))))
	}
	return uireg.MakeAll_Manifest(
		name,
		version,
		"a package of the dynamic store's test",
		"1",
		[]uireg.TypeName{theWidget},
		[]string{},
		[]string{},
		uireg.MakeAll_FileRef(
			"component.js",
			HashBytes(files["component.js"]),
			uint64(len(files["component.js"])),
		),
		types.Make_Maybe_nothing[uireg.FileRef](),
		adl,
	)
}

// dynArchive packs one component as the gzipped tar `uireg pack`
// writes: manifest.json, and the members beside it, in name order.
func dynArchive(t *testing.T, m uireg.Manifest, files map[string][]byte) []byte {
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

// dynFiles is the members of one small package, less manifest.json.
func dynFiles() map[string][]byte {
	return map[string][]byte{
		"component.js": []byte("export default {api:'1',veditor(){return null}};\n"),
		"adl/demo.adl": []byte("module demo { struct Widget { String s; }; };\n"),
	}
}

// addWidget adds the test package to the store, bound to its bare key,
// and answers the manifest the store kept.
func addWidget(t *testing.T, s *DynStore, version string) uireg.Manifest {
	t.Helper()
	var (
		files = dynFiles()
		m     = dynManifest(t, "fixture.widget", version, files)
		kept  uireg.Manifest
		err   error
	)
	if kept, err = s.Add(dynArchive(t, m, files), []uireg.Binding{
		BindingOf(keys.Bare(theWidget), "fixture.widget", "^1.0.0"),
	}); err != nil {
		t.Fatalf("Add: %v", err)
	}
	return kept
}

// TestDynStoreAddResolves is the plan's first done-when: an added
// package resolves, and every member reads back byte-for-byte.
func TestDynStoreAddResolves(t *testing.T) {
	var (
		s     = NewDynStore()
		files = dynFiles()
		kept  = addWidget(t, s, "1.2.0")
		ans   uireg.Answer
		hit   uireg.Hit
		comps []Component
		got   []byte
		err   error
	)
	if kept.Name != "fixture.widget" || kept.Version != "1.2.0" {
		t.Fatalf("Add kept %s %s, want fixture.widget 1.2.0", kept.Name, kept.Version)
	}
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
	for _, ref := range Members(hit.Manifest) {
		if got, err = s.Member(hit.Component, hit.Version, ref.Path); err != nil {
			t.Fatalf("Member(%s): %v", ref.Path, err)
		}
		if !bytes.Equal(got, files[ref.Path]) {
			t.Errorf("the member %s is not the archive's bytes", ref.Path)
		}
	}
	if comps, err = s.Index(); err != nil {
		t.Fatalf("Index: %v", err)
	}
	if len(comps) != 1 || comps[0].Name != "fixture.widget" {
		t.Errorf("the index is %v, want the one added package", comps)
	}
}

// TestDynStoreRemoveMisses is the plan's second done-when: a removed
// package misses, and its bindings are gone with it.
func TestDynStoreRemoveMisses(t *testing.T) {
	var (
		s   = NewDynStore()
		ans uireg.Answer
		bs  []uireg.Binding
		err error
	)
	addWidget(t, s, "1.2.0")
	if !s.Remove("fixture.widget", "1.2.0") {
		t.Fatal("Remove answered false for a version the store holds")
	}
	if s.Remove("fixture.widget", "1.2.0") {
		t.Error("a second Remove answered true, want false: the version is gone")
	}
	if ans, err = s.Resolve(askFor(theWidget)); err != nil {
		t.Fatalf("Resolve: %v", err)
	}
	if len(ans.Hits) != 0 {
		t.Errorf("a removed package answered %v, want a miss", ans.Hits)
	}
	if _, err = s.Manifest("fixture.widget", "1.2.0"); !errors.Is(err, ErrNotFound) {
		t.Errorf("Manifest answers %v, want ErrNotFound", err)
	}
	if _, err = s.Member("fixture.widget", "1.2.0", "component.js"); !errors.Is(err, ErrNotFound) {
		t.Errorf("Member answers %v, want ErrNotFound", err)
	}
	if bs, err = s.Bindings(); err != nil {
		t.Fatalf("Bindings: %v", err)
	}
	if len(bs) != 0 {
		t.Errorf("the table still holds %v, want the add's bindings gone", bs)
	}
}

// TestDynStoreRefusesABadDigest is the plan's third done-when: a
// member whose bytes are not the manifest's digest refuses the archive
// whole, with the member named, and the store keeps nothing of it.
func TestDynStoreRefusesABadDigest(t *testing.T) {
	var (
		s     = NewDynStore()
		files = dynFiles()
		m     = dynManifest(t, "fixture.widget", "1.0.0", files)
		comps []Component
		err   error
	)
	// The manifest describes the files above; the archive carries other
	// bytes for the module.
	files["component.js"] = []byte("export default {};\n")
	if _, err = s.Add(dynArchive(t, m, files), nil); err == nil {
		t.Fatal("Add took the broken archive, want a refusal")
	}
	if !strings.Contains(err.Error(), "component.js") {
		t.Errorf("the refusal is %q, want the member named", err)
	}
	if comps, err = s.Index(); err != nil {
		t.Fatalf("Index: %v", err)
	}
	if len(comps) != 0 {
		t.Errorf("the refused archive left %v in the store", comps)
	}
}

// TestDynStoreRefusesADuplicate: a version is immutable, in memory
// too, so a second Add of one name and version is a DuplicateError.
func TestDynStoreRefusesADuplicate(t *testing.T) {
	var (
		s     = NewDynStore()
		files = dynFiles()
		m     = dynManifest(t, "fixture.widget", "1.2.0", files)
		dup   *DuplicateError
		err   error
	)
	addWidget(t, s, "1.2.0")
	if _, err = s.Add(dynArchive(t, m, files), nil); !errors.As(err, &dup) {
		t.Fatalf("the second Add answered %v, want a DuplicateError", err)
	}
}

// TestDynStoreRefusesAForeignBinding: the bindings travel with the
// package, so a binding that names another component is a defect of
// the hand-over.
func TestDynStoreRefusesAForeignBinding(t *testing.T) {
	var (
		s     = NewDynStore()
		files = dynFiles()
		m     = dynManifest(t, "fixture.widget", "1.0.0", files)
		err   error
	)
	if _, err = s.Add(dynArchive(t, m, files), []uireg.Binding{
		BindingOf(keys.Bare(theWidget), "fixture.other", "^1.0.0"),
	}); err == nil || !strings.Contains(err.Error(), "fixture.other") {
		t.Errorf("the add answered %v, want the foreign binding refused", err)
	}
}

// TestDynStoreRebindsAHeldKey: a key has one binding, so a later Add
// that names a held key takes it over, and a Remove of the first
// version then leaves the later binding in place.
func TestDynStoreRebindsAHeldKey(t *testing.T) {
	var (
		s   = NewDynStore()
		ans uireg.Answer
		err error
	)
	addWidget(t, s, "1.0.0")
	addWidget(t, s, "1.1.0")
	s.Remove("fixture.widget", "1.0.0")
	if ans, err = s.Resolve(askFor(theWidget)); err != nil {
		t.Fatalf("Resolve: %v", err)
	}
	if len(ans.Hits) != 1 || ans.Hits[0].Version != "1.1.0" {
		t.Errorf("the hits are %v, want 1.1.0 through the rebound key", ans.Hits)
	}
}

// TestDynStoreRefusesWhatIsNotAPackage: the archive is the publish
// route's gzipped tar, and nothing else reads.
func TestDynStoreRefusesWhatIsNotAPackage(t *testing.T) {
	var (
		s   = NewDynStore()
		err error
	)
	if _, err = s.Add([]byte("not a gzip stream"), nil); err == nil {
		t.Error("Add took what is not a gzip stream")
	}
	if _, err = s.Add(nil, nil); err == nil {
		t.Error("Add took an empty archive")
	}
}
