package server

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"
	"testing/fstest"
)

// TestLandingPage: GET / answers the landing page, prd section 24.1. It
// is the front door, so this is the one case that says what a person
// meets first.
func TestLandingPage(t *testing.T) {
	var (
		h, _, _ = newServer(t, Config{
			Pages: true,
		})
		w    = httptest.NewRecorder()
		r    = httptest.NewRequest(http.MethodGet, "/", nil)
		body string
	)
	h.ServeHTTP(w, r)
	if w.Code != http.StatusOK {
		t.Fatalf("GET /: %d, want 200: %s", w.Code, w.Body.String())
	}
	if got := w.Header().Get("Content-Type"); !strings.HasPrefix(got, "text/html") {
		t.Errorf("GET /: Content-Type %q, want text/html", got)
	}
	body = w.Body.String()
	// The two pages it links, and the warning.
	for _, want := range []string{
		`href="/registry/"`,
		`href="/tutorial/"`,
		"There is no auth",
	} {
		if !strings.Contains(body, want) {
			t.Errorf("the landing page does not hold %q", want)
		}
	}
	// A part of the admin page alone, so a `/` that answered the old
	// page fails here. prd section 24.2 moved it to /registry/.
	if strings.Contains(body, `id="panel-components"`) {
		t.Errorf("GET / answered the admin page, which moved to /registry/")
	}
	if got := w.Header().Get("ETag"); got == "" {
		t.Errorf("GET /: no ETag; a page in the binary has one")
	}
}

// TestLandingTrimmed: with Config.NoTutorial, the landing page holds
// no tutorial card and still links the admin page, 007 prd section 3.
// It is the registry service's front door: the route is not served, so
// the page must not name it.
func TestLandingTrimmed(t *testing.T) {
	var (
		h, _, _ = newServer(t, Config{
			Pages:      true,
			NoTutorial: true,
		})
		w    = httptest.NewRecorder()
		r    = httptest.NewRequest(http.MethodGet, "/", nil)
		body string
	)
	h.ServeHTTP(w, r)
	if w.Code != http.StatusOK {
		t.Fatalf("GET /: %d, want 200: %s", w.Code, w.Body.String())
	}
	body = w.Body.String()
	for _, gone := range []string{"/tutorial/", "The tutorial"} {
		if strings.Contains(body, gone) {
			t.Errorf("the trimmed landing page still holds %q", gone)
		}
	}
	for _, want := range []string{
		`href="/registry/"`,
		"There is no auth",
	} {
		if !strings.Contains(body, want) {
			t.Errorf("the trimmed landing page does not hold %q", want)
		}
	}
}

// TestNoTutorial: Config.NoTutorial leaves the tutorial route off while
// the other pages serve, 007 prd section 3. The route is not there at
// all, so the answer is a 404 and not the placeholder's 503.
func TestNoTutorial(t *testing.T) {
	var (
		h, _, _ = newServer(t, Config{
			Pages:      true,
			NoTutorial: true,
		})
		w *httptest.ResponseRecorder
		r *http.Request
	)
	for _, page := range []string{"/", "/registry/"} {
		w = httptest.NewRecorder()
		r = httptest.NewRequest(http.MethodGet, page, nil)
		h.ServeHTTP(w, r)
		if w.Code != http.StatusOK {
			t.Errorf("GET %s: %d, want 200", page, w.Code)
		}
	}
	w = httptest.NewRecorder()
	r = httptest.NewRequest(http.MethodGet, "/tutorial/", nil)
	h.ServeHTTP(w, r)
	if w.Code != http.StatusNotFound {
		t.Errorf("GET /tutorial/: %d, want 404", w.Code)
	}
}

// TestLandingHoldsNoDeadLink: every link of the landing page answers,
// in both states of `--feedback-dir` and of the tutorial. 004 prd
// section 9.4 is the rule it enforces, and 007 prd section 3 extends
// it: the card loses its link, or goes, rather than keeping a dead one.
//
// Every link is this registry's own, so every one is fetched.
func TestLandingHoldsNoDeadLink(t *testing.T) {
	for _, c := range []struct {
		feedback   string
		noTutorial bool
	}{
		{feedback: ""},
		{feedback: t.TempDir()},
		{feedback: "", noTutorial: true},
		{feedback: t.TempDir(), noTutorial: true},
	} {
		t.Run(fmt.Sprintf("--feedback-dir %q, NoTutorial %v", c.feedback, c.noTutorial), func(t *testing.T) {
			var (
				h, _, _ = newServer(t, Config{
					Pages:       true,
					FeedbackDir: c.feedback,
					NoTutorial:  c.noTutorial,
				})
				w = httptest.NewRecorder()
				r = httptest.NewRequest(http.MethodGet, "/", nil)
			)
			h.ServeHTTP(w, r)
			for _, href := range hrefsOf(w.Body.String()) {
				if !strings.HasPrefix(href, "/") {
					t.Errorf("the landing page links %q, which is not a route of this registry", href)
					continue
				}
				w = httptest.NewRecorder()
				r = httptest.NewRequest(http.MethodGet, href, nil)
				h.ServeHTTP(w, r)
				// A part of the site that was not built answers 503,
				// which is the placeholder and not a dead link: the
				// route is there. Every other status at or over 400 is
				// a link this page must not hold.
				if w.Code >= http.StatusBadRequest &&
					w.Code != http.StatusServiceUnavailable {
					t.Errorf("the landing page links %s, which answers %d", href, w.Code)
				}
			}
		})
	}
}

// hrefsOf is every href of one page, in the order they are written.
func hrefsOf(page string) []string {
	var out = []string{}
	for _, m := range hrefPattern.FindAllStringSubmatch(page, -1) {
		out = append(out, m[1])
	}
	return out
}

// hrefPattern reads one href. The page is the binary's own and every
// href in it is written with double quotes, so a reader of this one
// shape sees them all.
var hrefPattern = regexp.MustCompile(`href="([^"]+)"`)

// TestSiteNotBuilt: with no part built, each page route answers 503 and
// the placeholder, prd section 25.1. A 200 would say the service is
// well and the page is empty, and it is the other way round.
//
// It runs over a file system of its own, so the case holds whether or
// not `task uireg:site` has run in this tree.
func TestSiteNotBuilt(t *testing.T) {
	var (
		s = &server{
			site: siteOver(fstest.MapFS{
				placeholderMember: {Data: []byte("<p>Run: task uireg:site</p>")},
			}),
		}
		mux = http.NewServeMux()
	)
	for _, part := range siteParts {
		mux.Handle("GET /"+part+"/", s.sitePart(part))
	}
	for _, p := range []string{"/tutorial/", "/tutorial/assets/x.js"} {
		t.Run(p, func(t *testing.T) {
			var (
				w = httptest.NewRecorder()
				r = httptest.NewRequest(http.MethodGet, p, nil)
			)
			mux.ServeHTTP(w, r)
			if w.Code != http.StatusServiceUnavailable {
				t.Fatalf("GET %s: %d, want 503", p, w.Code)
			}
			if !strings.Contains(w.Body.String(), "task uireg:site") {
				t.Errorf("GET %s: the placeholder does not name the task to run", p)
			}
		})
	}
}

// TestPlaceholderIsCommitted: the one committed file of site/ is there,
// and it names the task to run. It is what makes `//go:embed site`
// compile on a fresh checkout, so a build that loses it fails with a
// message about a pattern and not about this.
func TestPlaceholderIsCommitted(t *testing.T) {
	var (
		data []byte
		err  error
	)
	if data, err = siteFS.ReadFile(siteRoot + "/" + placeholderMember); err != nil {
		t.Fatalf("reading %s: %v", placeholderMember, err)
	}
	if !strings.Contains(string(data), "task uireg:site") {
		t.Errorf("%s does not name the task that builds the site", placeholderMember)
	}
}

// TestSiteRedirectsToItsSlash: /tutorial answers a redirect to
// /tutorial/.
//
// The pattern is a subtree, so net/http writes the redirect itself, and
// it writes a **307** and not a 301: the new mux keeps the method, so a
// person typing the short form and a program posting to it both land
// the same way. /registry/ is an exact pattern and gets no such
// redirect, which is why admin.go writes one by hand.
func TestSiteRedirectsToItsSlash(t *testing.T) {
	var (
		h, _, _ = newServer(t, Config{
			Pages: true,
		})
		w = httptest.NewRecorder()
		r = httptest.NewRequest(http.MethodGet, "/tutorial", nil)
	)
	h.ServeHTTP(w, r)
	if w.Code != http.StatusTemporaryRedirect && w.Code != http.StatusMovedPermanently {
		t.Fatalf("GET /tutorial: %d, want a redirect", w.Code)
	}
	if got := w.Header().Get("Location"); !strings.HasSuffix(got, "/tutorial/") {
		t.Errorf("GET /tutorial: Location %q, want /tutorial/", got)
	}
}

// TestSiteServesItsIndex drives the site handler over a file system
// built here, so the case runs whether or not `task uireg:site` has
// been. A directory answers its own index.html, a member answers its
// own bytes with an ETag, and a second request with If-None-Match
// answers 304 — which is what keeps the 19 MB adlc.wasm off the wire.
func TestSiteServesItsIndex(t *testing.T) {
	var (
		s = &server{
			cfg: Config{
				Pages: true,
			},
			site: &site{},
		}
		mux  = http.NewServeMux()
		w    *httptest.ResponseRecorder
		r    *http.Request
		etag string
	)
	s.site = siteOver(fstest.MapFS{
		"placeholder.html":       {Data: []byte("not built: task uireg:site")},
		"tutorial/index.html":    {Data: []byte("<title>the tutorial</title>")},
		"tutorial/tutorial.html": {Data: []byte("<h1>Custom UI components</h1>")},
		"tutorial/assets/app.js": {Data: []byte("export const a = 1;")},
	})
	mux.Handle("GET /tutorial/", s.sitePart("tutorial"))

	for _, c := range []struct{ path, want string }{
		{"/tutorial/", "the tutorial"},
		{"/tutorial/tutorial.html", "Custom UI components"},
		{"/tutorial/assets/app.js", "export const a = 1;"},
	} {
		w = httptest.NewRecorder()
		r = httptest.NewRequest(http.MethodGet, c.path, nil)
		mux.ServeHTTP(w, r)
		if w.Code != http.StatusOK {
			t.Fatalf("GET %s: %d, want 200: %s", c.path, w.Code, w.Body.String())
		}
		if !strings.Contains(w.Body.String(), c.want) {
			t.Errorf("GET %s: the body does not hold %q", c.path, c.want)
		}
		if w.Header().Get("ETag") == "" {
			t.Errorf("GET %s: no ETag", c.path)
		}
	}

	// The second request, with the ETag the first answered.
	w = httptest.NewRecorder()
	r = httptest.NewRequest(http.MethodGet, "/tutorial/assets/app.js", nil)
	mux.ServeHTTP(w, r)
	etag = w.Header().Get("ETag")
	w = httptest.NewRecorder()
	r = httptest.NewRequest(http.MethodGet, "/tutorial/assets/app.js", nil)
	r.Header.Set("If-None-Match", etag)
	mux.ServeHTTP(w, r)
	if w.Code != http.StatusNotModified {
		t.Fatalf("a second GET with If-None-Match: %d, want 304", w.Code)
	}

	// A member that is not there is a 404, not the placeholder: the
	// part is built, so this is a wrong path and not a missing build.
	w = httptest.NewRecorder()
	r = httptest.NewRequest(http.MethodGet, "/tutorial/assets/nope.js", nil)
	mux.ServeHTTP(w, r)
	if w.Code != http.StatusNotFound {
		t.Fatalf("GET a member that is not there: %d, want 404", w.Code)
	}
}

// TestSitePartsAreTheRoutes: the one list that names a part names its
// directory and its route, so the two cannot disagree.
//
// The tutorial is the one part. The testing ground retired with 072
// phase 2: the playground that takes its place is uireg's own feature
// 008, and it is not a part of this binary.
func TestSitePartsAreTheRoutes(t *testing.T) {
	var want = map[string]bool{
		"tutorial": true,
	}
	if len(siteParts) != len(want) {
		t.Fatalf("siteParts is %v, want the one part of prd section 24", siteParts)
	}
	for _, part := range siteParts {
		if !want[part] {
			t.Errorf("siteParts names %q, which prd section 24 does not", part)
		}
	}
}
