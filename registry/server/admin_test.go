package server

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// TestAdminPage: GET /registry/ answers the page, and its two assets
// answer with the type a browser needs to run them. A stylesheet served
// as plain text is ignored, and a module served as plain text is
// refused.
//
// The page moved off `/` in phase 15, prd section 24.2; the landing
// page is there now, and TestLandingPage holds it.
func TestAdminPage(t *testing.T) {
	var (
		h, _, _ = newServer(t, Config{
			Pages: true,
		})
		cases = []struct {
			path string
			mime string
			want string
		}{
			{"/registry/", "text/html; charset=utf-8", "<title>uireg"},
			{"/registry/admin.css", "text/css; charset=utf-8", "--ink"},
			{"/registry/admin.js", "text/javascript; charset=utf-8", "/v1/index.json"},
		}
	)
	for _, c := range cases {
		t.Run(c.path, func(t *testing.T) {
			var (
				w = httptest.NewRecorder()
				r = httptest.NewRequest(http.MethodGet, c.path, nil)
			)
			h.ServeHTTP(w, r)
			if w.Code != http.StatusOK {
				t.Fatalf("GET %s: %d, want 200: %s", c.path, w.Code, w.Body.String())
			}
			if got := w.Header().Get("Content-Type"); got != c.mime {
				t.Errorf("GET %s: Content-Type %q, want %q", c.path, got, c.mime)
			}
			if !strings.Contains(w.Body.String(), c.want) {
				t.Errorf("GET %s: the body does not hold %q", c.path, c.want)
			}
			// The page is the registry's own, so no other origin reads
			// it. prd section 13.4 keeps the header for the routes the
			// page of another origin does read.
			if got := w.Header().Get("Access-Control-Allow-Origin"); got != "" {
				t.Errorf("GET %s: Access-Control-Allow-Origin %q, want none", c.path, got)
			}
		})
	}
}

// TestAdminAssetsAreUnderTheirPage: the two files the page loads are
// named in it, and they are at the prefix the page is at. The move of
// prd section 24.2 cost one href, and a page that kept the old one
// would draw with no stylesheet and run no module.
func TestAdminAssetsAreUnderTheirPage(t *testing.T) {
	var (
		data []byte
		err  error
	)
	if data, err = adminFS.ReadFile("admin/index.html"); err != nil {
		t.Fatalf("reading the admin page: %v", err)
	}
	for _, want := range []string{`href="/registry/admin.css"`, `src="/registry/admin.js"`} {
		if !strings.Contains(string(data), want) {
			t.Errorf("the admin page does not hold %s", want)
		}
	}
	if strings.Contains(string(data), `"/admin/`) {
		t.Errorf("the admin page still names the old /admin/ prefix")
	}
}

// TestAdminRecordsFeedback: the page holds the control of 004 prd
// section 9.2 and the dialog of section 6.7, and its module imports the
// recorder at the path the asset route serves.
//
// It is a cheap guard that the two files stay wired together: the
// module is fetched by that URL and by no other, so a move of the route
// or a rename of the button's id breaks the page with nothing else to
// say so. There is no browser runner here (prd section 13).
func TestAdminRecordsFeedback(t *testing.T) {
	var (
		page []byte
		code []byte
		err  error
		want = []string{
			// the control, and the count after it
			`id="record"`,
			`id="record-count"`,
			// the dialog, its three fields and its three buttons
			`<dialog id="feedback-dialog"`,
			`id="feedback-title"`,
			`id="feedback-kind"`,
			`id="feedback-said"`,
			`id="feedback-send"`,
			`id="feedback-keep"`,
			`id="feedback-discard"`,
		}
	)
	if page, err = adminFS.ReadFile("admin/index.html"); err != nil {
		t.Fatalf("reading the admin page: %v", err)
	}
	for _, w := range want {
		if !strings.Contains(string(page), w) {
			t.Errorf("the admin page does not hold %s", w)
		}
	}
	if code, err = adminFS.ReadFile("admin/admin.js"); err != nil {
		t.Fatalf("reading the admin module: %v", err)
	}
	if !strings.Contains(string(code), `from '/feedback/recorder.js'`) {
		t.Errorf("the admin module does not import /feedback/recorder.js")
	}
	// The recorder is at that path, so the import resolves. The asset
	// route is [server.feedbackAssets], which the pages register.
	if _, err = feedbackFS.ReadFile("feedback/recorder.js"); err != nil {
		t.Errorf("the recorder is not at feedback/recorder.js: %v", err)
	}
	// The page sends to the route of 004 prd section 8.2, and names the
	// one command that renders a downloaded recording, section 9.3.
	for _, w := range []string{"/v1/feedback", "uireg feedback render feedback.json"} {
		if !strings.Contains(string(code), w) {
			t.Errorf("the admin module does not name %q", w)
		}
	}
}

// TestAdminStoreColumn: the components table carries the store column
// of 005 prd section 3, and the module fills it from the index's
// stores field — blank against a registry that predates the field.
func TestAdminStoreColumn(t *testing.T) {
	var (
		page []byte
		code []byte
		err  error
	)
	if page, err = adminFS.ReadFile("admin/index.html"); err != nil {
		t.Fatalf("reading the admin page: %v", err)
	}
	if !strings.Contains(string(page), "<th>store</th>") {
		t.Errorf("the components table has no store column")
	}
	if code, err = adminFS.ReadFile("admin/admin.js"); err != nil {
		t.Fatalf("reading the admin module: %v", err)
	}
	if !strings.Contains(string(code), "c.stores") {
		t.Errorf("the admin module does not read the index's stores field")
	}
}

// TestAdminShortFormRedirects: a person types /registry, so it answers a
// 301 to /registry/. net/http writes that redirect for a subtree
// pattern and these are exact ones, so the route is written by hand.
func TestAdminShortFormRedirects(t *testing.T) {
	var (
		h, _, _ = newServer(t, Config{
			Pages: true,
		})
		w = httptest.NewRecorder()
		r = httptest.NewRequest(http.MethodGet, "/registry", nil)
	)
	h.ServeHTTP(w, r)
	if w.Code != http.StatusMovedPermanently {
		t.Fatalf("GET /registry: %d, want 301", w.Code)
	}
	if got := w.Header().Get("Location"); got != "/registry/" {
		t.Errorf("GET /registry: Location %q, want /registry/", got)
	}
}

// TestPagesOff: with Pages false every page is a 404 and every route of
// prd section 5.2 still answers. The flag takes away the pages and
// nothing else, prd section 24.3.
func TestPagesOff(t *testing.T) {
	var (
		h, _, _ = newServer(t, Config{
			Pages: false,
		})
		gone = []string{"/", "/registry/", "/registry/admin.css", "/tutorial/"}
		w    *httptest.ResponseRecorder
		r    *http.Request
	)
	for _, p := range gone {
		w = httptest.NewRecorder()
		r = httptest.NewRequest(http.MethodGet, p, nil)
		h.ServeHTTP(w, r)
		if w.Code != http.StatusNotFound {
			t.Errorf("GET %s with --no-pages: %d, want 404", p, w.Code)
		}
	}
	w = httptest.NewRecorder()
	r = httptest.NewRequest(http.MethodGet, "/v1/index.json", nil)
	h.ServeHTTP(w, r)
	if w.Code != http.StatusOK {
		t.Fatalf("GET /v1/index.json with --no-pages: %d, want 200", w.Code)
	}
}

// TestAdminPathIsOneElement: the asset route takes one path element, so
// a request for a file outside the embedded directory is a 404 and not
// a read. net/http cleans the path before it routes, so `..` never
// reaches the handler; this holds the answer for the forms that do.
func TestAdminPathIsOneElement(t *testing.T) {
	var (
		h, _, _ = newServer(t, Config{
			Pages: true,
		})
		paths = []string{
			"/registry/../server.go",
			"/registry/admin/index.html",
			"/registry/%2e%2e%2fserver.go",
		}
	)
	for _, p := range paths {
		t.Run(p, func(t *testing.T) {
			var (
				w = httptest.NewRecorder()
				r = httptest.NewRequest(http.MethodGet, p, nil)
			)
			h.ServeHTTP(w, r)
			if w.Code == http.StatusOK {
				t.Fatalf("GET %s: 200, want a refusal: %s", p, w.Body.String())
			}
		})
	}
}

// TestAdminIndexIsExact: GET /registry/ answers the page and a mistyped
// route does not. The patterns are exact, so a near miss is a 404.
func TestAdminIndexIsExact(t *testing.T) {
	var (
		h, _, _ = newServer(t, Config{
			Pages: true,
		})
		w = httptest.NewRecorder()
		r = httptest.NewRequest(http.MethodGet, "/v1/indexx.json", nil)
	)
	h.ServeHTTP(w, r)
	if w.Code != http.StatusNotFound {
		t.Fatalf("GET /v1/indexx.json: %d, want 404 and not a page", w.Code)
	}
}
