package server

import (
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"
)

// TestFeedbackReaderPage: GET /feedback/ answers the reader page where
// `--feedback-dir` was given, 004 prd section 9.4. It is the page a
// person opens to read what another person did.
func TestFeedbackReaderPage(t *testing.T) {
	var (
		h, _, _ = newServer(t, Config{
			Pages:       true,
			FeedbackDir: t.TempDir(),
		})
		w    = httptest.NewRecorder()
		r    = httptest.NewRequest(http.MethodGet, feedbackPath, nil)
		body string
	)
	h.ServeHTTP(w, r)
	if w.Code != http.StatusOK {
		t.Fatalf("GET %s: %d, want 200: %s", feedbackPath, w.Code, w.Body.String())
	}
	if got := w.Header().Get("Content-Type"); !strings.HasPrefix(got, "text/html") {
		t.Errorf("GET %s: Content-Type %q, want text/html", feedbackPath, got)
	}
	body = w.Body.String()
	// The two files it loads, the three panes it draws, and the one
	// line that says what this page is not.
	for _, want := range []string{
		`href="/feedback/feedback.css"`,
		`src="/feedback/feedback.js"`,
		`id="reports"`,
		`id="steps"`,
		`id="value"`,
		`id="report-md"`,
		"This is not a replay",
	} {
		if !strings.Contains(body, want) {
			t.Errorf("the reader page does not hold %q", want)
		}
	}
}

// TestFeedbackReaderShortForm: a person types /feedback, and the page
// is at /feedback/. The redirect is written by hand, as the admin
// page's is: net/http writes one only for a subtree pattern.
func TestFeedbackReaderShortForm(t *testing.T) {
	var (
		h, _, _ = newServer(t, Config{
			Pages:       true,
			FeedbackDir: t.TempDir(),
		})
		w = httptest.NewRecorder()
	)
	h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/feedback", nil))
	if w.Code != http.StatusMovedPermanently {
		t.Fatalf("GET /feedback: %d, want 301", w.Code)
	}
	if got := w.Header().Get("Location"); got != feedbackPath {
		t.Errorf("GET /feedback: Location %q, want %q", got, feedbackPath)
	}
}

// TestFeedbackReaderWithoutFlag: with no `--feedback-dir` there is no
// reader page, 004 prd sections 8.2 and 9.4. The page reads the two
// report routes and nothing else, and those two do not exist either,
// so a route here would answer a page that can list nothing.
//
// **A route that answers nothing is a page that is broken**, so the
// path is a 404 from the mux itself.
func TestFeedbackReaderWithoutFlag(t *testing.T) {
	var (
		h, _, _ = newServer(t, Config{
			Pages: true,
		})
		w *httptest.ResponseRecorder
	)
	for _, path := range []string{feedbackPath, "/feedback"} {
		w = httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, path, nil))
		if w.Code != http.StatusNotFound {
			t.Errorf("GET %s with no --feedback-dir: %d, want 404: %s",
				path, w.Code, w.Body.String())
		}
	}
}

// TestFeedbackPageAssets: the page's three files are served, each as
// its own type, 004 prd section 8.2. They ride on the asset route the
// recorder uses, which `--feedback-dir` does not gate.
func TestFeedbackPageAssets(t *testing.T) {
	for _, c := range []struct {
		file string
		want string
	}{
		{file: "index.html", want: "text/html"},
		{file: "feedback.css", want: "text/css"},
		{file: "feedback.js", want: "text/javascript"},
	} {
		t.Run(c.file, func(t *testing.T) {
			var (
				h, _, _ = newServer(t, Config{
					Pages:       true,
					FeedbackDir: t.TempDir(),
				})
				w = httptest.NewRecorder()
			)
			h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/feedback/"+c.file, nil))
			if w.Code != http.StatusOK {
				t.Fatalf("GET /feedback/%s: %d, want 200: %s", c.file, w.Code, w.Body.String())
			}
			if got := w.Header().Get("Content-Type"); !strings.HasPrefix(got, c.want) {
				t.Errorf("GET /feedback/%s: Content-Type %q, want %s", c.file, got, c.want)
			}
			if w.Body.Len() == 0 {
				t.Errorf("GET /feedback/%s: no bytes", c.file)
			}
		})
	}
}

// v1Route finds every route under /v1/ that a file names.
var v1Route = regexp.MustCompile(`/v1/[A-Za-z0-9{}._/-]*`)

// TestFeedbackPageAddsNoRoute: the reader page names the two report
// routes of 004 prd section 8.2 and no other. It is the cheap guard
// that the page adds no capability, which is the rule every page here
// follows.
func TestFeedbackPageAddsNoRoute(t *testing.T) {
	var (
		h, _, _ = newServer(t, Config{
			Pages:       true,
			FeedbackDir: t.TempDir(),
		})
		w    = httptest.NewRecorder()
		body string
	)
	h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/feedback/feedback.js", nil))
	if w.Code != http.StatusOK {
		t.Fatalf("GET /feedback/feedback.js: %d, want 200", w.Code)
	}
	body = w.Body.String()
	for _, route := range v1Route.FindAllString(body, -1) {
		if !strings.HasPrefix(route, "/v1/feedback") {
			t.Errorf("the reader page names %s, which is not a report route", route)
		}
	}
	// It names both of them: the listing, and the member route it
	// writes the two file names onto.
	for _, want := range []string{
		"const theList = '/v1/feedback'",
		"${theList}/${encodeURIComponent(name)}/${file}",
		"'report.md'",
		"'feedback.json'",
	} {
		if !strings.Contains(body, want) {
			t.Errorf("the reader page does not hold %q", want)
		}
	}
}

// TestLandingFeedbackCardTakesTheFlag is 004 prd section 9.4 on the
// landing page, both ways. With `--feedback-dir` the fourth card is a
// link to the reader; without it the card stays, is not a link, and
// names the flag.
//
// **A card that vanishes teaches nothing, and a dead link teaches the
// wrong thing.** Both halves are checked here, so neither can be lost.
func TestLandingFeedbackCardTakesTheFlag(t *testing.T) {
	for _, c := range []struct {
		name   string
		dir    string
		want   []string
		absent []string
	}{
		{
			name: "the flag is set",
			dir:  t.TempDir(),
			want: []string{
				`href="` + feedbackPath + `"`,
				"Open the feedback",
			},
			absent: []string{`id="feedback-note"`},
		},
		{
			name: "the flag is not set",
			dir:  "",
			want: []string{
				"The feedback",
				`id="feedback-note"`,
				"--feedback-dir",
			},
			absent: []string{
				"Open the feedback",
				`href="` + feedbackPath + `"`,
			},
		},
	} {
		t.Run(c.name, func(t *testing.T) {
			var (
				h, _, _ = newServer(t, Config{
					Pages:       true,
					FeedbackDir: c.dir,
				})
				w    = httptest.NewRecorder()
				body string
			)
			h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/", nil))
			body = w.Body.String()
			for _, want := range c.want {
				if !strings.Contains(body, want) {
					t.Errorf("the landing page does not hold %q", want)
				}
			}
			for _, no := range c.absent {
				if strings.Contains(body, no) {
					t.Errorf("the landing page holds %q, which it must not", no)
				}
			}
		})
	}
}
