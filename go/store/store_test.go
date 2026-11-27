package store

import (
	"errors"
	"os"
	"path/filepath"
	"testing"

	"github.com/adl-lang/adl-go/adl/sys/types"

	"uireg/adl/uireg"
)

// manifestFor builds the manifest of one version: one ES module, no
// styles, and one .adl. The bytes are the strings given, so a case
// reads as "this component, with this module text".
func manifestFor(name, ver, js, adl string) (uireg.Manifest, map[string][]byte) {
	var files = map[string][]byte{
		"component.js":     []byte(js),
		"ui_cust_comp.adl": []byte(adl),
	}
	return uireg.MakeAll_Manifest(
		name,
		ver,
		"a component, for a test",
		"1",
		[]uireg.TypeName{
			uireg.MakeAll_TypeName("ui_cust_comp", "Geoloc"),
		},
		[]string{"mapWidget"},
		[]string{"solid-js"},
		uireg.MakeAll_FileRef("component.js", HashBytes([]byte(js)), uint64(len(js))),
		types.Make_Maybe_nothing[uireg.FileRef](),
		[]uireg.FileRef{
			uireg.MakeAll_FileRef("ui_cust_comp.adl", HashBytes([]byte(adl)), uint64(len(adl))),
		},
	), files
}

// put publishes one version and fails the test when the store refuses
// it.
func put(t *testing.T, s *Store, name, ver, js string) {
	t.Helper()
	var (
		m     uireg.Manifest
		files map[string][]byte
		err   error
	)
	m, files = manifestFor(name, ver, js, "module ui_cust_comp { struct Geoloc { Double lat; Double long; }; };")
	if err = s.Put(m, files); err != nil {
		t.Fatalf("Put(%s %s): %v", name, ver, err)
	}
}

// openTemp opens a store on a fresh directory.
func openTemp(t *testing.T) *Store {
	t.Helper()
	var (
		s   *Store
		err error
	)
	if s, err = Open(t.TempDir()); err != nil {
		t.Fatalf("Open: %v", err)
	}
	return s
}

// TestPutThenGet publishes one version and reads it back, from the
// memory and from the tree.
func TestPutThenGet(t *testing.T) {
	var (
		s    = openTemp(t)
		v    Version
		s2   *Store
		data []byte
		err  error
	)
	put(t, s, "ui_cust_comp.Geoloc", "1.0.0", "export default {api:'1'}")
	if v, err = s.Get("ui_cust_comp.Geoloc", "1.0.0"); err != nil {
		t.Fatalf("Get: %v", err)
	}
	if v.Manifest.Version != "1.0.0" {
		t.Errorf("the version read back is %q, want %q", v.Manifest.Version, "1.0.0")
	}
	if v.Files["component.js"] != HashBytes([]byte("export default {api:'1'}")) {
		t.Errorf("files.json names %q for component.js", v.Files["component.js"])
	}
	if data, err = s.File("ui_cust_comp.Geoloc", "1.0.0", "component.js"); err != nil {
		t.Fatalf("File: %v", err)
	}
	if string(data) != "export default {api:'1'}" {
		t.Errorf("File read %q", string(data))
	}
	// The tree is the whole state: a second Open reads the same
	// version with no help from the first store.
	if s2, err = Open(s.Root()); err != nil {
		t.Fatalf("Open again: %v", err)
	}
	if v, err = s2.Get("ui_cust_comp.Geoloc", "1.0.0"); err != nil {
		t.Fatalf("Get after a second Open: %v", err)
	}
	if v.Manifest.Api != "1" {
		t.Errorf("the api read back is %q, want %q", v.Manifest.Api, "1")
	}
	for _, p := range []string{
		"index.json",
		filepath.Join("c", "ui_cust_comp.Geoloc", "1.0.0", "manifest.json"),
		filepath.Join("c", "ui_cust_comp.Geoloc", "1.0.0", "files.json"),
	} {
		if _, err = os.Stat(filepath.Join(s.Root(), p)); err != nil {
			t.Errorf("the tree has no %s: %v", p, err)
		}
	}
}

// TestPutRefusesASecondPublish is prd section 3.2: a version is
// published once, and the refusal names the hash the registry holds.
func TestPutRefusesASecondPublish(t *testing.T) {
	var (
		s     = openTemp(t)
		dup   *DuplicateError
		m     uireg.Manifest
		files map[string][]byte
		err   error
	)
	put(t, s, "ui_cust_comp.Geoloc", "1.0.0", "the first bytes")
	m, files = manifestFor("ui_cust_comp.Geoloc", "1.0.0", "other bytes", "module ui_cust_comp {};")
	if err = s.Put(m, files); err == nil {
		t.Fatal("the second publish of 1.0.0 was accepted")
	}
	if !errors.As(err, &dup) {
		t.Fatalf("the refusal is %T, want a *DuplicateError: %v", err, err)
	}
	if dup.Sha256 != HashBytes([]byte("the first bytes")) {
		t.Errorf("the refusal names the hash %s, want the stored %s",
			dup.Sha256, HashBytes([]byte("the first bytes")))
	}
	if dup.Name != "ui_cust_comp.Geoloc" || dup.Version != "1.0.0" {
		t.Errorf("the refusal names %s %s", dup.Name, dup.Version)
	}
	// The refused publish changed nothing.
	var v Version
	if v, err = s.Get("ui_cust_comp.Geoloc", "1.0.0"); err != nil {
		t.Fatalf("Get: %v", err)
	}
	if v.Files["component.js"] != HashBytes([]byte("the first bytes")) {
		t.Error("the refused publish changed the version it refused")
	}
}

// TestPutSharesABlob is prd section 6: the blobs are shared, so a
// second version whose component.js did not change costs no new blob
// and no second write.
func TestPutSharesABlob(t *testing.T) {
	var (
		s     = openTemp(t)
		js    = "export default {api:'1'}"
		path  string
		first os.FileInfo
		again os.FileInfo
		blobs []string
		err   error
	)
	put(t, s, "ui_cust_comp.Geoloc", "1.0.0", js)
	path = blobPath(s.Root(), HashBytes([]byte(js)))
	if first, err = os.Stat(path); err != nil {
		t.Fatalf("the blob of 1.0.0 is absent: %v", err)
	}
	put(t, s, "ui_cust_comp.Geoloc", "1.1.0", js)
	if again, err = os.Stat(path); err != nil {
		t.Fatalf("the blob is absent after the second publish: %v", err)
	}
	// Every write goes through a temporary file and a rename, so a
	// second write would be a second file. The same file is the
	// witness that the store wrote the blob once.
	if !os.SameFile(first, again) {
		t.Error("the shared blob was written a second time")
	}
	if blobs, err = filepath.Glob(filepath.Join(s.Root(), "blobs", "sha256", "*", "*")); err != nil {
		t.Fatalf("Glob: %v", err)
	}
	// Two members, shared by both versions: the module and the .adl.
	if len(blobs) != 2 {
		t.Errorf("the store holds %d blobs, want 2: %v", len(blobs), blobs)
	}
}

// TestPutChecksTheMembers refuses a manifest that does not describe
// the bytes it is published with.
func TestPutChecksTheMembers(t *testing.T) {
	var cases = []struct {
		what   string
		change func(m *uireg.Manifest, files map[string][]byte)
	}{
		{
			what: "a hash that is not the bytes",
			change: func(m *uireg.Manifest, files map[string][]byte) {
				m.JsModule = uireg.MakeAll_FileRef("component.js", HashBytes([]byte("other")), m.JsModule.Size)
			},
		},
		{
			what: "a size that is not the bytes",
			change: func(m *uireg.Manifest, files map[string][]byte) {
				m.JsModule = uireg.MakeAll_FileRef("component.js", m.JsModule.Sha256, 1)
			},
		},
		{
			what: "a member the publish does not hold",
			change: func(m *uireg.Manifest, files map[string][]byte) {
				delete(files, "component.js")
			},
		},
		{
			what: "a member the manifest does not name",
			change: func(m *uireg.Manifest, files map[string][]byte) {
				files["extra.js"] = []byte("x")
			},
		},
		{
			what: "a name with a path separator",
			change: func(m *uireg.Manifest, files map[string][]byte) {
				m.Name = "ui_cust_comp/Geoloc"
			},
		},
		{
			what: "a name that is not the pattern",
			change: func(m *uireg.Manifest, files map[string][]byte) {
				m.Name = "../escape"
			},
		},
		{
			what: "a version that is not semver",
			change: func(m *uireg.Manifest, files map[string][]byte) {
				m.Version = "1.0"
			},
		},
	}
	for _, c := range cases {
		t.Run(c.what, func(t *testing.T) {
			var (
				s     = openTemp(t)
				m     uireg.Manifest
				files map[string][]byte
				err   error
			)
			m, files = manifestFor("ui_cust_comp.Geoloc", "1.0.0", "export default {}", "module ui_cust_comp {};")
			c.change(&m, files)
			if err = s.Put(m, files); err == nil {
				t.Fatal("the publish was accepted")
			}
			if len(s.Index()) != 0 {
				t.Errorf("the refused publish left %v in the index", s.Index())
			}
		})
	}
}

// TestFileLooksUpInFilesJson is prd section 13.7: a member's path is
// looked up in files.json and never joined onto a directory, so a
// path from a request cannot name a file the version does not hold.
func TestFileLooksUpInFilesJson(t *testing.T) {
	var (
		s   = openTemp(t)
		err error
	)
	put(t, s, "ui_cust_comp.Geoloc", "1.0.0", "export default {}")
	for _, p := range []string{
		"../../bindings.json",
		"/etc/passwd",
		"manifest.json",
		"component.js.map",
	} {
		if _, err = s.File("ui_cust_comp.Geoloc", "1.0.0", p); !errors.Is(err, ErrNotFound) {
			t.Errorf("File(%q): the error is %v, want ErrNotFound", p, err)
		}
	}
}

// TestCheckName holds prd section 3.2's pattern. The name is the
// directory under c/, so a name that holds a path separator is
// refused before it becomes a path.
func TestCheckName(t *testing.T) {
	var cases = []struct {
		name string
		ok   bool
	}{
		{name: "ui_cust_comp.Geoloc", ok: true},
		{name: "ui_cust_comp.Geoloc.leaflet", ok: true},
		{name: "_private.Thing", ok: true},
		{name: "ui_cust_comp", ok: true},
		{name: "ui_cust_comp.Geoloc_2", ok: true},
		{name: "", ok: false},
		{name: "Geoloc", ok: false},
		{name: "ui_cust_comp/Geoloc", ok: false},
		{name: "../escape", ok: false},
		{name: "ui_cust_comp..Geoloc", ok: false},
		{name: ".Geoloc", ok: false},
		{name: "ui_cust_comp.", ok: false},
		{name: "ui cust comp.Geoloc", ok: false},
		{name: "2geoloc", ok: false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			var err = CheckName(c.name)
			if c.ok && err != nil {
				t.Errorf("CheckName(%q): %v", c.name, err)
			}
			if !c.ok && err == nil {
				t.Errorf("CheckName(%q): accepted", c.name)
			}
		})
	}
}

// TestLatest reads the highest version a range matches.
func TestLatest(t *testing.T) {
	var (
		s = openTemp(t)
		v Version
	)
	for _, ver := range []string{"1.0.0", "1.1.0", "1.1.3", "2.0.0", "2.1.0"} {
		put(t, s, "ui_cust_comp.Geoloc", ver, "export default {v:'"+ver+"'}")
	}
	var cases = []struct {
		rng  string
		want string
	}{
		{rng: "*", want: "2.1.0"},
		{rng: "^1.0.0", want: "1.1.3"},
		{rng: "^2.0.0", want: "2.1.0"},
		{rng: "~1.1.0", want: "1.1.3"},
		{rng: "1.1.0", want: "1.1.0"},
	}
	for _, c := range cases {
		t.Run(c.rng, func(t *testing.T) {
			var err error
			if v, err = s.Latest("ui_cust_comp.Geoloc", c.rng); err != nil {
				t.Fatalf("Latest(%q): %v", c.rng, err)
			}
			if v.Manifest.Version != c.want {
				t.Errorf("Latest(%q): got %s, want %s", c.rng, v.Manifest.Version, c.want)
			}
		})
	}
	var err error
	if _, err = s.Latest("ui_cust_comp.Geoloc", "^3.0.0"); !errors.Is(err, ErrNotFound) {
		t.Errorf("Latest(^3.0.0): the error is %v, want ErrNotFound", err)
	}
	if _, err = s.Latest("no.such.component", "*"); !errors.Is(err, ErrNotFound) {
		t.Errorf("Latest of an unknown component: the error is %v, want ErrNotFound", err)
	}
}

// TestWriteBlobRefusesWrongBytes is the blob's one invariant: the
// name is the hash of the bytes.
func TestWriteBlobRefusesWrongBytes(t *testing.T) {
	var (
		root  = t.TempDir()
		wrote bool
		err   error
	)
	if _, err = writeBlob(root, HashBytes([]byte("a")), []byte("b")); err == nil {
		t.Error("a blob whose bytes are not its name was written")
	}
	if _, err = writeBlob(root, "not a hash", []byte("b")); err == nil {
		t.Error("a blob with a name that is not a hash was written")
	}
	if wrote, err = writeBlob(root, HashBytes([]byte("b")), []byte("b")); err != nil || !wrote {
		t.Fatalf("writeBlob: wrote=%v err=%v", wrote, err)
	}
	if wrote, err = writeBlob(root, HashBytes([]byte("b")), []byte("b")); err != nil || wrote {
		t.Errorf("the second write of one blob: wrote=%v err=%v", wrote, err)
	}
}

// TestIndex is the order of index.json: by name, and the versions
// lowest first.
func TestIndex(t *testing.T) {
	var (
		s   = openTemp(t)
		got = []Component{}
	)
	put(t, s, "ui_cust_comp.Geoloc", "1.10.0", "a")
	put(t, s, "ui_cust_comp.Geoloc", "1.2.0", "b")
	put(t, s, "a_comp.Thing", "1.0.0", "c")
	got = s.Index()
	if len(got) != 2 || got[0].Name != "a_comp.Thing" || got[1].Name != "ui_cust_comp.Geoloc" {
		t.Fatalf("the index is %v", got)
	}
	if got[1].Versions[0] != "1.2.0" || got[1].Versions[1] != "1.10.0" {
		t.Errorf("the versions are %v, want 1.2.0 then 1.10.0", got[1].Versions)
	}
}
