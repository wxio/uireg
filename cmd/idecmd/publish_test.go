package idecmd

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/adl-lang/adl-go/adl/gojson"

	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/scaffold"
	"github.com/wxio/uireg/registry/server"
	"github.com/wxio/uireg/registry/store"
)

// testRegistry is a real registry over httptest: the database store
// on a fresh root, behind the server's own routes. The publish lands
// here, and the fetch reads it back.
func testRegistry(t *testing.T) *httptest.Server {
	t.Helper()
	var (
		st  *store.Store
		ts  *httptest.Server
		err error
	)
	if st, err = store.Open(t.TempDir()); err != nil {
		t.Fatalf("store.Open: %v", err)
	}
	ts = httptest.NewServer(server.New(server.Config{
		Store:  st,
		Writer: st,
	}))
	t.Cleanup(ts.Close)
	return ts
}

// forkedExample is the fork door's set for one bundled example, as a
// draft: the example's manifest and ADL off the repository, and the
// transformed sources the fixture holds (the page's transform wrote
// them; the drift gate in web/ide/test/fixture.test.ts ties them to
// the example's src/).
type forkedExample struct {
	// name is the component's name, which is also the draft's id.
	name string
	// files is the draft's stored set: manifest, ADL and sources.
	files map[string]string
	// build is the build request's set: the transformed sources.
	build map[string]string
	// version is the example manifest's own.
	version string
	// renders is how many types the manifest renders, so the test
	// knows how many bindings the publish writes.
	renders int
}

// forkExample reads one bundled example as the fork door holds it.
// The edit of fork-edit-publish is real: one source member gains a
// line, in both the stored set and the transformed one, so the draft
// is not the example byte-for-byte.
func forkExample(t *testing.T, dir, name, adlMember string) forkedExample {
	t.Helper()
	var (
		root = filepath.Join("..", "..", "example", dir)
		out  = forkedExample{
			name:  name,
			files: map[string]string{},
			build: readFixtureSet(t, dir),
		}
		manifest []byte
		adl      []byte
		cfg      struct {
			Version string            `json:"version"`
			Renders []json.RawMessage `json:"renders"`
		}
		err error
	)
	if manifest, err = os.ReadFile(filepath.Join(root, "uireg.json")); err != nil {
		t.Fatalf("reading the example's manifest: %v", err)
	}
	if adl, err = os.ReadFile(filepath.Join(root, "adl", adlMember)); err != nil {
		t.Fatalf("reading the example's ADL: %v", err)
	}
	if err = json.Unmarshal(manifest, &cfg); err != nil {
		t.Fatalf("the example's manifest is not JSON: %v", err)
	}
	out.version = cfg.Version
	out.renders = len(cfg.Renders)
	out.files["uireg.json"] = string(manifest)
	out.files["adl/"+adlMember] = string(adl)
	for member, text := range out.build {
		out.files[member] = text
	}
	// The edit: a line the fork did not carry, in the entry member of
	// both sets. It is a side effect and not a comment — esbuild
	// strips a comment — so it survives into the bundle, and the
	// published bytes are an edited fork's and not the example's.
	out.files["src/index.js"] = editLine + out.files["src/index.js"]
	out.build["src/index.js"] = editLine + out.build["src/index.js"]
	return out
}

// editLine is the edit of fork-edit-publish: one statement the
// bundle keeps, so the test can see the edit in the built bytes.
const editLine = "globalThis.__uiregIdeEdit = \"edited in the ide\";\n"

// publishResponse decodes the route's answer: the manifest the
// registry kept, and the bindings written, each the ADL JSON of its
// type.
func publishResponse(t *testing.T, rec *httptest.ResponseRecorder) (uireg.Manifest, []uireg.Binding) {
	t.Helper()
	var (
		raw = map[string]json.RawMessage{}
		m   uireg.Manifest
		bs  = []uireg.Binding{}
		err error
	)
	jsonBody(t, rec, &raw)
	if err = gojson.Unmarshal(raw["manifest"], &m, uireg.Decode_Manifest); err != nil {
		t.Fatalf("the answer's manifest is not a Manifest: %v: %s", err, raw["manifest"])
	}
	if err = gojson.Unmarshal(raw["bindings"], &bs, decodePublishedBindings); err != nil {
		t.Fatalf("the answer's bindings are not bindings: %v: %s", err, raw["bindings"])
	}
	return m, bs
}

// decodePublishedBindings is the codec of the answer's binding list.
func decodePublishedBindings(r *gojson.Reader, v *[]uireg.Binding) error {
	return gojson.DecodeVector(r, v, uireg.Decode_Binding)
}

// TestDraftPublishRoundTrip is 002's question 2, proven: fork a
// bundled component, edit it, build it, publish it — and the bytes
// the registry serves back are the bytes the build answered, member
// for member. Both bundled components run.
func TestDraftPublishRoundTrip(t *testing.T) {
	var examples = []struct {
		dir       string
		name      string
		adlMember string
	}{
		{dir: "datepicker", name: "ui_date.Date", adlMember: "ui_date.adl"},
		{dir: "geoloc", name: "ui_cust_comp.Geoloc", adlMember: "ui_cust_comp.adl"},
	}
	for _, e := range examples {
		t.Run(e.name, func(t *testing.T) {
			var (
				reg       = testRegistry(t)
				s         = siteOver(fstest.MapFS{}, clientTo(t, reg.URL), scaffold.DefaultHostPackage, t.TempDir(), nil)
				fork      = forkExample(t, e.dir, e.name, e.adlMember)
				cl        = clientTo(t, reg.URL)
				rec       *httptest.ResponseRecorder
				res       buildResponse
				m         uireg.Manifest
				bs        []uireg.Binding
				kept      uireg.Manifest
				body      []byte
				served    []byte
				styles    uireg.FileRef
				hasStyles bool
				err       error
			)
			// Fork: the edited set is the draft.
			createDraft(t, s, fork.name, fork.files)
			// Build: the transformed set through the draft's build
			// route; the result persists under the draft.
			if body, err = json.Marshal(buildRequest{
				Entry: "src/index.js",
				Files: fork.build,
			}); err != nil {
				t.Fatalf("marshalling the build: %v", err)
			}
			if rec = do(s, http.MethodPost, "/v1/drafts/"+fork.name+"/build", string(body)); rec.Code != http.StatusOK {
				t.Fatalf("the build answered %d: %s", rec.Code, rec.Body)
			}
			jsonBody(t, rec, &res)
			if len(res.Errors) > 0 {
				t.Fatalf("the edited fork did not build: %+v", res.Errors)
			}
			if !strings.Contains(res.JS, "__uiregIdeEdit") {
				t.Fatal("the edit did not reach the bundle; the round trip would prove nothing")
			}
			// Publish: one explicit operation, through the service's
			// client, to the real registry.
			if rec = do(s, http.MethodPost, "/v1/drafts/"+fork.name+"/publish", ""); rec.Code != http.StatusOK {
				t.Fatalf("the publish answered %d: %s", rec.Code, rec.Body)
			}
			m, bs = publishResponse(t, rec)
			if m.Name != fork.name || m.Version != fork.version {
				t.Errorf("the registry kept %s %s, want %s %s", m.Name, m.Version, fork.name, fork.version)
			}
			if len(bs) != fork.renders {
				t.Errorf("the publish wrote %d bindings, want one per render: %d", len(bs), fork.renders)
			}
			// Fetch back what the registry serves, and compare with
			// the built bytes: byte equality, member for member.
			if kept, _, err = cl.Manifest(fork.name, fork.version); err != nil {
				t.Fatalf("fetching the manifest back: %v", err)
			}
			if kept.JsModule.Sha256 != res.JSHash {
				t.Errorf("the manifest's module hash is %s, and the build answered %s",
					kept.JsModule.Sha256, res.JSHash)
			}
			if served, err = cl.Member(fork.name, fork.version, kept.JsModule); err != nil {
				t.Fatalf("fetching the module back: %v", err)
			}
			if string(served) != res.JS {
				t.Error("the served module is not the built module, byte for byte")
			}
			if styles, hasStyles = kept.Styles.Cast_just(); !hasStyles {
				t.Fatal("the example's stylesheet did not publish")
			}
			if served, err = cl.Member(fork.name, fork.version, styles); err != nil {
				t.Fatalf("fetching the styles back: %v", err)
			}
			if string(served) != res.CSS {
				t.Error("the served styles are not the built styles, byte for byte")
			}
			// The bindings reached the registry too: the bare key per
			// rendered type, as `uireg publish` writes them.
			var table []uireg.Binding
			if table, err = cl.Bindings(); err != nil {
				t.Fatalf("reading the binding table: %v", err)
			}
			if len(table) != fork.renders {
				t.Errorf("the registry holds %d bindings, want %d", len(table), fork.renders)
			}
		})
	}
}

// TestDraftPublishRefusesAnUnbuiltDraft: the one door from the draft
// store to the immutable store needs the build's module; without it,
// the pack's own sentence answers.
func TestDraftPublishRefusesAnUnbuiltDraft(t *testing.T) {
	var (
		reg = testRegistry(t)
		s   = siteOver(fstest.MapFS{}, clientTo(t, reg.URL), scaffold.DefaultHostPackage, t.TempDir(), nil)
		rec *httptest.ResponseRecorder
	)
	createDraft(t, s, "ui_hello.Hello", draftSet("seed"))
	if rec = do(s, http.MethodPost, "/v1/drafts/ui_hello.Hello/publish", ""); rec.Code != http.StatusBadRequest {
		t.Fatalf("the publish answered %d, want 400: %s", rec.Code, rec.Body)
	}
	if !strings.Contains(rec.Body.String(), "run the build") {
		t.Errorf("the refusal does not say to build: %s", rec.Body)
	}
}

// TestDraftPublishRelaysTheRegistrysRefusal: a second publish of one
// name and version is the registry's 409, and the route answers it
// through — the registry's status, the registry's sentence.
func TestDraftPublishRelaysTheRegistrysRefusal(t *testing.T) {
	var (
		reg     = testRegistry(t)
		s       = siteOver(fstest.MapFS{}, clientTo(t, reg.URL), scaffold.DefaultHostPackage, t.TempDir(), nil)
		fork    = forkExample(t, "datepicker", "ui_date.Date", "ui_date.adl")
		body, _ = json.Marshal(buildRequest{
			Entry: "src/index.js",
			Files: fork.build,
		})
		rec *httptest.ResponseRecorder
	)
	createDraft(t, s, fork.name, fork.files)
	if rec = do(s, http.MethodPost, "/v1/drafts/"+fork.name+"/build", string(body)); rec.Code != http.StatusOK {
		t.Fatalf("the build answered %d: %s", rec.Code, rec.Body)
	}
	if rec = do(s, http.MethodPost, "/v1/drafts/"+fork.name+"/publish", ""); rec.Code != http.StatusOK {
		t.Fatalf("the first publish answered %d: %s", rec.Code, rec.Body)
	}
	if rec = do(s, http.MethodPost, "/v1/drafts/"+fork.name+"/publish", ""); rec.Code != http.StatusConflict {
		t.Errorf("the second publish answered %d, want the registry's 409: %s", rec.Code, rec.Body)
	}
}

// TestDraftPublishNoBind: `noBind` posts the package and writes no
// binding, as `uireg publish --no-bind` does.
func TestDraftPublishNoBind(t *testing.T) {
	var (
		reg     = testRegistry(t)
		s       = siteOver(fstest.MapFS{}, clientTo(t, reg.URL), scaffold.DefaultHostPackage, t.TempDir(), nil)
		cl      = clientTo(t, reg.URL)
		fork    = forkExample(t, "geoloc", "ui_cust_comp.Geoloc", "ui_cust_comp.adl")
		body, _ = json.Marshal(buildRequest{
			Entry: "src/index.js",
			Files: fork.build,
		})
		rec   *httptest.ResponseRecorder
		bs    []uireg.Binding
		table []uireg.Binding
		err   error
	)
	createDraft(t, s, fork.name, fork.files)
	if rec = do(s, http.MethodPost, "/v1/drafts/"+fork.name+"/build", string(body)); rec.Code != http.StatusOK {
		t.Fatalf("the build answered %d: %s", rec.Code, rec.Body)
	}
	if rec = do(s, http.MethodPost, "/v1/drafts/"+fork.name+"/publish", `{"noBind":true}`); rec.Code != http.StatusOK {
		t.Fatalf("the publish answered %d: %s", rec.Code, rec.Body)
	}
	if _, bs = publishResponse(t, rec); len(bs) != 0 {
		t.Errorf("a noBind publish answered %d bindings", len(bs))
	}
	if table, err = cl.Bindings(); err != nil {
		t.Fatalf("reading the binding table: %v", err)
	}
	if len(table) != 0 {
		t.Errorf("a noBind publish wrote %d bindings", len(table))
	}
}
