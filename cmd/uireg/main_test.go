package main

import (
	"bytes"
	"encoding/json"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/cmd/bindcmd"
	"github.com/wxio/uireg/cmd/listcmd"
	"github.com/wxio/uireg/cmd/newcmd"
	"github.com/wxio/uireg/registry/pack"
	"github.com/wxio/uireg/cmd/packcmd"
	"github.com/wxio/uireg/cmd/publishcmd"
	"github.com/wxio/uireg/registry"
	"github.com/wxio/uireg/registry/server"
	"github.com/wxio/uireg/registry/store"
)

// theComponent is the component every case here publishes, and theType
// the ADL type it draws, prd section 12.1.
const (
	theComponent = "ui_cust_comp.Geoloc"
	theType      = "ui_cust_comp.Geoloc"
)

// theBundle is the `dist/component.js` a build would write. A Go test
// runs no pnpm, so the fixture stands in for the build: `uireg pack`
// reads the bytes and never the JavaScript, prd section 3.4.
const theBundle = `export default {
  api: '1',
  renders: [{ moduleName: 'ui_cust_comp', name: 'Geoloc' }],
  keys: ['geoloc'],
  veditor() { return null; },
};
`

// theStyles is the `dist/component.css` beside it, so the case covers
// the optional member too.
const theStyles = ".geoloc { display: grid; }\n"

// TestEndToEnd is the plan's phase 5 check: scaffold a component, pack a
// prebuilt bundle, publish it, list it, resolve it as the page does,
// fetch it back, and compare the fetched bytes with the packed ones.
//
// It drives the command structs over one `httptest` server, so the whole
// of the CLI's HTTP half runs: the publish, the bind the publish writes,
// the index, the resolve, the manifest and each member.
func TestEndToEnd(t *testing.T) {
	var (
		work     = t.TempDir()
		dir      = filepath.Join(work, "geoloc")
		reg, _   = newRegistry(t)
		out      string
		packed   []byte
		fetched  []byte
		manifest map[string]any
	)

	// 1. The scaffold. `uireg new` writes the directory, uireg.json
	//    included, and the pack below reads that file.
	out = run(t, &newcmd.NewCmd{
		Name: theComponent,
		Dir:  dir,
		API:  "1",
	})
	if !strings.Contains(out, "uireg.json") {
		t.Fatalf("uireg new wrote no uireg.json:\n%s", out)
	}

	// 2. The build, as a fixture. A Go test runs no bundler.
	writeFile(t, filepath.Join(dir, "dist", "component.js"), theBundle)
	writeFile(t, filepath.Join(dir, "dist", "component.css"), theStyles)

	// 3. The pack. The tarball is beside the component, under the name
	//    the scaffold's .gitignore holds.
	out = run(t, &packcmd.PackCmd{
		Dir: dir,
	})
	if !strings.Contains(out, "manifest.json") || !strings.Contains(out, "component.css") {
		t.Fatalf("uireg pack named no manifest and no styles:\n%s", out)
	}
	packed = readFile(t, filepath.Join(dir, theComponent+"-1.0.0.tgz"))
	if len(packed) == 0 {
		t.Fatalf("uireg pack wrote an empty package")
	}

	// 4. The publish, which binds the bare key of prd section 9.
	out = run(t, &publishcmd.PublishCmd{
		Dir:      dir,
		Registry: reg,
	})
	if !strings.Contains(out, "bound") || !strings.Contains(out, "^1.0.0") {
		t.Fatalf("uireg publish bound no bare key with ^1.0.0:\n%s", out)
	}

	// 5. The list, in both forms.
	out = run(t, &listcmd.ListCmd{
		Registry: reg,
	})
	if !strings.Contains(out, theComponent) || !strings.Contains(out, "1.0.0") {
		t.Fatalf("uireg list does not name the component:\n%s", out)
	}
	out = run(t, &listcmd.ListCmd{
		Registry: reg,
		Bindings: true,
	})
	if !strings.Contains(out, theType+" ") || !strings.Contains(out, "@^1.0.0") {
		t.Fatalf("uireg list --bindings does not name the bare key:\n%s", out)
	}

	// `uireg list --json` on the test's root prints the component: the
	// plan's phase 5 names this one by itself.
	out = run(t, &listcmd.ListCmd{
		Registry: reg,
		JSON:     true,
	})
	var index struct {
		Components []registry.Component `json:"components"`
	}
	if err := json.Unmarshal([]byte(out), &index); err != nil {
		t.Fatalf("uireg list --json is not JSON: %v\n%s", err, out)
	}
	if len(index.Components) != 1 ||
		index.Components[0].Name != theComponent ||
		len(index.Components[0].Versions) != 1 ||
		index.Components[0].Versions[0] != "1.0.0" {
		t.Fatalf("uireg list --json answered %+v", index.Components)
	}

	// 6. The resolve, as the page asks. The bare key is the fallback for
	//    every reader, so a reader with no flag and no role matches it.
	out = run(t, &listcmd.ResolveCmd{
		Registry: reg,
		Types:    []string{theType},
	})
	if !strings.Contains(out, "matched "+theType) {
		t.Fatalf("uireg resolve matched no bare key:\n%s", out)
	}
	if !strings.Contains(out, "/v1/c/"+theComponent+"/1.0.0/component.js") {
		t.Fatalf("uireg resolve answered no URL for the module:\n%s", out)
	}

	// 7. The fetch, and the comparison the plan asks for: every member of
	//    the fetched directory is the member the pack wrote.
	out = run(t, &listcmd.FetchCmd{
		Registry:  reg,
		Component: []string{theComponent},
		Dir:       filepath.Join(work, "fetched"),
		JSON:      true,
	})
	if err := json.Unmarshal([]byte(out), &manifest); err != nil {
		t.Fatalf("uireg fetch --json is not JSON: %v\n%s", err, out)
	}
	if manifest["version"] != "1.0.0" {
		t.Fatalf("uireg fetch --json answered version %v", manifest["version"])
	}
	fetched = readFile(t, filepath.Join(work, "fetched", "component.js"))
	if string(fetched) != theBundle {
		t.Errorf("the fetched component.js is not the packed one:\n%s", fetched)
	}
	if string(readFile(t, filepath.Join(work, "fetched", "component.css"))) != theStyles {
		t.Errorf("the fetched component.css is not the packed one")
	}

	// The same comparison over the whole package: every member the pack
	// wrote arrives with the same bytes, by the same paths.
	//
	// manifest.json is compared as a value and not as bytes. The pack
	// indents it for the person who reads a package by hand, and the
	// registry answers the encoder's one line; the value is the same
	// either way, and the layout is not the content.
	var (
		want     = unpack(t, packed)
		got      = readDir(t, filepath.Join(work, "fetched"))
		wantMani uireg.Manifest
		gotMani  uireg.Manifest
		err      error
	)
	if len(want) != len(got) {
		t.Fatalf("the fetch wrote %d members and the pack wrote %d:\n%v\n%v",
			len(got), len(want), keysOf(got), keysOf(want))
	}
	if wantMani, err = pack.ManifestOf(want); err != nil {
		t.Fatalf("the packed manifest: %v", err)
	}
	if gotMani, err = pack.ManifestOf(got); err != nil {
		t.Fatalf("the fetched manifest: %v", err)
	}
	if !reflect.DeepEqual(wantMani, gotMani) {
		t.Errorf("the fetched manifest differs:\n%+v\n%+v", gotMani, wantMani)
	}
	for member, data := range want {
		if member == pack.ManifestMember {
			continue
		}
		if !bytes.Equal(got[member], data) {
			t.Errorf("the member %q differs: fetched %d bytes, packed %d",
				member, len(got[member]), len(data))
		}
	}

	// 7b. The same fetch from the local package, through
	//     [registry.Unpack] and its caps. The two directories hold the same
	//     members, so the registry gives back what the pack wrote.
	run(t, &listcmd.FetchCmd{
		File:      filepath.Join(dir, theComponent+"-1.0.0.tgz"),
		Dir:       filepath.Join(work, "unpacked"),
		MaxUpload: server.DefaultMaxUpload,
	})
	for member, data := range readDir(t, filepath.Join(work, "unpacked")) {
		if !bytes.Equal(want[member], data) {
			t.Errorf("uireg fetch --file wrote %q as %d bytes, and the pack wrote %d",
				member, len(data), len(want[member]))
		}
	}

	// 8. The show, over the manifest route the fetch read.
	out = run(t, &listcmd.ShowCmd{
		Registry:  reg,
		Component: theComponent,
	})
	if !strings.Contains(out, "api 1") || !strings.Contains(out, "adl/ui_cust_comp.adl") {
		t.Fatalf("uireg show does not name the api and the ADL member:\n%s", out)
	}

	// 9. A second publish of the same version is refused, prd section
	//    3.2, and the refusal names the hash the registry holds.
	if err = (&publishcmd.PublishCmd{
		Dir:      dir,
		Registry: reg,
		Stdout:   &bytes.Buffer{},
	}).Run(); err == nil || !strings.Contains(err.Error(), "409") {
		t.Fatalf("the second publish of 1.0.0 answered %v, want a 409", err)
	}
}

// TestBindAndUnbind is the two commands of prd section 4 over a live
// registry: a key in its written form, a key built from --flag, and the
// removal of each.
func TestBindAndUnbind(t *testing.T) {
	var (
		reg, _ = newRegistry(t)
		out    string
	)
	// A bind before a publish is a legal order, prd section 9: the key
	// simply answers no hit until the version is there.
	out = run(t, &bindcmd.BindCmd{
		Registry: reg,
		Args:     []string{"flag:beta-map/" + theType, theComponent + "@^2.0.0"},
	})
	if !strings.Contains(out, "bound flag:beta-map/"+theType) {
		t.Fatalf("uireg bind did not write the flag key:\n%s", out)
	}
	// The same key, built from the flags, with the component's own name
	// as the type.
	out = run(t, &bindcmd.BindCmd{
		Registry: reg,
		Args:     []string{theComponent + "@^1.0.0"},
		Selector: bindcmd.Selector{
			Role: "analyst",
		},
	})
	if !strings.Contains(out, "bound role:analyst/"+theType) {
		t.Fatalf("uireg bind did not build the role key:\n%s", out)
	}
	out = run(t, &listcmd.ListCmd{
		Registry: reg,
		Bindings: true,
	})
	if strings.Count(out, theComponent+"@") != 2 {
		t.Fatalf("the registry holds other than two bindings:\n%s", out)
	}
	// The removal names what it took away.
	out = run(t, &bindcmd.UnbindCmd{
		Registry: reg,
		Args:     []string{"flag:beta-map/" + theType},
	})
	if !strings.Contains(out, "which was "+theComponent+"@^2.0.0") {
		t.Fatalf("uireg unbind did not name the binding it removed:\n%s", out)
	}
	// A key that was never bound is not an error, prd section 5.2.
	out = run(t, &bindcmd.UnbindCmd{
		Registry: reg,
		Args:     []string{"user:dj@wx.io/" + theType},
	})
	if !strings.Contains(out, "was not bound") {
		t.Fatalf("uireg unbind of an unbound key answered:\n%s", out)
	}
}

// TestArgsOfEverySubcommand parses one argv per subcommand, through the
// real builder, and runs none of them.
//
// It is the check on the flag names and the argument counts: a `bind`
// that needs two arguments, an `unbind` and a `fetch` that take none,
// and a `--json` on every command but `serve` and `feedback`. A
// subcommand of a subcommand, `feedback render`, is here too.
func TestArgsOfEverySubcommand(t *testing.T) {
	for _, c := range []struct {
		name string
		args []string
	}{
		{
			name: "serve",
			args: []string{"serve", "--addr", "127.0.0.1:8099", "--root", "./.registry"},
		},
		{
			name: "new",
			args: []string{"new", theComponent, "--dir", "./geoloc", "--json"},
		},
		{
			name: "pack",
			args: []string{"pack", "--dir", ".", "--out", "./p.tgz", "--json"},
		},
		{
			name: "publish",
			args: []string{"publish", "--dir", ".", "--no-bind", "--dry-run", "--json"},
		},
		{
			name: "publish, to an HTTPS registry with a self-signed pair",
			args: []string{"publish", "--registry", "https://host:8099", "--ca", "./cert.pem"},
		},
		{
			name: "bind, with the key written out",
			args: []string{"bind", "flag:beta-map/" + theType, theComponent + "@^2.0.0", "--json"},
		},
		{
			name: "bind, with the key built from the flags",
			args: []string{"bind", theComponent, "--flag", "beta-map", "--type", theType},
		},
		{
			name: "unbind, with the key written out",
			args: []string{"unbind", "role:analyst/" + theType},
		},
		{
			name: "unbind, with no argument at all",
			args: []string{"unbind", "--user", "dj@wx.io", "--type", theType},
		},
		{
			name: "list",
			args: []string{"list", "--bindings", "--json"},
		},
		{
			name: "show",
			args: []string{"show", theComponent + "@1.0.0", "--json"},
		},
		{
			name: "fetch, from a registry",
			args: []string{"fetch", theComponent + "@1.0.0", "--dir", "./out", "--json"},
		},
		{
			name: "fetch, from a file",
			args: []string{"fetch", "--file", "./p.tgz", "--dir", "./out"},
		},
		{
			name: "feedback render, to standard output",
			args: []string{"feedback", "render", "./feedback.json", "--out", "-"},
		},
		{
			name: "feedback render, over a report that is there",
			args: []string{"feedback", "render", "./feedback.json", "--force"},
		},
		{
			name: "resolve, with two roles in order",
			args: []string{
				"resolve", theType,
				"--user", "dj@wx.io",
				"--role", "analyst", "--role", "reader",
				"--flag", "beta-map",
				"--json",
			},
		},
	} {
		t.Run(c.name, func(t *testing.T) {
			var (
				args = append([]string{"uireg"}, c.args...)
				err  error
			)
			// A fresh builder per parse: one builder holds one set of
			// command structs, and a second parse would read the first
			// parse's values.
			if _, err = newBuilder().ParseArgsError(args); err != nil {
				t.Errorf("uireg %s: %v", strings.Join(c.args, " "), err)
			}
		})
	}
}

// TestServeHasNoTLSFlags: the three TLS flags of 007 prd section 2 are
// `uireg-registry`'s alone. `serve` is the dev loop's local process and
// stays plain HTTP.
func TestServeHasNoTLSFlags(t *testing.T) {
	for _, args := range [][]string{
		{"uireg", "serve", "--http"},
		{"uireg", "serve", "--cert", "./cert.pem", "--key", "./key.pem"},
	} {
		if _, err := newBuilder().ParseArgsError(args); err == nil {
			t.Errorf("the parse took %v, which is uireg-registry's alone", args[2:])
		}
	}
}

// TestRegistryURLOrder is prd section 7: --registry, then UIREG_URL,
// then the loopback default. The order has one home, package client, and
// this case is the check over it.
func TestRegistryURLOrder(t *testing.T) {
	var reg, _ = newRegistry(t)
	t.Setenv("UIREG_URL", "http://127.0.0.1:1")
	// The flag wins over the variable: the case speaks to the test's own
	// server while UIREG_URL names a port that answers nothing.
	if out := run(t, &listcmd.ListCmd{
		Registry: reg,
	}); !strings.Contains(out, "holds no component") {
		t.Fatalf("--registry did not win over UIREG_URL:\n%s", out)
	}
	// With no flag, the variable is read, and the port answers nothing.
	var err = (&listcmd.ListCmd{
		Stdout: &bytes.Buffer{},
	}).Run()
	if err == nil {
		t.Fatalf("the list read UIREG_URL and reached a registry on port 1")
	}
}

// runner is a command the test drives: the struct, with its Stdout set.
type runner interface {
	Run() error
}

// run runs one command into a buffer and answers what it printed. It
// fails the test on an error, because every case here is a command that
// must work.
func run(t *testing.T, cmd runner) string {
	t.Helper()
	var (
		buf bytes.Buffer
		err error
	)
	setStdout(t, cmd, &buf)
	if err = cmd.Run(); err != nil {
		t.Fatalf("%T: %v\n%s", cmd, err, buf.String())
	}
	return buf.String()
}

// setStdout points one command's output at the buffer. Every command of
// phase 5 has the field, so the switch is the whole list.
func setStdout(t *testing.T, cmd runner, buf *bytes.Buffer) {
	t.Helper()
	switch c := cmd.(type) {
	case *newcmd.NewCmd:
		c.Stdout = buf
	case *packcmd.PackCmd:
		c.Stdout = buf
	case *publishcmd.PublishCmd:
		c.Stdout = buf
	case *bindcmd.BindCmd:
		c.Stdout = buf
	case *bindcmd.UnbindCmd:
		c.Stdout = buf
	case *listcmd.ListCmd:
		c.Stdout = buf
	case *listcmd.ShowCmd:
		c.Stdout = buf
	case *listcmd.FetchCmd:
		c.Stdout = buf
	case *listcmd.ResolveCmd:
		c.Stdout = buf
	default:
		t.Fatalf("%T has no Stdout this test knows", cmd)
	}
}

// newRegistry serves one empty registry on a loopback port and answers
// its URL and its root. The server is closed when the test ends.
func newRegistry(t *testing.T) (string, string) {
	t.Helper()
	var (
		root = t.TempDir()
		st   *store.Store
		err  error
	)
	if st, err = store.Open(root); err != nil {
		t.Fatalf("store.Open: %v", err)
	}
	var srv = httptest.NewServer(server.New(server.Config{
		Store:  st,
		Writer: st,
	}))
	t.Cleanup(srv.Close)
	return srv.URL, root
}

// writeFile writes one file, making its directory.
func writeFile(t *testing.T, path, data string) {
	t.Helper()
	var err error
	if err = os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatalf("MkdirAll %s: %v", filepath.Dir(path), err)
	}
	if err = os.WriteFile(path, []byte(data), 0o644); err != nil {
		t.Fatalf("WriteFile %s: %v", path, err)
	}
}

// readFile reads one file, and fails the test when it is absent.
func readFile(t *testing.T, path string) []byte {
	t.Helper()
	var (
		data []byte
		err  error
	)
	if data, err = os.ReadFile(path); err != nil {
		t.Fatalf("ReadFile %s: %v", path, err)
	}
	return data
}

// readDir reads every file under dir, by its path with forward slashes,
// so a fetched directory compares with an unpacked package.
func readDir(t *testing.T, dir string) map[string][]byte {
	t.Helper()
	var (
		out = map[string][]byte{}
		err error
	)
	if err = filepath.Walk(dir, func(path string, info os.FileInfo, walkErr error) error {
		var rel string
		if walkErr != nil {
			return walkErr
		}
		if info.IsDir() {
			return nil
		}
		if rel, err = filepath.Rel(dir, path); err != nil {
			return err
		}
		out[filepath.ToSlash(rel)] = readFile(t, path)
		return nil
	}); err != nil {
		t.Fatalf("walking %s: %v", dir, err)
	}
	return out
}

// unpack reads a package's members, through the registry's own reader
// and its own caps.
func unpack(t *testing.T, tgz []byte) map[string][]byte {
	t.Helper()
	var (
		files map[string][]byte
		err   error
	)
	if files, err = registry.Unpack(
		bytes.NewReader(tgz),
		registry.LimitsFor(server.DefaultMaxUpload),
	); err != nil {
		t.Fatalf("unpacking the package: %v", err)
	}
	return files
}

// keysOf is a map's keys, for a failure that names what differed.
func keysOf(m map[string][]byte) []string {
	var out = make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	return out
}
