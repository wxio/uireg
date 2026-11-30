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

	"github.com/wxio/uireg/registry/scaffold"
)

// draftSet is a small file set in the editor's shape: a source, its
// styles, an ADL member and a manifest.
func draftSet(marker string) map[string]string {
	return map[string]string{
		"src/index.tsx":            "// " + marker + "\nexport default 1;\n",
		"src/component.module.css": ".root { color: red; }\n",
		"adl/ui_hello.adl":         "module ui_hello { struct Hello { String greeting; }; };\n",
		"uireg.json":               `{"name":"ui_hello.Hello","version":"0.1.0","api":"1","renders":[{"moduleName":"ui_hello","name":"Hello"}]}`,
	}
}

// draftSite is a site with a draft store on a fresh root. The page is
// empty and the client points nowhere: these tests never leave the
// draft routes.
func draftSite(t *testing.T) (*site, string) {
	t.Helper()
	var root = t.TempDir()
	return siteOver(fstest.MapFS{}, clientTo(t, "http://127.0.0.1:8099"), scaffold.DefaultHostPackage, root, nil), root
}

// do drives one request through the site's mux.
func do(s *site, method, path, body string) *httptest.ResponseRecorder {
	var (
		rec = httptest.NewRecorder()
		req = httptest.NewRequest(method, path, strings.NewReader(body))
	)
	s.mux().ServeHTTP(rec, req)
	return rec
}

// jsonBody decodes one answer into v.
func jsonBody(t *testing.T, rec *httptest.ResponseRecorder, v any) {
	t.Helper()
	var err error
	if err = json.Unmarshal(rec.Body.Bytes(), v); err != nil {
		t.Fatalf("the body is not the shape: %v: %s", err, rec.Body)
	}
}

// createDraft makes one draft through the route and answers its first
// counter.
func createDraft(t *testing.T, s *site, id string, files map[string]string) uint64 {
	t.Helper()
	var (
		body, _ = json.Marshal(draftCreateRequest{
			ID:    id,
			Files: files,
		})
		rec = do(s, http.MethodPost, draftsPath, string(body))
		got struct {
			ID      string `json:"id"`
			Counter uint64 `json:"counter"`
		}
	)
	if rec.Code != http.StatusCreated {
		t.Fatalf("POST %s answered %d: %s", draftsPath, rec.Code, rec.Body)
	}
	jsonBody(t, rec, &got)
	if got.ID != id {
		t.Fatalf("the create answered id %q, want %q", got.ID, id)
	}
	return got.Counter
}

// writeDraft replaces one draft's set through the route, with the
// carried counter, and answers the new counter and the stale mark.
func writeDraft(t *testing.T, s *site, id string, counter uint64, files map[string]string) (uint64, bool) {
	t.Helper()
	var (
		body, _ = json.Marshal(draftWriteRequest{
			Counter: &counter,
			Files:   files,
		})
		rec = do(s, http.MethodPut, "/v1/drafts/"+id+"/files", string(body))
		got struct {
			Counter uint64 `json:"counter"`
			Stale   bool   `json:"stale"`
		}
	)
	if rec.Code != http.StatusOK {
		t.Fatalf("PUT the files answered %d: %s", rec.Code, rec.Body)
	}
	jsonBody(t, rec, &got)
	return got.Counter, got.Stale
}

// TestDraftCRUD: create, list, read, write, delete — and the store is
// plain files a person can inspect, 010 prd section 2.
func TestDraftCRUD(t *testing.T) {
	var (
		s, root = draftSite(t)
		counter = createDraft(t, s, "ui_hello.Hello", draftSet("one"))
		rec     *httptest.ResponseRecorder
		list    struct {
			Drafts []draftInfo `json:"drafts"`
		}
		read struct {
			ID      string            `json:"id"`
			Counter uint64            `json:"counter"`
			Files   map[string]string `json:"files"`
		}
		onDisk []byte
		err    error
	)
	if counter != 1 {
		t.Errorf("the first counter is %d, want 1", counter)
	}
	// The store is inspectable: the set lands as plain files, in the
	// pack's own layout.
	if onDisk, err = os.ReadFile(filepath.Join(root, "ui_hello.Hello", "uireg.json")); err != nil {
		t.Fatalf("the manifest is not a plain file under the root: %v", err)
	}
	if !strings.Contains(string(onDisk), "ui_hello.Hello") {
		t.Errorf("the manifest on disk lost its name: %s", onDisk)
	}
	// The list names it.
	if rec = do(s, http.MethodGet, draftsPath, ""); rec.Code != http.StatusOK {
		t.Fatalf("GET %s answered %d: %s", draftsPath, rec.Code, rec.Body)
	}
	jsonBody(t, rec, &list)
	if len(list.Drafts) != 1 || list.Drafts[0].ID != "ui_hello.Hello" || list.Drafts[0].Built {
		t.Errorf("the list is %+v, want one unbuilt ui_hello.Hello", list.Drafts)
	}
	// The read answers the set and the counter.
	if rec = do(s, http.MethodGet, "/v1/drafts/ui_hello.Hello/files.json", ""); rec.Code != http.StatusOK {
		t.Fatalf("GET the files answered %d: %s", rec.Code, rec.Body)
	}
	jsonBody(t, rec, &read)
	if read.Counter != 1 || read.Files["src/index.tsx"] != draftSet("one")["src/index.tsx"] {
		t.Errorf("the read lost the set: %+v", read)
	}
	// A write replaces the whole set: the dropped member is gone.
	var next = draftSet("two")
	delete(next, "adl/ui_hello.adl")
	if counter, _ = writeDraft(t, s, "ui_hello.Hello", 1, next); counter != 2 {
		t.Errorf("the second counter is %d, want 2", counter)
	}
	if rec = do(s, http.MethodGet, "/v1/drafts/ui_hello.Hello/files.json", ""); rec.Code != http.StatusOK {
		t.Fatalf("GET the files answered %d: %s", rec.Code, rec.Body)
	}
	// A fresh map: json.Unmarshal merges into a held one, and the test
	// must read what the route answered, not the union of two reads.
	read.Files = nil
	jsonBody(t, rec, &read)
	if _, ok := read.Files["adl/ui_hello.adl"]; ok {
		t.Error("the replace kept a member the new set does not hold")
	}
	if !strings.Contains(read.Files["src/index.tsx"], "two") {
		t.Errorf("the replace lost the new text: %q", read.Files["src/index.tsx"])
	}
	// The delete removes the directory, and the next read is a 404
	// that names the id.
	if rec = do(s, http.MethodDelete, "/v1/drafts/ui_hello.Hello", ""); rec.Code != http.StatusNoContent {
		t.Fatalf("DELETE answered %d: %s", rec.Code, rec.Body)
	}
	if _, err = os.Stat(filepath.Join(root, "ui_hello.Hello")); !os.IsNotExist(err) {
		t.Error("the delete left the directory")
	}
	if rec = do(s, http.MethodGet, "/v1/drafts/ui_hello.Hello/files.json", ""); rec.Code != http.StatusNotFound {
		t.Errorf("GET a deleted draft answered %d, want 404: %s", rec.Code, rec.Body)
	}
	if !strings.Contains(rec.Body.String(), "ui_hello.Hello") {
		t.Errorf("the 404 does not name the draft: %s", rec.Body)
	}
}

// TestDraftCounterConflict: last-write-wins with the race made
// visible, 010 prd section 2. Two writers read counter 1; the second
// write carries the counter it read, wins anyway, and is told it was
// stale.
func TestDraftCounterConflict(t *testing.T) {
	var (
		s, _    = draftSite(t)
		counter uint64
		stale   bool
		rec     *httptest.ResponseRecorder
		read    struct {
			Files map[string]string `json:"files"`
		}
	)
	createDraft(t, s, "ui_hello.Hello", draftSet("seed"))
	// Writer A, on the counter it read: clean.
	if counter, stale = writeDraft(t, s, "ui_hello.Hello", 1, draftSet("from-a")); stale {
		t.Error("writer A was marked stale on the counter it read")
	}
	if counter != 2 {
		t.Errorf("writer A's counter is %d, want 2", counter)
	}
	// Writer B, on the counter it read before A landed: the write
	// wins — last write wins — and the answer says it was stale.
	if counter, stale = writeDraft(t, s, "ui_hello.Hello", 1, draftSet("from-b")); !stale {
		t.Error("writer B was not told its write raced")
	}
	if counter != 3 {
		t.Errorf("writer B's counter is %d, want 3", counter)
	}
	if rec = do(s, http.MethodGet, "/v1/drafts/ui_hello.Hello/files.json", ""); rec.Code != http.StatusOK {
		t.Fatalf("GET the files answered %d: %s", rec.Code, rec.Body)
	}
	jsonBody(t, rec, &read)
	if !strings.Contains(read.Files["src/index.tsx"], "from-b") {
		t.Errorf("the last write did not win: %q", read.Files["src/index.tsx"])
	}
}

// TestDraftWriteRefusals: a write with no counter, and a create the
// store must refuse — a taken id, a bad id, a path that climbs, the
// store's own file, and a member under dist/.
func TestDraftWriteRefusals(t *testing.T) {
	var (
		s, _ = draftSite(t)
		rec  *httptest.ResponseRecorder
	)
	createDraft(t, s, "ui_hello.Hello", draftSet("seed"))
	// No counter: the race would be invisible, so the write is refused.
	var noCounter, _ = json.Marshal(map[string]any{
		"files": draftSet("x"),
	})
	if rec = do(s, http.MethodPut, "/v1/drafts/ui_hello.Hello/files", string(noCounter)); rec.Code != http.StatusBadRequest {
		t.Errorf("a write with no counter answered %d, want 400: %s", rec.Code, rec.Body)
	}
	// A second create of a taken id.
	var taken, _ = json.Marshal(draftCreateRequest{
		ID:    "ui_hello.Hello",
		Files: draftSet("x"),
	})
	if rec = do(s, http.MethodPost, draftsPath, string(taken)); rec.Code != http.StatusConflict {
		t.Errorf("a create of a taken id answered %d, want 409: %s", rec.Code, rec.Body)
	}
	// The bad sets, each refused with a 400.
	var cases = []struct {
		name  string
		id    string
		files map[string]string
	}{
		{name: "an id with a separator", id: "../escape", files: draftSet("x")},
		{name: "an empty set", id: "ui_ok.Ok", files: map[string]string{}},
		{name: "a path that climbs", id: "ui_ok.Ok", files: map[string]string{"../evil.js": ""}},
		{name: "the store's own file", id: "ui_ok.Ok", files: map[string]string{draftMetaFile: "{}"}},
		{name: "a member under dist/", id: "ui_ok.Ok", files: map[string]string{"dist/component.js": ""}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			var body, _ = json.Marshal(draftCreateRequest{
				ID:    c.id,
				Files: c.files,
			})
			if rec = do(s, http.MethodPost, draftsPath, string(body)); rec.Code != http.StatusBadRequest {
				t.Errorf("the create answered %d, want 400: %s", rec.Code, rec.Body)
			}
		})
	}
}

// TestDraftBuildPersists: POST /v1/drafts/{id}/build is the build
// route's work with the result kept — the members under dist/, the
// record beside them, and the artifact routes answering the same
// bytes.
func TestDraftBuildPersists(t *testing.T) {
	var (
		s, root = draftSite(t)
		body, _ = json.Marshal(buildRequest{
			Entry: "src/index.js",
			Files: tinySet,
		})
		rec    *httptest.ResponseRecorder
		res    buildResponse
		rec2   buildRecord
		onDisk []byte
		list   struct {
			Drafts []draftInfo `json:"drafts"`
		}
		err error
	)
	createDraft(t, s, "ui_hello.Hello", draftSet("seed"))
	if rec = do(s, http.MethodPost, "/v1/drafts/ui_hello.Hello/build", string(body)); rec.Code != http.StatusOK {
		t.Fatalf("POST the build answered %d: %s", rec.Code, rec.Body)
	}
	jsonBody(t, rec, &res)
	if len(res.Errors) > 0 {
		t.Fatalf("the build failed: %+v", res.Errors)
	}
	// The result is on disk, plain files under dist/.
	if onDisk, err = os.ReadFile(filepath.Join(root, "ui_hello.Hello", "dist", "component.js")); err != nil {
		t.Fatalf("the built module is not under dist/: %v", err)
	}
	if string(onDisk) != res.JS {
		t.Error("the module on disk is not the build's answer")
	}
	// The record carries the hashes.
	if rec = do(s, http.MethodGet, "/v1/drafts/ui_hello.Hello/build.json", ""); rec.Code != http.StatusOK {
		t.Fatalf("GET the record answered %d: %s", rec.Code, rec.Body)
	}
	jsonBody(t, rec, &rec2)
	if rec2.JSHash != res.JSHash || rec2.CSSHash != res.CSSHash || len(rec2.Errors) != 0 {
		t.Errorf("the record is %+v, want the build's hashes", rec2)
	}
	// The artifact routes answer the built bytes.
	if rec = do(s, http.MethodGet, "/v1/drafts/ui_hello.Hello/build/component.js", ""); rec.Code != http.StatusOK {
		t.Fatalf("GET the module answered %d: %s", rec.Code, rec.Body)
	}
	if rec.Body.String() != res.JS {
		t.Error("the module artifact is not the build's answer")
	}
	if rec = do(s, http.MethodGet, "/v1/drafts/ui_hello.Hello/build/component.css", ""); rec.Code != http.StatusOK {
		t.Fatalf("GET the styles answered %d: %s", rec.Code, rec.Body)
	}
	if rec.Body.String() != res.CSS {
		t.Error("the styles artifact is not the build's answer")
	}
	// The list now says built.
	if rec = do(s, http.MethodGet, draftsPath, ""); rec.Code != http.StatusOK {
		t.Fatalf("GET the list answered %d: %s", rec.Code, rec.Body)
	}
	jsonBody(t, rec, &list)
	if len(list.Drafts) != 1 || !list.Drafts[0].Built {
		t.Errorf("the list is %+v, want one built draft", list.Drafts)
	}
	// A member that is not a build artifact is refused by name.
	if rec = do(s, http.MethodGet, "/v1/drafts/ui_hello.Hello/build/evil.txt", ""); rec.Code != http.StatusBadRequest {
		t.Errorf("GET a non-artifact answered %d, want 400: %s", rec.Code, rec.Body)
	}
}

// TestDraftBuildFailurePersists: a failed build is kept too — the
// record carries the errors, the stale members are gone, and the
// artifact route says to build first.
func TestDraftBuildFailurePersists(t *testing.T) {
	var (
		s, root = draftSite(t)
		good, _ = json.Marshal(buildRequest{
			Entry: "src/index.js",
			Files: tinySet,
		})
		bad, _ = json.Marshal(buildRequest{
			Entry: "src/index.js",
			Files: map[string]string{
				"src/index.js": "const broken = (;\n",
			},
		})
		rec  *httptest.ResponseRecorder
		rec2 buildRecord
		err  error
	)
	createDraft(t, s, "ui_hello.Hello", draftSet("seed"))
	if rec = do(s, http.MethodPost, "/v1/drafts/ui_hello.Hello/build", string(good)); rec.Code != http.StatusOK {
		t.Fatalf("the good build answered %d: %s", rec.Code, rec.Body)
	}
	if rec = do(s, http.MethodPost, "/v1/drafts/ui_hello.Hello/build", string(bad)); rec.Code != http.StatusOK {
		t.Fatalf("the failed build answered %d: %s", rec.Code, rec.Body)
	}
	if _, err = os.Stat(filepath.Join(root, "ui_hello.Hello", "dist", "component.js")); !os.IsNotExist(err) {
		t.Error("a failed build left the old module under dist/")
	}
	if rec = do(s, http.MethodGet, "/v1/drafts/ui_hello.Hello/build.json", ""); rec.Code != http.StatusOK {
		t.Fatalf("GET the record answered %d: %s", rec.Code, rec.Body)
	}
	jsonBody(t, rec, &rec2)
	if len(rec2.Errors) == 0 || rec2.JSHash != "" {
		t.Errorf("the record is %+v, want the errors and no hash", rec2)
	}
	if rec = do(s, http.MethodGet, "/v1/drafts/ui_hello.Hello/build/component.js", ""); rec.Code != http.StatusNotFound {
		t.Errorf("GET the module after a failed build answered %d, want 404: %s", rec.Code, rec.Body)
	}
	if !strings.Contains(rec.Body.String(), "build") {
		t.Errorf("the 404 does not say to build: %s", rec.Body)
	}
}

// TestDraftRoutesNameAMissingDraft: every per-draft route answers a
// 404 that names the id it did not find.
func TestDraftRoutesNameAMissingDraft(t *testing.T) {
	var (
		s, _     = draftSite(t)
		build, _ = json.Marshal(buildRequest{
			Entry: "src/index.js",
			Files: tinySet,
		})
		cases = []struct {
			method string
			path   string
			body   string
		}{
			{method: http.MethodGet, path: "/v1/drafts/ui_gone.Gone/files.json"},
			{method: http.MethodDelete, path: "/v1/drafts/ui_gone.Gone"},
			{method: http.MethodPost, path: "/v1/drafts/ui_gone.Gone/build", body: string(build)},
			{method: http.MethodGet, path: "/v1/drafts/ui_gone.Gone/build.json"},
			{method: http.MethodGet, path: "/v1/drafts/ui_gone.Gone/build/component.js"},
			{method: http.MethodPost, path: "/v1/drafts/ui_gone.Gone/publish"},
		}
	)
	for _, c := range cases {
		var rec = do(s, c.method, c.path, c.body)
		if rec.Code != http.StatusNotFound {
			t.Errorf("%s %s answered %d, want 404: %s", c.method, c.path, rec.Code, rec.Body)
		}
		if !strings.Contains(rec.Body.String(), "ui_gone.Gone") {
			t.Errorf("%s %s does not name the draft: %s", c.method, c.path, rec.Body)
		}
	}
}

// TestDraftRoutesWithoutARoot: a service whose --root was emptied
// answers 503 and names the flag.
func TestDraftRoutesWithoutARoot(t *testing.T) {
	var (
		s   = siteOver(fstest.MapFS{}, clientTo(t, "http://127.0.0.1:8099"), scaffold.DefaultHostPackage, "", nil)
		rec = do(s, http.MethodGet, draftsPath, "")
	)
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("GET %s answered %d, want 503: %s", draftsPath, rec.Code, rec.Body)
	}
	if !strings.Contains(rec.Body.String(), "--root") {
		t.Errorf("the refusal does not name the flag: %s", rec.Body)
	}
}
