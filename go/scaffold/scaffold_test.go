package scaffold

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// goldenPaths is the file list of prd section 8, as the generator
// writes it. A template added or removed changes it, which is the point:
// the list is the one place the set is checked.
const goldenPaths = "testdata/paths.txt"

// sharedNames is every specifier the build marks external, prd section
// 8. The three Solid names are the import map's; the two host package
// entries are the safety net under a type-only import.
//
// The host package is the placeholder, because writeSample gives
// NewParams no specifier. 072 prd section 7 is why it is a parameter.
var sharedNames = []string{
	"solid-js",
	"solid-js/web",
	"solid-js/store",
	DefaultHostPackage + "/model",
	DefaultHostPackage + "/solid",
}

// writeSample renders the sample component into a temporary directory
// and answers the directory and the paths written.
func writeSample(t *testing.T) (string, []string) {
	var (
		dir     = filepath.Join(t.TempDir(), "geoloc")
		params  Params
		written []string
		err     error
	)
	t.Helper()
	if params, err = NewParams("ui_cust_comp.Geoloc", "", "", ""); err != nil {
		t.Fatalf("NewParams: %v", err)
	}
	if written, err = Write(dir, params); err != nil {
		t.Fatalf("Write: %v", err)
	}
	return dir, written
}

// read answers the text of one generated file.
func read(t *testing.T, dir, name string) string {
	var (
		b   []byte
		err error
	)
	t.Helper()
	if b, err = os.ReadFile(filepath.Join(dir, filepath.FromSlash(name))); err != nil {
		t.Fatalf("reading %s: %v", name, err)
	}
	return string(b)
}

func TestWrite_paths(t *testing.T) {
	var (
		_, written = writeSample(t)
		got        = strings.Join(written, "\n") + "\n"
		want       []byte
		err        error
	)
	if os.Getenv("UPDATE_GOLDEN") != "" {
		if err = os.WriteFile(goldenPaths, []byte(got), 0o644); err != nil {
			t.Fatalf("writing the golden file: %v", err)
		}
	}
	if want, err = os.ReadFile(goldenPaths); err != nil {
		t.Fatalf("reading %s: %v", goldenPaths, err)
	}
	if got != string(want) {
		t.Errorf("the paths written are not %s.\ngot:\n%s\nwant:\n%s", goldenPaths, got, want)
	}
}

// TestWrite_solidIsNotADependency is the first of the two rules of prd
// section 8. A copy of Solid in `dependencies` is installed beside the
// page's and bundled into the component, and two copies break every
// signal that crosses the boundary with no warning in a build.
func TestWrite_solidIsNotADependency(t *testing.T) {
	var (
		dir, _ = writeSample(t)
		pkg    struct {
			Dependencies     map[string]string `json:"dependencies"`
			PeerDependencies map[string]string `json:"peerDependencies"`
			DevDependencies  map[string]string `json:"devDependencies"`
		}
		err error
	)
	if err = json.Unmarshal([]byte(read(t, dir, "package.json")), &pkg); err != nil {
		t.Fatalf("package.json is not JSON: %v", err)
	}
	if _, bad := pkg.Dependencies["solid-js"]; bad {
		t.Errorf("package.json has solid-js in dependencies; it belongs in peerDependencies and devDependencies alone")
	}
	if len(pkg.Dependencies) > 0 {
		t.Errorf("package.json has %d dependencies; a component bundles nothing it shares", len(pkg.Dependencies))
	}
	if pkg.PeerDependencies["solid-js"] != SolidRange {
		t.Errorf("peerDependencies solid-js is %q, want %q", pkg.PeerDependencies["solid-js"], SolidRange)
	}
	if pkg.DevDependencies["solid-js"] != SolidRange {
		t.Errorf("devDependencies solid-js is %q, want %q", pkg.DevDependencies["solid-js"], SolidRange)
	}
}

// TestWrite_viteExternals is the second rule: every shared name is
// external, and the bundle is one file.
func TestWrite_viteExternals(t *testing.T) {
	var (
		dir, _ = writeSample(t)
		cfg    = read(t, dir, "vite.config.ts")
	)
	for _, name := range sharedNames {
		if !strings.Contains(cfg, "'"+name+"'") {
			t.Errorf("vite.config.ts does not name %q; prd section 8 lists five externals", name)
		}
	}
	if !strings.Contains(cfg, "inlineDynamicImports: true") {
		t.Errorf("vite.config.ts does not set inlineDynamicImports: a relative specifier inside a blob module does not resolve, so the bundle is one file")
	}
	if !strings.Contains(cfg, "build:") || !strings.Contains(cfg, "lib:") {
		t.Errorf("vite.config.ts has no build.lib with one entry")
	}
}

// TestWrite_names checks what the templates do with the name: the npm
// package, the ADL module's path, the CustomRenderer key, and the
// manifest the pack reads.
func TestWrite_names(t *testing.T) {
	var (
		dir, _ = writeSample(t)
		adl    = read(t, dir, "adl/ui_cust_comp.adl")
		man    struct {
			Name    string              `json:"name"`
			Version string              `json:"version"`
			API     string              `json:"api"`
			Renders []map[string]string `json:"renders"`
			Keys    []string            `json:"keys"`
		}
		err error
	)
	if err = json.Unmarshal([]byte(read(t, dir, "uireg.json")), &man); err != nil {
		t.Fatalf("uireg.json is not JSON: %v", err)
	}
	if man.Name != "ui_cust_comp.Geoloc" {
		t.Errorf("uireg.json name is %q", man.Name)
	}
	if man.Version != DefaultVersion || man.API != DefaultAPI {
		t.Errorf("uireg.json version %q api %q", man.Version, man.API)
	}
	if len(man.Renders) != 1 ||
		man.Renders[0]["moduleName"] != "ui_cust_comp" ||
		man.Renders[0]["name"] != "Geoloc" {
		t.Errorf("uireg.json renders is %v, want one ui_cust_comp.Geoloc", man.Renders)
	}
	if len(man.Keys) != 1 || man.Keys[0] != "geoloc" {
		t.Errorf("uireg.json keys is %v, want [geoloc]", man.Keys)
	}
	if !strings.Contains(adl, "module ui_cust_comp {") {
		t.Errorf("the sample ADL does not declare module ui_cust_comp:\n%s", adl)
	}
	if !strings.Contains(adl, `@CustomRenderer "geoloc"`) {
		t.Errorf("the sample ADL has no CustomRenderer annotation:\n%s", adl)
	}
	if !strings.Contains(adl, "struct Geoloc {") {
		t.Errorf("the sample ADL does not declare struct Geoloc:\n%s", adl)
	}
	if got := read(t, dir, "package.json"); !strings.Contains(got, `"name": "ui_cust_comp-geoloc"`) {
		t.Errorf("package.json does not hold the npm name ui_cust_comp-geoloc")
	}
	if got := read(t, dir, "CLAUDE.md"); got != "@AGENTS.md\n" {
		t.Errorf("CLAUDE.md is %q, want the one-line import of AGENTS.md", got)
	}
}

// TestWrite_typeOnlyImport checks that the component the scaffold
// writes keeps the contract of prd section 11.2: adl-ui for types, the
// values from host, and solid-js as a bare specifier.
func TestWrite_typeOnlyImport(t *testing.T) {
	var (
		dir, _ = writeSample(t)
		src    = read(t, dir, "src/index.tsx")
	)
	// An import runs over several lines, so the lines of one statement
	// are joined before the check. A comment is not a statement: every
	// import of this file starts at the first column.
	for _, stmt := range importsOf(src) {
		if !strings.Contains(stmt, DefaultHostPackage) {
			continue
		}
		if !strings.HasPrefix(stmt, "import type ") {
			t.Errorf("src/index.tsx imports %s for a value: %q", DefaultHostPackage, stmt)
		}
	}
	if !strings.Contains(src, "from 'solid-js'") {
		t.Errorf("src/index.tsx does not import solid-js as a bare specifier")
	}
	if !strings.Contains(src, "export default component") {
		t.Errorf("src/index.tsx has no default export")
	}
}

// TestWrite_hostPackage renders a specifier that is not the
// placeholder, 072 prd section 7. The host package is a parameter of
// the registry: the specifier is the host page's import map key, and
// each host page has its own.
//
// The check is over every file the plan names, so a template that
// keeps a literal is found here and not in the host's first build.
func TestWrite_hostPackage(t *testing.T) {
	var (
		dir    = filepath.Join(t.TempDir(), "geoloc")
		other  = "@acme/forms-ui"
		params Params
		err    error
	)
	if params, err = NewParams("ui_cust_comp.Geoloc", "", "", other); err != nil {
		t.Fatalf("NewParams: %v", err)
	}
	if params.HostPackage != other {
		t.Fatalf("HostPackage is %q, want %q", params.HostPackage, other)
	}
	if _, err = Write(dir, params); err != nil {
		t.Fatalf("Write: %v", err)
	}
	for _, name := range []string{
		"src/index.tsx",
		"test/component.test.tsx",
		"vite.config.ts",
		"AGENTS.md",
		"flake.nix",
	} {
		var text = read(t, dir, name)
		if !strings.Contains(text, other) {
			t.Errorf("%s names no host package; --host-package %s was given", name, other)
		}
		if strings.Contains(text, DefaultHostPackage) {
			t.Errorf("%s still holds the placeholder %s", name, DefaultHostPackage)
		}
	}
	if cfg := read(t, dir, "vite.config.ts"); !strings.Contains(cfg, "'"+other+"/model'") {
		t.Errorf("vite.config.ts does not mark %s/model external", other)
	}
}

// TestNewParams_hostPackageDefault: an empty value is the placeholder,
// so a person who gives no flag writes a component that no host owns.
func TestNewParams_hostPackageDefault(t *testing.T) {
	var (
		p   Params
		err error
	)
	if p, err = NewParams("ui_cust_comp.Geoloc", "", "", ""); err != nil {
		t.Fatalf("NewParams: %v", err)
	}
	if p.HostPackage != DefaultHostPackage {
		t.Errorf("HostPackage is %q, want the placeholder %q", p.HostPackage, DefaultHostPackage)
	}
}

// importsOf answers each import statement of a module, as one line
// each. A statement starts at the first column and ends at the first
// semicolon, so a comment above it is not one.
func importsOf(src string) []string {
	var (
		list []string
		open string
	)
	for _, line := range strings.Split(src, "\n") {
		switch {
		case open != "":
			open += " " + strings.TrimSpace(line)
		case strings.HasPrefix(line, "import "):
			open = strings.TrimSpace(line)
		default:
			continue
		}
		if strings.HasSuffix(open, ";") {
			list = append(list, open)
			open = ""
		}
	}
	return list
}

// TestWrite_refusesANonEmptyDirectory: a scaffold that writes over a
// person's work is worse than one that stops.
func TestWrite_refusesANonEmptyDirectory(t *testing.T) {
	var (
		dir    = t.TempDir()
		params Params
		err    error
	)
	if err = os.WriteFile(filepath.Join(dir, "mine.txt"), []byte("mine"), 0o644); err != nil {
		t.Fatalf("writing the file: %v", err)
	}
	if params, err = NewParams("ui_cust_comp.Geoloc", "", "", ""); err != nil {
		t.Fatalf("NewParams: %v", err)
	}
	if _, err = Write(dir, params); err == nil {
		t.Fatalf("Write into a directory that is not empty answered no error")
	}
	if !strings.Contains(err.Error(), "not empty") {
		t.Errorf("the refusal is %q, which does not say the directory is not empty", err)
	}
}

// TestWrite_intoAnEmptyDirectory: an empty directory is not an
// obstacle. `mkdir geoloc && cd geoloc` is a thing people do.
func TestWrite_intoAnEmptyDirectory(t *testing.T) {
	var (
		dir    = t.TempDir()
		params Params
		err    error
	)
	if params, err = NewParams("ui_cust_comp.Geoloc", "", "", ""); err != nil {
		t.Fatalf("NewParams: %v", err)
	}
	if _, err = Write(dir, params); err != nil {
		t.Errorf("Write into an empty directory: %v", err)
	}
}

func TestNewParams(t *testing.T) {
	var cases = []struct {
		name    string
		renders string
		api     string
		wantDir string
		wantMod string
		wantAdl string
		wantKey string
		wantErr bool
	}{
		{
			name:    "ui_cust_comp.Geoloc",
			wantDir: "geoloc",
			wantMod: "ui_cust_comp",
			wantAdl: "adl/ui_cust_comp.adl",
			wantKey: "geoloc",
		},
		{
			// --renders is what a second implementation of one type
			// gives, because the default splits at the last dot.
			name:    "ui_cust_comp.Geoloc.leaflet",
			renders: "ui_cust_comp.Geoloc",
			wantDir: "leaflet",
			wantMod: "ui_cust_comp",
			wantAdl: "adl/ui_cust_comp.adl",
			wantKey: "geoloc",
		},
		{
			// A module name with a dot is a directory per part, which is
			// the ADL convention.
			name:    "my_co.ui.Money",
			wantDir: "money",
			wantMod: "my_co.ui",
			wantAdl: "adl/my_co/ui.adl",
			wantKey: "money",
		},
		{name: "", wantErr: true},
		{name: "Geoloc", wantErr: true},
		{name: "ui_cust_comp/Geoloc", wantErr: true},
		{name: "ui_cust_comp.Geoloc", renders: "Geoloc", wantErr: true},
		{name: "ui_cust_comp.Geoloc", renders: " ", wantErr: true},
	}
	for _, c := range cases {
		t.Run(c.name+" "+c.renders, func(t *testing.T) {
			var (
				p   Params
				err error
			)
			if p, err = NewParams(c.name, c.renders, c.api, ""); err != nil {
				if !c.wantErr {
					t.Fatalf("NewParams: %v", err)
				}
				return
			}
			if c.wantErr {
				t.Fatalf("NewParams answered no error")
			}
			if p.Dir != c.wantDir {
				t.Errorf("Dir is %q, want %q", p.Dir, c.wantDir)
			}
			if p.AdlModule != c.wantMod {
				t.Errorf("AdlModule is %q, want %q", p.AdlModule, c.wantMod)
			}
			if p.AdlPath != c.wantAdl {
				t.Errorf("AdlPath is %q, want %q", p.AdlPath, c.wantAdl)
			}
			if len(p.Keys) != 1 || p.Keys[0] != c.wantKey {
				t.Errorf("Keys is %v, want [%s]", p.Keys, c.wantKey)
			}
			if p.API != DefaultAPI {
				t.Errorf("API is %q, want %q", p.API, DefaultAPI)
			}
		})
	}
}
