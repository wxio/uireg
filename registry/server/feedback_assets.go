package server

import (
	"embed"
	"fmt"
	"net/http"
	"path"
	"strings"
)

// feedbackFS holds the feedback recorder and the reader page beside
// it: plain files, with no build step, as the admin page has none.
//
//go:embed feedback
var feedbackFS embed.FS

// feedbackRoot is the directory inside feedbackFS.
const feedbackRoot = "feedback"

// feedbackPageFile is the file GET /feedback/ answers, 004 prd section
// 9.4.
const feedbackPageFile = "index.html"

// feedbackAssets registers the one asset route of 004 prd section 8.2:
//
//	GET /feedback/{file}    the recorder module, and the reader's files
//
// **It is registered with the pages, and `--feedback-dir` does not
// gate it.** The three routes that write and read a report need the
// directory; this one does not, because a page that records and
// downloads the recording is useful with no directory to write into
// (prd sections 8.2 and 9.3). So `--no-pages` takes the module away
// and the flag does not.
//
// The module adds no capability either: it reads the routes every page
// reads, and it posts to a route that exists only with the flag. A
// build with no pages is a registry and nothing more, which is the rule
// [pages] holds.
//
// It answers no CORS header: the recorder is for a page of this origin,
// and the routes it taps answer none.
func (s *server) feedbackAssets(mux *http.ServeMux) {
	mux.HandleFunc("GET /feedback/{file}", s.feedbackAsset)
}

// feedbackReader registers the reader page itself, 004 prd section 9.4:
//
//	GET /feedback/{$}    the page that reads the reports
//
// **It is registered only where `--feedback-dir` was given**, and only
// with the pages. The page reads the two report routes and nothing
// else, and those two exist only with the flag, so with no flag the
// page could list nothing and open nothing: a route that answers
// nothing is a page that is broken (prd section 8.2). With no flag the
// path is a 404 from the mux itself.
//
// The three files it is made of are served by [server.feedbackAssets],
// which the flag does not gate. That is the recorder's route, and the
// reader's stylesheet and module ride on it. A person who asks for
// `/feedback/feedback.js` on a registry with no flag gets a module
// that no page of that registry loads, which costs nothing and keeps
// one route for one directory.
func (s *server) feedbackReader(mux *http.ServeMux) {
	// {$} and not a subtree pattern: the asset route beside it takes
	// one path element, and a mistyped name must be a 404 and not the
	// page.
	mux.HandleFunc("GET /feedback/{$}", s.feedbackPage)
	// A person types the short form. The subtree redirect net/http
	// writes for a pattern that ends in a slash is not written for
	// these two, so this is it.
	mux.HandleFunc("GET /feedback", func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, feedbackPath, http.StatusMovedPermanently)
	})
}

// feedbackPage answers the reader page itself. It is no-store, as the
// admin page is: the page reads the reports at load, and a cached copy
// of an older build would read them with an older module.
func (s *server) feedbackPage(w http.ResponseWriter, r *http.Request) {
	s.feedbackFile(w, r, feedbackPageFile)
}

// feedbackAsset answers one file of the embedded directory. The name is
// one path element, from the pattern, and it is read from the embedded
// file system, so no path from a request reaches a directory.
func (s *server) feedbackAsset(w http.ResponseWriter, r *http.Request) {
	s.feedbackFile(w, r, r.PathValue("file"))
}

// feedbackFile answers one file of the embedded directory.
func (s *server) feedbackFile(w http.ResponseWriter, r *http.Request, name string) {
	var (
		data []byte
		err  error
	)
	// The pattern gives one element, so this holds already; the check is
	// here because the cost of being wrong is reading another file.
	if name == "" || strings.ContainsAny(name, "/\\") {
		s.fail(w, r, http.StatusNotFound, fmt.Errorf("the feedback page holds no %q", name))
		return
	}
	if data, err = feedbackFS.ReadFile(path.Join(feedbackRoot, name)); err != nil {
		s.fail(w, r, http.StatusNotFound, fmt.Errorf("the feedback page holds no %q", name))
		return
	}
	// no-store, as the admin page's files are: a page that imports the
	// recorder must get the recorder this binary holds, and not the one
	// a cache kept from an older build.
	w.Header().Set("Cache-Control", "no-store")
	s.write(w, http.StatusOK, adminType(name), data)
}
