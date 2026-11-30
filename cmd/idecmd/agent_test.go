package idecmd

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/wxio/uireg/registry/scaffold"
)

// checksAnswer decodes GET /v1/drafts/{id}/checks.json.
type checksAnswer struct {
	Pass   bool         `json:"pass"`
	Checks []draftCheck `json:"checks"`
}

// checkByName finds one check in an answer, by its name.
func checkByName(t *testing.T, ans checksAnswer, name string) draftCheck {
	t.Helper()
	for _, c := range ans.Checks {
		if c.Name == name {
			return c
		}
	}
	t.Fatalf("the checks answer holds no %q: %+v", name, ans.Checks)
	return draftCheck{}
}

// buildDraft builds one draft through its build route and fails the
// test on a refusal. The response may still carry errors; the caller
// reads them.
func buildDraft(t *testing.T, s *site, id, entry string, files map[string]string) buildResponse {
	t.Helper()
	var (
		body, _ = json.Marshal(buildRequest{
			Entry: entry,
			Files: files,
		})
		rec = do(s, http.MethodPost, "/v1/drafts/"+id+"/build", string(body))
		res buildResponse
	)
	if rec.Code != http.StatusOK {
		t.Fatalf("the build answered %d: %s", rec.Code, rec.Body)
	}
	jsonBody(t, rec, &res)
	return res
}

// TestAgentErrorsRoute: GET /v1/drafts/{id}/errors.json is the last
// build's errors in the one shape — and an empty list, not an
// absence, for a clean build.
func TestAgentErrorsRoute(t *testing.T) {
	var (
		s, _ = draftSite(t)
		rec  *httptest.ResponseRecorder
		got  struct {
			Errors []buildError `json:"errors"`
		}
	)
	createDraft(t, s, "ui_hello.Hello", draftSet("seed"))
	// Never built: a 404 that says what to POST.
	if rec = do(s, http.MethodGet, "/v1/drafts/ui_hello.Hello/errors.json", ""); rec.Code != http.StatusNotFound {
		t.Fatalf("errors of an unbuilt draft answered %d, want 404: %s", rec.Code, rec.Body)
	}
	if !strings.Contains(rec.Body.String(), "/build") {
		t.Errorf("the 404 does not say what to POST: %s", rec.Body)
	}
	// A failed build: the shape carries the place.
	buildDraft(t, s, "ui_hello.Hello", "src/index.js", map[string]string{
		"src/index.js": "const broken = (;\n",
	})
	if rec = do(s, http.MethodGet, "/v1/drafts/ui_hello.Hello/errors.json", ""); rec.Code != http.StatusOK {
		t.Fatalf("errors of a failed build answered %d: %s", rec.Code, rec.Body)
	}
	jsonBody(t, rec, &got)
	if len(got.Errors) == 0 {
		t.Fatal("a failed build answered no errors")
	}
	if got.Errors[0].File != "src/index.js" || got.Errors[0].Line < 1 || got.Errors[0].Message == "" {
		t.Errorf("the error is not the one shape: %+v", got.Errors[0])
	}
	// A clean build: an empty list, in the body as [].
	buildDraft(t, s, "ui_hello.Hello", "src/index.js", tinySet)
	if rec = do(s, http.MethodGet, "/v1/drafts/ui_hello.Hello/errors.json", ""); rec.Code != http.StatusOK {
		t.Fatalf("errors of a clean build answered %d: %s", rec.Code, rec.Body)
	}
	if !strings.Contains(rec.Body.String(), `"errors":[]`) {
		t.Errorf("a clean build's errors are not the empty list: %s", rec.Body)
	}
	// A missing draft is a 404 that names it.
	if rec = do(s, http.MethodGet, "/v1/drafts/ui_gone.Gone/errors.json", ""); rec.Code != http.StatusNotFound {
		t.Errorf("errors of a missing draft answered %d, want 404: %s", rec.Code, rec.Body)
	}
}

// TestAgentRenderRoute: GET /v1/drafts/{id}/render.json answers the
// render contract the service can read — the declared renders and the
// build's state — and no DOM, with the reason on its face.
func TestAgentRenderRoute(t *testing.T) {
	var (
		s, _ = draftSite(t)
		rec  *httptest.ResponseRecorder
		got  struct {
			ID      string `json:"id"`
			Built   bool   `json:"built"`
			Renders []struct {
				ModuleName string `json:"moduleName"`
				Name       string `json:"name"`
			} `json:"renders"`
			Dom    *string `json:"dom"`
			Reason string  `json:"reason"`
		}
	)
	createDraft(t, s, "ui_hello.Hello", draftSet("seed"))
	if rec = do(s, http.MethodGet, "/v1/drafts/ui_hello.Hello/render.json", ""); rec.Code != http.StatusOK {
		t.Fatalf("the render answered %d: %s", rec.Code, rec.Body)
	}
	jsonBody(t, rec, &got)
	if got.Built {
		t.Error("an unbuilt draft says built")
	}
	if len(got.Renders) != 1 || got.Renders[0].ModuleName != "ui_hello" || got.Renders[0].Name != "Hello" {
		t.Errorf("the renders are %+v, want the manifest's one type", got.Renders)
	}
	if got.Dom != nil || got.Reason == "" {
		t.Errorf("the answer must carry a null dom and its reason: dom=%v reason=%q", got.Dom, got.Reason)
	}
	if !strings.Contains(rec.Body.String(), `"dom":null`) {
		t.Errorf("the body does not say dom is null: %s", rec.Body)
	}
	// After a build, built flips.
	buildDraft(t, s, "ui_hello.Hello", "src/index.js", tinySet)
	if rec = do(s, http.MethodGet, "/v1/drafts/ui_hello.Hello/render.json", ""); rec.Code != http.StatusOK {
		t.Fatalf("the render answered %d: %s", rec.Code, rec.Body)
	}
	jsonBody(t, rec, &got)
	if !got.Built {
		t.Error("a built draft says unbuilt")
	}
	// A draft with no manifest is a 400 that says so.
	createDraft(t, s, "ui_bare.Bare", map[string]string{
		"src/index.tsx": "export default 1;\n",
	})
	if rec = do(s, http.MethodGet, "/v1/drafts/ui_bare.Bare/render.json", ""); rec.Code != http.StatusBadRequest {
		t.Errorf("a draft with no manifest answered %d, want 400: %s", rec.Code, rec.Body)
	}
}

// TestAgentChecksRoute: the static contract checks, each named, and
// the one verdict over them. A fresh draft fails on the build side
// and passes on the manifest side; a built one passes whole.
func TestAgentChecksRoute(t *testing.T) {
	var (
		s, _ = draftSite(t)
		rec  *httptest.ResponseRecorder
		got  checksAnswer
	)
	createDraft(t, s, "ui_hello.Hello", draftSet("seed"))
	if rec = do(s, http.MethodGet, "/v1/drafts/ui_hello.Hello/checks.json", ""); rec.Code != http.StatusOK {
		t.Fatalf("the checks answered %d: %s", rec.Code, rec.Body)
	}
	jsonBody(t, rec, &got)
	if got.Pass {
		t.Error("an unbuilt draft passed the checks")
	}
	if c := checkByName(t, got, "manifest"); !c.Pass {
		t.Errorf("the manifest check failed on a good manifest: %s", c.Detail)
	}
	if c := checkByName(t, got, "api"); !c.Pass {
		t.Errorf("the api check failed on api 1: %s", c.Detail)
	}
	for _, name := range []string{"build", "veditor", "pack"} {
		if c := checkByName(t, got, name); c.Pass {
			t.Errorf("the %s check passed before a build", name)
		}
	}
	// After a clean build of a module that carries the contract, the
	// whole set passes.
	buildDraft(t, s, "ui_hello.Hello", "src/index.js", tinySet)
	if rec = do(s, http.MethodGet, "/v1/drafts/ui_hello.Hello/checks.json", ""); rec.Code != http.StatusOK {
		t.Fatalf("the checks answered %d: %s", rec.Code, rec.Body)
	}
	got = checksAnswer{}
	jsonBody(t, rec, &got)
	if !got.Pass {
		t.Errorf("a built draft did not pass: %+v", got.Checks)
	}
	// A manifest on another api major fails the api check and says
	// both majors.
	var wrongAPI = draftSet("api")
	wrongAPI["uireg.json"] = strings.Replace(wrongAPI["uireg.json"], `"api":"1"`, `"api":"2"`, 1)
	createDraft(t, s, "ui_two.Two", wrongAPI)
	if rec = do(s, http.MethodGet, "/v1/drafts/ui_two.Two/checks.json", ""); rec.Code != http.StatusOK {
		t.Fatalf("the checks answered %d: %s", rec.Code, rec.Body)
	}
	got = checksAnswer{}
	jsonBody(t, rec, &got)
	if c := checkByName(t, got, "api"); c.Pass || !strings.Contains(c.Detail, `"2"`) {
		t.Errorf("the api check on api 2 is %+v, want a failure naming the major", c)
	}
}

// TestAgentContextRoute: the context carries the registry, the host
// contract's facts and the rules path; the types are the binding
// table's, best effort — a registry that does not answer leaves the
// rest standing.
func TestAgentContextRoute(t *testing.T) {
	var (
		reg = testRegistry(t)
		s   = siteOver(fstest.MapFS{}, clientTo(t, reg.URL), scaffold.DefaultHostPackage, t.TempDir(), nil)
		rec *httptest.ResponseRecorder
		got contextAnswer
	)
	if rec = do(s, http.MethodGet, contextPath, ""); rec.Code != http.StatusOK {
		t.Fatalf("the context answered %d: %s", rec.Code, rec.Body)
	}
	jsonBody(t, rec, &got)
	if got.Registry == "" || got.HostPackage != scaffold.DefaultHostPackage {
		t.Errorf("the context lost the service's facts: %+v", got)
	}
	if got.API != scaffold.DefaultAPI || got.Solid != scaffold.SolidRange {
		t.Errorf("the context lost the contract's facts: %+v", got)
	}
	if got.Rules != rulesPath {
		t.Errorf("the context names %q as the rules, want %q", got.Rules, rulesPath)
	}
	if got.Types == nil || len(got.Types) != 0 || got.TypesError != "" {
		t.Errorf("an empty registry must answer an empty types list: %+v", got)
	}
	// A registry that refuses: the types are gone, the error named,
	// the rest standing.
	var broken = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "boom", http.StatusInternalServerError)
	}))
	defer broken.Close()
	s = siteOver(fstest.MapFS{}, clientTo(t, broken.URL), scaffold.DefaultHostPackage, t.TempDir(), nil)
	if rec = do(s, http.MethodGet, contextPath, ""); rec.Code != http.StatusOK {
		t.Fatalf("the context answered %d: %s", rec.Code, rec.Body)
	}
	got = contextAnswer{}
	jsonBody(t, rec, &got)
	if got.TypesError == "" || got.HostPackage != scaffold.DefaultHostPackage {
		t.Errorf("a broken registry must leave the context standing with the error named: %+v", got)
	}
}

// TestAgentRulesRoute: the served rules are the scaffold's AGENTS.md,
// rendered against the service's host package.
func TestAgentRulesRoute(t *testing.T) {
	var (
		s   = siteOver(fstest.MapFS{}, clientTo(t, "http://127.0.0.1:8099"), "@acme/adl-ui", "", nil)
		rec = do(s, http.MethodGet, rulesPath, "")
	)
	if rec.Code != http.StatusOK {
		t.Fatalf("the rules answered %d: %s", rec.Code, rec.Body)
	}
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "text/markdown") {
		t.Errorf("the rules are served as %q, want text/markdown", ct)
	}
	if !strings.Contains(rec.Body.String(), "Three rules you must not undo") {
		t.Error("the rules lost the three rules")
	}
	if !strings.Contains(rec.Body.String(), "@acme/adl-ui") {
		t.Error("the rules were not rendered against the service's host package")
	}
}

// TestAgentReleaseDeniedByDefault: the release door answers 403
// without `--allow-release`, before any draft is looked up — and the
// page's own publish door keeps working beside it.
func TestAgentReleaseDeniedByDefault(t *testing.T) {
	var (
		reg  = testRegistry(t)
		s    = siteOver(fstest.MapFS{}, clientTo(t, reg.URL), scaffold.DefaultHostPackage, t.TempDir(), nil)
		fork = forkExample(t, "datepicker", "ui_date.Date", "ui_date.adl")
		rec  *httptest.ResponseRecorder
	)
	createDraft(t, s, fork.name, fork.files)
	buildDraft(t, s, fork.name, "src/index.js", fork.build)
	if rec = do(s, http.MethodPost, "/v1/drafts/"+fork.name+"/release", ""); rec.Code != http.StatusForbidden {
		t.Fatalf("the release answered %d, want 403: %s", rec.Code, rec.Body)
	}
	if !strings.Contains(rec.Body.String(), "--allow-release") {
		t.Errorf("the refusal does not name the flag: %s", rec.Body)
	}
	// The denial comes first: a missing draft is still a 403, so the
	// route tells a caller without the right nothing about the store.
	if rec = do(s, http.MethodPost, "/v1/drafts/ui_gone.Gone/release", ""); rec.Code != http.StatusForbidden {
		t.Errorf("the release of a missing draft answered %d, want 403: %s", rec.Code, rec.Body)
	}
	// The page's door is apart and still open.
	if rec = do(s, http.MethodPost, "/v1/drafts/"+fork.name+"/publish", ""); rec.Code != http.StatusOK {
		t.Errorf("the page's publish answered %d beside the denied release: %s", rec.Code, rec.Body)
	}
}

// TestAgentReleaseAllowed: with the flag, the release door is the
// publish door's work — the package lands, the bindings are written.
func TestAgentReleaseAllowed(t *testing.T) {
	var (
		reg  = testRegistry(t)
		s    = siteOver(fstest.MapFS{}, clientTo(t, reg.URL), scaffold.DefaultHostPackage, t.TempDir(), nil)
		fork = forkExample(t, "datepicker", "ui_date.Date", "ui_date.adl")
		rec  *httptest.ResponseRecorder
	)
	s.allowRelease = true
	createDraft(t, s, fork.name, fork.files)
	buildDraft(t, s, fork.name, "src/index.js", fork.build)
	if rec = do(s, http.MethodPost, "/v1/drafts/"+fork.name+"/release", ""); rec.Code != http.StatusOK {
		t.Fatalf("the allowed release answered %d: %s", rec.Code, rec.Body)
	}
	var m, bs = publishResponse(t, rec)
	if m.Name != fork.name {
		t.Errorf("the registry kept %s, want %s", m.Name, fork.name)
	}
	if len(bs) != fork.renders {
		t.Errorf("the release wrote %d bindings, want %d", len(bs), fork.renders)
	}
	// A missing draft is a 404 once the right is held.
	if rec = do(s, http.MethodPost, "/v1/drafts/ui_gone.Gone/release", ""); rec.Code != http.StatusNotFound {
		t.Errorf("the release of a missing draft answered %d, want 404: %s", rec.Code, rec.Body)
	}
}

// TestAgentScriptedHarness is 003's question 1, attempted at a
// scripted scale: a client plays the harness and walks the whole
// surface — rules, context, the blank, the draft, the build, the
// errors, the fix, the checks, the denied release, the allowed one.
// **It is a script, not a model**: the one step a model would do that
// the script cannot is the Solid transform, and that is the recorded
// finding — the blank's .tsx does not build through the surface
// alone, and the committed fixture stands in for the transform here
// as the page does for a person. 003's PRD holds the record.
func TestAgentScriptedHarness(t *testing.T) {
	var (
		reg      = testRegistry(t)
		s        = siteOver(fstest.MapFS{}, clientTo(t, reg.URL), scaffold.DefaultHostPackage, t.TempDir(), nil)
		fork     = forkExample(t, "geoloc", "ui_cust_comp.Geoloc", "ui_cust_comp.adl")
		rec      *httptest.ResponseRecorder
		blank    scaffoldResponse
		res      buildResponse
		errsBody struct {
			Errors []buildError `json:"errors"`
		}
		checks checksAnswer
		ctx    contextAnswer
	)
	// 1. The harness reads the rules and the context first.
	if rec = do(s, http.MethodGet, rulesPath, ""); rec.Code != http.StatusOK {
		t.Fatalf("the rules answered %d", rec.Code)
	}
	if rec = do(s, http.MethodGet, contextPath, ""); rec.Code != http.StatusOK {
		t.Fatalf("the context answered %d", rec.Code)
	}
	// 2. The blank door: the scaffold's editable four.
	if rec = do(s, http.MethodGet, scaffoldPath, ""); rec.Code != http.StatusOK {
		t.Fatalf("the scaffold answered %d", rec.Code)
	}
	jsonBody(t, rec, &blank)
	if _, ok := blank.Files["src/index.tsx"]; !ok {
		t.Fatalf("the blank holds no src/index.tsx: %v", blank.Files)
	}
	// 3. The blank as a draft, and the first build attempt: the raw
	// .tsx. The surface refuses it by design — the Solid transform
	// lives in the page, not in the binary — and this is the recorded
	// lack of 003's question 1.
	createDraft(t, s, blank.Name, blank.Files)
	res = buildDraft(t, s, blank.Name, "src/index.tsx", blank.Files)
	if len(res.Errors) == 0 {
		t.Fatal("the untransformed blank built; 003's recorded lack is stale")
	}
	if !strings.Contains(res.Errors[0].Message, "untransformed") {
		t.Errorf("the refusal does not name the transform: %+v", res.Errors[0])
	}
	// 4. The harness stands in the transform (the fixture is the
	// page's transform, committed) and continues on the fork — with a
	// defect first, so the error loop runs.
	var broken = map[string]string{}
	for k, v := range fork.build {
		broken[k] = v
	}
	broken["src/index.js"] = "const broken = (;\n" + broken["src/index.js"]
	createDraft(t, s, fork.name, fork.files)
	if res = buildDraft(t, s, fork.name, "src/index.js", broken); len(res.Errors) == 0 {
		t.Fatal("the broken set built")
	}
	// 5. The errors read back in the one shape, with the place.
	if rec = do(s, http.MethodGet, "/v1/drafts/"+fork.name+"/errors.json", ""); rec.Code != http.StatusOK {
		t.Fatalf("the errors answered %d", rec.Code)
	}
	jsonBody(t, rec, &errsBody)
	if len(errsBody.Errors) == 0 || errsBody.Errors[0].File != "src/index.js" || errsBody.Errors[0].Line != 1 {
		t.Fatalf("the errors do not place the defect: %+v", errsBody.Errors)
	}
	// 6. The fix, and a clean build.
	if res = buildDraft(t, s, fork.name, "src/index.js", fork.build); len(res.Errors) != 0 {
		t.Fatalf("the fixed set did not build: %+v", res.Errors)
	}
	// 7. The checks pass.
	if rec = do(s, http.MethodGet, "/v1/drafts/"+fork.name+"/checks.json", ""); rec.Code != http.StatusOK {
		t.Fatalf("the checks answered %d", rec.Code)
	}
	jsonBody(t, rec, &checks)
	if !checks.Pass {
		t.Fatalf("the checks did not pass: %+v", checks.Checks)
	}
	// 8. The release is denied without the right.
	if rec = do(s, http.MethodPost, "/v1/drafts/"+fork.name+"/release", ""); rec.Code != http.StatusForbidden {
		t.Fatalf("the release answered %d, want 403", rec.Code)
	}
	// 9. With the right, the release lands, and the context then
	// names the published types.
	s.allowRelease = true
	if rec = do(s, http.MethodPost, "/v1/drafts/"+fork.name+"/release", ""); rec.Code != http.StatusOK {
		t.Fatalf("the allowed release answered %d: %s", rec.Code, rec.Body)
	}
	if rec = do(s, http.MethodGet, contextPath, ""); rec.Code != http.StatusOK {
		t.Fatalf("the context answered %d", rec.Code)
	}
	jsonBody(t, rec, &ctx)
	if len(ctx.Types) != fork.renders {
		t.Errorf("the context names %d types after the release, want %d: %v",
			len(ctx.Types), fork.renders, ctx.Types)
	}
}
