// The agent surface of 003 section 2, over the draft store. The
// routes an agent drives that phase 4 did not already serve:
//
//	GET  /v1/drafts/{id}/errors.json   the last build's errors, the one shape
//	GET  /v1/drafts/{id}/render.json   the render contract, with no DOM
//	GET  /v1/drafts/{id}/checks.json   the static contract checks
//	POST /v1/drafts/{id}/release       the release door; 403 by default
//	GET  /v1/context.json              what an agent needs in context
//	GET  /v1/rules.md                  the scaffold's AGENTS.md, rendered
//
// The files, the build and the artifacts are the draft routes of
// drafts.go: one surface serves the page and the agent, as 003 ticked.
//
// **Three shapes 003 left open are chosen small here.** The render
// route answers the contract the service can read without a JS
// runtime — the declared renders and the build's state — and no
// serialized DOM: the binary runs no JavaScript, and the DOM is the
// page's preview pane (003's question 2 stays open). The checks are
// the static side of the contract checks the preview runs — the
// manifest's shape, the declared api, the build's cleanliness, a text
// check for the veditor export, and a pack rehearsal — and no test
// runner runs here: 001's tests-in-the-loop open settled on that, in
// the 010 run; 001's PRD holds the reason. The rules render against
// the scaffold's placeholder name, because the rules do not depend on
// the name.
//
// **Release is denied by default**, 003's publish-rights decision: an
// injected "publish yourself" needs a right the edit loop does not
// hold. `--allow-release` opens the door; the page's own publish
// route, publish.go, does not read the flag — a person's button is
// the person's trigger.
package idecmd

import (
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/keys"
	"github.com/wxio/uireg/registry/pack"
	"github.com/wxio/uireg/registry/scaffold"
)

// contextPath is the registry context an agent reads before it writes:
// which types exist, what the host contract offers, where the rules are.
const contextPath = "/v1/context.json"

// rulesPath is the served rules: the scaffold's AGENTS.md, rendered.
const rulesPath = "/v1/rules.md"

// serveDraftErrors answers GET /v1/drafts/{id}/errors.json: the last
// build's errors in the one shape — file, line, column, message, both
// counts 1-based — the shape the editor's squiggles read. A clean
// build answers an empty list; a draft never built is a 404 that says
// what to POST.
func (s *site) serveDraftErrors(w http.ResponseWriter, r *http.Request) {
	var (
		id  string
		ok  bool
		rec buildRecord
		err error
	)
	if id, ok = s.draftID(w, r); !ok {
		return
	}
	if rec, err = s.drafts.readBuild(id); err != nil {
		if os.IsNotExist(err) {
			s.fail(w, r, http.StatusNotFound,
				fmt.Errorf("the draft %q was never built; POST /v1/drafts/%s/build first", id, id))
			return
		}
		s.draftErr(w, r, id, err)
		return
	}
	if rec.Errors == nil {
		rec.Errors = []buildError{}
	}
	s.writeDraftJSON(w, r, http.StatusOK, struct {
		Errors []buildError `json:"errors"`
	}{
		Errors: rec.Errors,
	})
}

// renderAnswer is GET /v1/drafts/{id}/render.json's body. Dom is
// always null today, and Reason says why: the serialized DOM 003 asks
// about is the page's preview pane, and this binary runs no
// JavaScript. The rest is the render contract the service can read:
// the types the manifest declares, and whether a built module is
// there to draw them.
type renderAnswer struct {
	ID      string           `json:"id"`
	Built   bool             `json:"built"`
	Renders []uireg.TypeName `json:"renders"`
	Dom     *string          `json:"dom"`
	Reason  string           `json:"reason"`
}

// renderReason is the one sentence behind the null Dom.
const renderReason = "the service runs no JavaScript, so it serializes no DOM; " +
	"the page's preview pane is the render, and a recorded copy is 003's question 2"

// serveDraftRender answers GET /v1/drafts/{id}/render.json. A draft
// whose uireg.json does not read is a 400 with the pack's own
// sentence: the manifest is what declares the renders.
func (s *site) serveDraftRender(w http.ResponseWriter, r *http.Request) {
	var (
		id  string
		ok  bool
		cfg pack.Config
		err error
	)
	if id, ok = s.draftID(w, r); !ok {
		return
	}
	if _, err = s.drafts.readMeta(id); err != nil {
		s.draftErr(w, r, id, err)
		return
	}
	if cfg, err = pack.ReadConfig(s.drafts.dir(id)); err != nil {
		s.fail(w, r, http.StatusBadRequest,
			fmt.Errorf("the draft %q has no readable manifest: %w", id, err))
		return
	}
	if cfg.Renders == nil {
		cfg.Renders = []uireg.TypeName{}
	}
	s.writeDraftJSON(w, r, http.StatusOK, renderAnswer{
		ID:      id,
		Built:   s.drafts.built(id),
		Renders: cfg.Renders,
		Dom:     nil,
		Reason:  renderReason,
	})
}

// draftCheck is one check's answer: a name, a verdict, and one
// sentence of detail — the error's own where the check failed.
type draftCheck struct {
	Name   string `json:"name"`
	Pass   bool   `json:"pass"`
	Detail string `json:"detail"`
}

// serveDraftChecks answers GET /v1/drafts/{id}/checks.json: the
// static contract checks, run on each read. 003 says "run checks";
// the run here is a read of stored state, so the route is a GET — a
// check that mutates, a test runner say, would be a POST, and none is
// (001's tests-in-the-loop decision).
func (s *site) serveDraftChecks(w http.ResponseWriter, r *http.Request) {
	var (
		id     string
		ok     bool
		checks []draftCheck
		pass   = true
		err    error
	)
	if id, ok = s.draftID(w, r); !ok {
		return
	}
	if _, err = s.drafts.readMeta(id); err != nil {
		s.draftErr(w, r, id, err)
		return
	}
	checks = s.drafts.checks(id)
	for _, c := range checks {
		if !c.Pass {
			pass = false
		}
	}
	s.writeDraftJSON(w, r, http.StatusOK, struct {
		Pass   bool         `json:"pass"`
		Checks []draftCheck `json:"checks"`
	}{
		Pass:   pass,
		Checks: checks,
	})
}

// checks runs the static contract checks over one draft. Each is a
// check the preview runs in the page, cut to what a Go binary reads
// without executing the module; the veditor check says so in its
// detail, because a text check is a weaker claim than an execution.
func (d *draftStore) checks(id string) []draftCheck {
	var (
		out []draftCheck
		cfg pack.Config
		rec buildRecord
		js  []byte
		err error
	)
	// The manifest: the registry's own refusals, read before the
	// release door reads them.
	if cfg, err = pack.ReadConfig(d.dir(id)); err != nil {
		out = append(out, draftCheck{
			Name:   "manifest",
			Pass:   false,
			Detail: err.Error(),
		})
	} else if err = pack.CheckConfig(cfg); err != nil {
		out = append(out, draftCheck{
			Name:   "manifest",
			Pass:   false,
			Detail: err.Error(),
		})
	} else {
		out = append(out, draftCheck{
			Name:   "manifest",
			Pass:   true,
			Detail: fmt.Sprintf("uireg.json names %s %s and renders %d type(s)", cfg.Name, cfg.Version, len(cfg.Renders)),
		})
	}
	// The api: the declared major against the one the page implements.
	// The preview checks the module's exported api; this reads the
	// manifest's declared one.
	if cfg.API == scaffold.DefaultAPI {
		out = append(out, draftCheck{
			Name:   "api",
			Pass:   true,
			Detail: fmt.Sprintf("the manifest declares api %q, the host contract's major", cfg.API),
		})
	} else {
		out = append(out, draftCheck{
			Name:   "api",
			Pass:   false,
			Detail: fmt.Sprintf("the manifest declares api %q; the page implements %q", cfg.API, scaffold.DefaultAPI),
		})
	}
	// The build: the last record is clean and the module is there.
	if rec, err = d.readBuild(id); err != nil {
		out = append(out, draftCheck{
			Name:   "build",
			Pass:   false,
			Detail: fmt.Sprintf("the draft was never built; POST /v1/drafts/%s/build first", id),
		})
	} else if len(rec.Errors) > 0 {
		out = append(out, draftCheck{
			Name:   "build",
			Pass:   false,
			Detail: fmt.Sprintf("the last build failed with %d error(s); GET /v1/drafts/%s/errors.json", len(rec.Errors), id),
		})
	} else if !d.built(id) {
		out = append(out, draftCheck{
			Name:   "build",
			Pass:   false,
			Detail: "the record is clean and the module is missing; build again",
		})
	} else {
		out = append(out, draftCheck{
			Name:   "build",
			Pass:   true,
			Detail: "the last build is clean, and dist/ holds its module",
		})
	}
	// The veditor: the module's text names the contract's members. A
	// text check — the page's preview imports the module and checks
	// the real exports; this one catches a forgotten export cheaply.
	if js, err = os.ReadFile(filepath.Join(d.dir(id), pack.DistDir, pack.ModuleMember)); err != nil {
		out = append(out, draftCheck{
			Name:   "veditor",
			Pass:   false,
			Detail: "no built module to read; build first",
		})
	} else if !strings.Contains(string(js), "veditor") ||
		!(strings.Contains(string(js), "export default") || strings.Contains(string(js), "as default")) {
		out = append(out, draftCheck{
			Name:   "veditor",
			Pass:   false,
			Detail: "the built module's text does not name veditor and a default export; the page would refuse it",
		})
	} else {
		out = append(out, draftCheck{
			Name:   "veditor",
			Pass:   true,
			Detail: "the module's text names veditor and a default export — a text check; the page's preview executes the real contract",
		})
	}
	// The pack: the release door's whole refusal, rehearsed.
	if _, err = pack.Build(d.dir(id)); err != nil {
		out = append(out, draftCheck{
			Name:   "pack",
			Pass:   false,
			Detail: err.Error(),
		})
	} else {
		out = append(out, draftCheck{
			Name:   "pack",
			Pass:   true,
			Detail: "the draft packs; the release door would take it",
		})
	}
	return out
}

// serveDraftRelease answers POST /v1/drafts/{id}/release: the agent
// surface's release door. **It is denied by default** — the 403 comes
// before the draft is even looked up, so a caller without the right
// learns nothing from this route. With `--allow-release` it is the
// publish door's work, through releaseDraft.
func (s *site) serveDraftRelease(w http.ResponseWriter, r *http.Request) {
	var (
		id  string
		ok  bool
		err error
	)
	if !s.allowRelease {
		s.fail(w, r, http.StatusForbidden, fmt.Errorf(
			"release is denied: the agent surface separates the edit loop from the release right "+
				"(003's publish-rights decision). Start the service with --allow-release to open this door"))
		return
	}
	if id, ok = s.draftID(w, r); !ok {
		return
	}
	if _, err = s.drafts.readMeta(id); err != nil {
		s.draftErr(w, r, id, err)
		return
	}
	s.releaseDraft(w, r, id)
}

// contextAnswer is GET /v1/context.json's body: what an agent needs
// in context before it writes a component. Types is the bound type
// names read through the service's client, best effort: a registry
// that does not answer leaves TypesError set and the rest standing,
// because the rules and the contract do not need the registry.
type contextAnswer struct {
	Registry    string   `json:"registry"`
	HostPackage string   `json:"hostPackage"`
	API         string   `json:"api"`
	Solid       string   `json:"solid"`
	Rules       string   `json:"rules"`
	Types       []string `json:"types"`
	TypesError  string   `json:"typesError,omitempty"`
}

// serveContext answers the registry context, 003 section 2: which
// types exist (the binding table's type names, deduplicated and
// sorted), what the host contract offers (the host package, the api
// major, the Solid range), and where the rules are.
func (s *site) serveContext(w http.ResponseWriter, r *http.Request) {
	var (
		ans = contextAnswer{
			Registry:    s.client.URL(),
			HostPackage: s.hostPackage,
			API:         scaffold.DefaultAPI,
			Solid:       scaffold.SolidRange,
			Rules:       rulesPath,
			Types:       []string{},
		}
		bindings []uireg.Binding
		seen     = map[string]bool{}
		err      error
	)
	if bindings, err = s.client.Bindings(); err != nil {
		ans.TypesError = err.Error()
	} else {
		for _, b := range bindings {
			seen[keys.FormatTypeName(b.TypeName)] = true
		}
		for name := range seen {
			ans.Types = append(ans.Types, name)
		}
		sort.Strings(ans.Types)
	}
	s.writeDraftJSON(w, r, http.StatusOK, ans)
}

// serveRules answers GET /v1/rules.md: the scaffold's AGENTS.md — the
// rules a component must not break — rendered by the same code
// `uireg new` writes it with, against the service's host package. The
// name in it is the blank door's placeholder; the rules do not depend
// on the name.
func (s *site) serveRules(w http.ResponseWriter, r *http.Request) {
	var (
		p    scaffold.Params
		text string
		err  error
	)
	if p, err = scaffold.NewParams(defaultScaffoldName, "", "", s.hostPackage); err != nil {
		s.fail(w, r, http.StatusInternalServerError, err)
		return
	}
	if text, err = scaffold.Rules(p); err != nil {
		s.fail(w, r, http.StatusInternalServerError, err)
		return
	}
	w.Header().Set("Content-Type", "text/markdown; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write([]byte(text))
}
