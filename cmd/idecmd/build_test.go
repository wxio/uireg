package idecmd

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/wxio/uireg/registry/scaffold"
)

// tinySet is a virtual file set in the shape the page's Solid
// transform sends: plain JavaScript that imports the shared names
// bare, and one CSS module. It is written here, not derived from an
// example, so these tests run with no fixture on disk.
var tinySet = map[string]string{
	"src/index.js": `import { createSignal } from "solid-js";
import { template as _$template } from "solid-js/web";
import styles from "./component.module.css";
const _tmpl$ = _$template("<div><button>press</button></div>");
const component = {
  api: "1",
  renders: [{ moduleName: "ui_hello", name: "Hello" }],
  keys: [],
  veditor(ctx, host) {
    const [n, setN] = createSignal(0);
    return { root: styles.root, n, setN, el: _tmpl$() };
  },
};
export default component;
`,
	"src/component.module.css": `.root { border: 1px solid #ccc; }
`,
}

// postBuild drives one request through the site's mux.
func postBuild(t *testing.T, s *site, body string) *httptest.ResponseRecorder {
	t.Helper()
	var (
		rec = httptest.NewRecorder()
		req = httptest.NewRequest(http.MethodPost, buildPath, strings.NewReader(body))
	)
	s.mux().ServeHTTP(rec, req)
	return rec
}

// buildOnce builds one file set through the route and decodes the
// answer. The transport is the mux, so these tests cover the route and
// not only the bundler.
func buildOnce(t *testing.T, s *site, entry string, files map[string]string) buildResponse {
	t.Helper()
	var (
		body []byte
		rec  *httptest.ResponseRecorder
		res  buildResponse
		err  error
	)
	if body, err = json.Marshal(buildRequest{
		Entry: entry,
		Files: files,
	}); err != nil {
		t.Fatalf("marshalling the request: %v", err)
	}
	if rec = postBuild(t, s, string(body)); rec.Code != http.StatusOK {
		t.Fatalf("POST %s answered %d: %s", buildPath, rec.Code, rec.Body)
	}
	if err = json.Unmarshal(rec.Body.Bytes(), &res); err != nil {
		t.Fatalf("the answer is not a build response: %v: %s", err, rec.Body)
	}
	return res
}

// hasDefaultExport reads the one export the loader imports. esbuild
// writes it as `export { x as default }`; a source could also carry it
// through as `export default`.
func hasDefaultExport(js string) bool {
	return strings.Contains(js, "as default") || strings.Contains(js, "export default")
}

// buildSite is a site for the build tests: no page, a client the route
// never asks.
func buildSite(t *testing.T) *site {
	t.Helper()
	return siteOver(fstest.MapFS{}, clientTo(t, "http://127.0.0.1:8099"), scaffold.DefaultHostPackage, "", nil)
}

// TestBuildIsByteStable: the same set answers the same bytes, twice —
// 001's question 1 on the always-on fixture. The example's run is
// TestBuildsTheTransformedExamples.
func TestBuildIsByteStable(t *testing.T) {
	var (
		s     = buildSite(t)
		first = buildOnce(t, s, "src/index.js", tinySet)
		again = buildOnce(t, s, "src/index.js", tinySet)
	)
	if len(first.Errors) > 0 {
		t.Fatalf("the build failed: %+v", first.Errors)
	}
	if first.JS != again.JS || first.CSS != again.CSS {
		t.Error("two builds of the same set differ")
	}
	if first.JSHash != again.JSHash || first.CSSHash != again.CSSHash {
		t.Error("two builds of the same set answer different hashes")
	}
}

// TestBuildMeetsThePublishedUnitRules: one ES module, the shared names
// bare, the stylesheet apart, and the hashes the members' own.
func TestBuildMeetsThePublishedUnitRules(t *testing.T) {
	var (
		s   = buildSite(t)
		res = buildOnce(t, s, "src/index.js", tinySet)
		sum [32]byte
	)
	if len(res.Errors) > 0 {
		t.Fatalf("the build failed: %+v", res.Errors)
	}
	if !hasDefaultExport(res.JS) {
		t.Error("the bundle has no default export")
	}
	for _, name := range []string{`"solid-js"`, `"solid-js/web"`} {
		if !strings.Contains(res.JS, name) {
			t.Errorf("the bundle does not import %s bare", name)
		}
	}
	if strings.Contains(res.JS, "createSignal =") && strings.Contains(res.JS, "function createSignal") {
		t.Error("the bundle carries a copy of solid-js")
	}
	if !strings.Contains(res.CSS, "border") {
		t.Errorf("the stylesheet lost its rule: %q", res.CSS)
	}
	// local-css: the class name is hashed, and the JS carries the same
	// generated name the CSS declares.
	if strings.Contains(res.CSS, ".root {") {
		t.Error("the CSS module kept its source class name; the loader did not scope it")
	}
	sum = sha256.Sum256([]byte(res.JS))
	if res.JSHash != hex.EncodeToString(sum[:]) {
		t.Errorf("jsHash is not the SHA-256 of js")
	}
	sum = sha256.Sum256([]byte(res.CSS))
	if res.CSSHash != hex.EncodeToString(sum[:]) {
		t.Errorf("cssHash is not the SHA-256 of css")
	}
}

// TestBuildMapsAnErrorToTheShape: a broken source answers 200 and the
// one error shape — file, line, column, message, both counts 1-based.
func TestBuildMapsAnErrorToTheShape(t *testing.T) {
	var (
		s     = buildSite(t)
		files = map[string]string{
			// The defect is on line 2: an unclosed parenthesis.
			"src/index.js": "const a = 1;\nconst b = (a +;\nexport default b;\n",
		}
		res = buildOnce(t, s, "src/index.js", files)
	)
	if len(res.Errors) == 0 {
		t.Fatal("a broken source built")
	}
	if res.JS != "" {
		t.Error("a failed build still carries js")
	}
	var e = res.Errors[0]
	if e.File != "src/index.js" {
		t.Errorf("the error names %q, want src/index.js", e.File)
	}
	if e.Line != 2 {
		t.Errorf("the error is at line %d, want 2", e.Line)
	}
	if e.Column < 1 {
		t.Errorf("the error's column is %d, want 1-based", e.Column)
	}
	if e.Message == "" {
		t.Error("the error has no message")
	}
}

// TestBuildRefusesAnUnknownBareImport: a bare specifier that is not a
// shared name is an error that names it and the shared set.
func TestBuildRefusesAnUnknownBareImport(t *testing.T) {
	var (
		s     = buildSite(t)
		files = map[string]string{
			"src/index.js": `import x from "left-pad";` + "\nexport default x;\n",
		}
		res = buildOnce(t, s, "src/index.js", files)
	)
	if len(res.Errors) == 0 {
		t.Fatal("an unknown bare import built")
	}
	if !strings.Contains(res.Errors[0].Message, "left-pad") {
		t.Errorf("the error does not name the import: %q", res.Errors[0].Message)
	}
	if !strings.Contains(res.Errors[0].Message, "solid-js/web") {
		t.Errorf("the error does not name the shared set: %q", res.Errors[0].Message)
	}
	if res.Errors[0].File != "src/index.js" || res.Errors[0].Line != 1 {
		t.Errorf("the error lost the import's place: %+v", res.Errors[0])
	}
}

// TestBuildRefusesAnUntransformedTSX: a .tsx member is refused by
// name — esbuild's JSX is not Solid's, 001 section 3.2.
func TestBuildRefusesAnUntransformedTSX(t *testing.T) {
	var (
		s     = buildSite(t)
		files = map[string]string{
			"src/index.tsx": "export default () => <div/>;\n",
		}
		res = buildOnce(t, s, "src/index.tsx", files)
	)
	if len(res.Errors) == 0 {
		t.Fatal("an untransformed .tsx built")
	}
	if !strings.Contains(res.Errors[0].Message, "transform") {
		t.Errorf("the refusal does not name the transform: %q", res.Errors[0].Message)
	}
}

// TestBuildRefusesABadRequest: a body that is not the request shape is
// a 400, before any bundling.
func TestBuildRefusesABadRequest(t *testing.T) {
	var cases = []struct {
		name string
		body string
	}{
		{name: "not JSON", body: "entry=src/index.js"},
		{name: "no files", body: `{"entry":"src/index.js","files":{}}`},
		{name: "no entry", body: `{"files":{"a.js":""}}`},
		{name: "an entry outside the set", body: `{"entry":"src/other.js","files":{"src/index.js":""}}`},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			var (
				s   = buildSite(t)
				rec = postBuild(t, s, c.body)
			)
			if rec.Code != http.StatusBadRequest {
				t.Errorf("POST answered %d, want 400: %s", rec.Code, rec.Body)
			}
		})
	}
}

// readFixtureSet reads one transformed example from testdata/build.
// web/ide/scripts/make-go-fixture.mjs writes the fixture, and
// web/ide/test/fixture.test.ts fails when it drifts from the example
// source.
func readFixtureSet(t *testing.T, name string) map[string]string {
	t.Helper()
	var (
		root  = filepath.Join("testdata", "build", name)
		files = map[string]string{}
		err   error
	)
	if _, err = os.Stat(root); err != nil {
		t.Fatalf("the fixture %s is not there; run: node web/ide/scripts/make-go-fixture.mjs", root)
	}
	err = filepath.WalkDir(root, func(p string, d fs.DirEntry, walkErr error) error {
		if walkErr != nil || d.IsDir() {
			return walkErr
		}
		var data []byte
		var readErr error
		if data, readErr = os.ReadFile(p); readErr != nil {
			return readErr
		}
		files[filepath.ToSlash(strings.TrimPrefix(p, root+string(filepath.Separator)))] = string(data)
		return nil
	})
	if err != nil {
		t.Fatalf("reading the fixture: %v", err)
	}
	return files
}

// TestBuildsTheTransformedExamples: the bundled examples, through the
// whole pipeline's server half — the page's transform wrote the
// fixture, this route bundles it. Byte-stable, 001's question 1: two
// builds answer the same bytes, and the output is the ESM shape the
// loader imports.
func TestBuildsTheTransformedExamples(t *testing.T) {
	for _, name := range []string{"datepicker", "geoloc"} {
		t.Run(name, func(t *testing.T) {
			var (
				s     = buildSite(t)
				files = readFixtureSet(t, name)
				first = buildOnce(t, s, "src/index.js", files)
				again = buildOnce(t, s, "src/index.js", files)
			)
			if len(first.Errors) > 0 {
				t.Fatalf("the transformed example did not build: %+v", first.Errors)
			}
			if first.JS != again.JS || first.CSS != again.CSS || first.JSHash != again.JSHash {
				t.Error("two builds of the transformed example differ")
			}
			if !hasDefaultExport(first.JS) {
				t.Error("the bundle has no default export")
			}
			if !strings.Contains(first.JS, `"solid-js/web"`) {
				t.Error("the bundle does not import solid-js/web bare")
			}
			if strings.Contains(first.JS, "@host/adl-ui") {
				t.Error("a type-only import survived into the bundle")
			}
			if first.CSS == "" {
				t.Error("the example's stylesheet is empty")
			}
		})
	}
}

// TestBuildLoopCostMilliseconds: 001's question 2 — the build route's
// cost on the transformed geoloc component, as the median over 21
// runs. The number lands in 001's PRD; this test keeps it honest and
// fails only when the loop grows past half a second.
func TestBuildLoopCostMilliseconds(t *testing.T) {
	var (
		s     = buildSite(t)
		files = readFixtureSet(t, "geoloc")
		runs  = 21
		times = make([]time.Duration, 0, runs)
		body  []byte
		err   error
	)
	if body, err = json.Marshal(buildRequest{
		Entry: "src/index.js",
		Files: files,
	}); err != nil {
		t.Fatalf("marshalling the request: %v", err)
	}
	for i := 0; i < runs; i++ {
		var (
			rec   = httptest.NewRecorder()
			req   = httptest.NewRequest(http.MethodPost, buildPath, bytes.NewReader(body))
			start = time.Now()
		)
		s.mux().ServeHTTP(rec, req)
		times = append(times, time.Since(start))
		if rec.Code != http.StatusOK {
			t.Fatalf("run %d answered %d: %s", i, rec.Code, rec.Body)
		}
	}
	sort.Slice(times, func(i, j int) bool { return times[i] < times[j] })
	var median = times[runs/2]
	t.Logf("the build route on geoloc: median %.1f ms over %d runs (min %.1f, max %.1f)",
		float64(median.Microseconds())/1000, runs,
		float64(times[0].Microseconds())/1000,
		float64(times[runs-1].Microseconds())/1000)
	if median > 500*time.Millisecond {
		t.Errorf("the build loop costs %v, past the half second a keystroke loop can carry", median)
	}
}
