package pack

import (
	"bytes"
	"os"
	"path/filepath"
	"testing"

	"github.com/wxio/uireg/registry"
	"github.com/wxio/uireg/registry/server"
)

// theConfig is the uireg.json the scaffold writes, less the note.
const theConfig = `{
  "name": "ui_cust_comp.Geoloc",
  "version": "1.0.0",
  "summary": "A custom editor for ui_cust_comp.Geoloc",
  "api": "1",
  "renders": [{"moduleName": "ui_cust_comp", "name": "Geoloc"}],
  "keys": ["geoloc"],
  "peers": ["solid-js", "solid-js/web", "solid-js/store"]
}
`

const (
	theBundle = "export default { api: '1' };\n"
	theStyles = ".geoloc { display: grid; }\n"
	theAdl    = "module ui_cust_comp { struct Geoloc { Double lat; Double long; }; };\n"
)

// component writes a component's directory, with the files the pack
// reads, and answers its path.
func component(t *testing.T, files map[string]string) string {
	t.Helper()
	var (
		dir = t.TempDir()
		err error
	)
	for name, data := range files {
		var full = filepath.Join(dir, filepath.FromSlash(name))
		if err = os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
			t.Fatalf("MkdirAll: %v", err)
		}
		if err = os.WriteFile(full, []byte(data), 0o644); err != nil {
			t.Fatalf("WriteFile %s: %v", name, err)
		}
	}
	return dir
}

// whole is the component every case here packs.
func whole(t *testing.T) string {
	t.Helper()
	return component(t, map[string]string{
		"uireg.json":           theConfig,
		"dist/component.js":    theBundle,
		"dist/component.css":   theStyles,
		"adl/ui_cust_comp.adl": theAdl,
	})
}

// TestBuildReadsTheFourKinds is prd section 3.1: the manifest, the
// module, the styles and the ADL, with the hash of each read off the
// bytes that go in the package.
func TestBuildReadsTheFourKinds(t *testing.T) {
	var (
		p   Package
		err error
	)
	if p, err = Build(whole(t)); err != nil {
		t.Fatalf("Build: %v", err)
	}
	for _, member := range []string{
		ManifestMember,
		ModuleMember,
		StylesMember,
		"adl/ui_cust_comp.adl",
	} {
		if _, ok := p.Files[member]; !ok {
			t.Errorf("the package holds no %s; it holds %v", member, p.Members())
		}
	}
	if p.Manifest.JsModule.Sha256 != registry.HashBytes([]byte(theBundle)) {
		t.Errorf("the module's hash is %s, want the store's own hash of the bytes",
			p.Manifest.JsModule.Sha256)
	}
	if p.Manifest.JsModule.Size != uint64(len(theBundle)) {
		t.Errorf("the module's size is %d, want %d", p.Manifest.JsModule.Size, len(theBundle))
	}
	if st, ok := p.Manifest.Styles.Cast_just(); !ok {
		t.Errorf("the manifest names no styles, and the build wrote one")
	} else if st.Path != StylesMember {
		t.Errorf("the styles member is %q, want %q", st.Path, StylesMember)
	}
	// The ADL keeps its directory: a dotted ADL module makes a directory
	// per part, so a flattened name would collide.
	if len(p.Manifest.Adl) != 1 || p.Manifest.Adl[0].Path != "adl/ui_cust_comp.adl" {
		t.Errorf("the ADL members are %+v", p.Manifest.Adl)
	}
	if p.Manifest.Api != "1" || p.Manifest.Name != "ui_cust_comp.Geoloc" {
		t.Errorf("the manifest reads %s api %s", p.Manifest.Name, p.Manifest.Api)
	}
}

// TestBuildWithoutStyles is the component that draws with no CSS: an
// absent dist/component.css is not an error, and the manifest says
// nothing.
func TestBuildWithoutStyles(t *testing.T) {
	var (
		dir = component(t, map[string]string{
			"uireg.json":        theConfig,
			"dist/component.js": theBundle,
		})
		p   Package
		err error
	)
	if p, err = Build(dir); err != nil {
		t.Fatalf("Build: %v", err)
	}
	if _, ok := p.Manifest.Styles.Cast_just(); ok {
		t.Errorf("the manifest names styles, and the build wrote none")
	}
	if len(p.Manifest.Adl) != 0 {
		t.Errorf("the manifest names ADL, and the directory holds none")
	}
	if len(p.Files) != 2 {
		t.Errorf("the package holds %v, want the manifest and the module", p.Members())
	}
}

// TestTarIsTheSameBytesTwice is the determinism of [Package.Tar]: one
// directory packs to one byte string, so a republish of unchanged bytes
// is visibly a republish.
func TestTarIsTheSameBytesTwice(t *testing.T) {
	var (
		dir   = whole(t)
		p     Package
		one   []byte
		two   []byte
		files map[string][]byte
		err   error
	)
	if p, err = Build(dir); err != nil {
		t.Fatalf("Build: %v", err)
	}
	if one, err = p.Tar(); err != nil {
		t.Fatalf("Tar: %v", err)
	}
	if two, err = p.Tar(); err != nil {
		t.Fatalf("Tar: %v", err)
	}
	if !bytes.Equal(one, two) {
		t.Errorf("two packs of one package differ: %d and %d bytes", len(one), len(two))
	}
	// The registry's own reader reads it back, with every member.
	if files, err = registry.Unpack(
		bytes.NewReader(one),
		registry.LimitsFor(server.DefaultMaxUpload),
	); err != nil {
		t.Fatalf("the registry's unpack refused the package: %v", err)
	}
	if len(files) != len(p.Files) {
		t.Errorf("the unpack read %d members, and the pack wrote %d", len(files), len(p.Files))
	}
	for member, data := range p.Files {
		if !bytes.Equal(files[member], data) {
			t.Errorf("the member %q does not read back as itself", member)
		}
	}
}

// TestBuildRefuses is the list of what a pack stops before a publish
// does, so a mistake is named here and not by a 400.
func TestBuildRefuses(t *testing.T) {
	for _, c := range []struct {
		name  string
		files map[string]string
		want  string
	}{
		{
			name: "no uireg.json at all",
			files: map[string]string{
				"dist/component.js": theBundle,
			},
			want: "uireg.json",
		},
		{
			name: "a name that is not the store's pattern",
			files: map[string]string{
				"uireg.json":        `{"name":"UI_Cust_Comp","version":"1.0.0","api":"1","renders":[{"moduleName":"a","name":"B"}]}`,
				"dist/component.js": theBundle,
			},
			want: "is not",
		},
		{
			name: "a version that is not three numbers",
			files: map[string]string{
				"uireg.json":        `{"name":"a.B","version":"1.0","api":"1","renders":[{"moduleName":"a","name":"B"}]}`,
				"dist/component.js": theBundle,
			},
			want: "not <major>.<minor>.<patch>",
		},
		{
			name: "no api",
			files: map[string]string{
				"uireg.json":        `{"name":"a.B","version":"1.0.0","renders":[{"moduleName":"a","name":"B"}]}`,
				"dist/component.js": theBundle,
			},
			want: "names no api",
		},
		{
			name: "no renders",
			files: map[string]string{
				"uireg.json":        `{"name":"a.B","version":"1.0.0","api":"1"}`,
				"dist/component.js": theBundle,
			},
			want: "names no renders",
		},
		{
			name: "no build",
			files: map[string]string{
				"uireg.json": theConfig,
			},
			want: "run the build before the pack",
		},
	} {
		t.Run(c.name, func(t *testing.T) {
			var (
				dir = component(t, c.files)
				err error
			)
			if _, err = Build(dir); err == nil {
				t.Fatalf("Build took the directory")
			}
			if !bytes.Contains([]byte(err.Error()), []byte(c.want)) {
				t.Errorf("Build said %q, want it to name %q", err, c.want)
			}
		})
	}
}

// TestOutName is the file a pack writes with no --out: the scaffold's
// .gitignore holds `*.tgz`, so it does not reach a repository.
func TestOutName(t *testing.T) {
	var (
		p   Package
		err error
	)
	if p, err = Build(whole(t)); err != nil {
		t.Fatalf("Build: %v", err)
	}
	if OutName(p.Manifest) != "ui_cust_comp.Geoloc-1.0.0.tgz" {
		t.Errorf("OutName is %q", OutName(p.Manifest))
	}
}
