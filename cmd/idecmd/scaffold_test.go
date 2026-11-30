package idecmd

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/wxio/uireg/registry/scaffold"
)

// scaffoldSite is a site with one host package and no page: the
// scaffold route answers whether or not the page was built.
func scaffoldSite(t *testing.T, hostPackage string) *site {
	t.Helper()
	return siteOver(fstest.MapFS{}, clientTo(t, "http://127.0.0.1:8099"), hostPackage, "", nil)
}

// decodeScaffold reads the route's answer.
func decodeScaffold(t *testing.T, body []byte) scaffoldResponse {
	t.Helper()
	var (
		got scaffoldResponse
		err error
	)
	if err = json.Unmarshal(body, &got); err != nil {
		t.Fatalf("the body is not a scaffold response: %v: %s", err, body)
	}
	return got
}

// TestScaffoldRouteAnswersTheEditableFour: the blank door's set is the
// scaffold's editable members — the source, its styles, the sample ADL
// at the module's path, and the manifest.
func TestScaffoldRouteAnswersTheEditableFour(t *testing.T) {
	var (
		s   = scaffoldSite(t, scaffold.DefaultHostPackage)
		rec = get(s, scaffoldPath)
		got scaffoldResponse
	)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET %s answered %d: %s", scaffoldPath, rec.Code, rec.Body)
	}
	got = decodeScaffold(t, rec.Body.Bytes())
	if got.Name != defaultScaffoldName {
		t.Errorf("the name is %q, want %q", got.Name, defaultScaffoldName)
	}
	for _, member := range []string{
		"src/index.tsx",
		"src/component.module.css",
		"adl/ui_sample.adl",
		"uireg.json",
	} {
		if got.Files[member] == "" {
			t.Errorf("the set has no %q; it holds %d members", member, len(got.Files))
		}
	}
	if len(got.Files) != 4 {
		t.Errorf("the set holds %d members, want the editable four", len(got.Files))
	}
	// The manifest is the rendered uireg.json: it parses, and it names
	// the component.
	var manifest struct {
		Name    string `json:"name"`
		Version string `json:"version"`
	}
	if err := json.Unmarshal([]byte(got.Files["uireg.json"]), &manifest); err != nil {
		t.Fatalf("the rendered uireg.json does not parse: %v", err)
	}
	if manifest.Name != defaultScaffoldName || manifest.Version == "" {
		t.Errorf("the manifest is %+v", manifest)
	}
	// The source imports its types from the service's host package.
	if !strings.Contains(got.Files["src/index.tsx"], scaffold.DefaultHostPackage+"/model") {
		t.Errorf("the source does not import %s/model", scaffold.DefaultHostPackage)
	}
}

// TestScaffoldRouteTakesAName: `?name=` renders another component, and
// the sample ADL moves to that module's path.
func TestScaffoldRouteTakesAName(t *testing.T) {
	var (
		s   = scaffoldSite(t, scaffold.DefaultHostPackage)
		rec = get(s, scaffoldPath+"?name=ui_cust_comp.Geoloc")
		got scaffoldResponse
	)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET with a name answered %d: %s", rec.Code, rec.Body)
	}
	got = decodeScaffold(t, rec.Body.Bytes())
	if got.Name != "ui_cust_comp.Geoloc" {
		t.Errorf("the name is %q", got.Name)
	}
	if got.Files["adl/ui_cust_comp.adl"] == "" {
		t.Errorf("the sample ADL is not at the module's path; the set holds %v", keysOf(got.Files))
	}
}

// TestScaffoldRouteRefusesABadName: a name the registry would refuse
// is a 400 here, so the door and `uireg new` refuse alike.
func TestScaffoldRouteRefusesABadName(t *testing.T) {
	var (
		s   = scaffoldSite(t, scaffold.DefaultHostPackage)
		rec = get(s, scaffoldPath+"?name=../escape")
	)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("GET with a bad name answered %d, want 400: %s", rec.Code, rec.Body)
	}
}

// TestScaffoldRouteCarriesTheHostPackage: the flag's specifier lands
// in the rendered source's type imports.
func TestScaffoldRouteCarriesTheHostPackage(t *testing.T) {
	var (
		s   = scaffoldSite(t, "@acme/adl-ui")
		rec = get(s, scaffoldPath)
		got scaffoldResponse
	)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET %s answered %d: %s", scaffoldPath, rec.Code, rec.Body)
	}
	got = decodeScaffold(t, rec.Body.Bytes())
	if !strings.Contains(got.Files["src/index.tsx"], "'@acme/adl-ui/model'") {
		t.Error("the source does not import the flag's host package")
	}
}

// keysOf is a map's keys, for one error line.
func keysOf(m map[string]string) []string {
	var out = make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	return out
}
