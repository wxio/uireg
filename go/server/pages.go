package server

import (
	"bytes"
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"fmt"
	"html/template"
	"io"
	"io/fs"
	"net/http"
	"path"
	"strings"
	"time"
)

// landingHTML is the landing page of prd section 24.1: one file, with
// its CSS inline, which fetches nothing. The page is three cards and a
// warning, so a stylesheet beside it would need a second route for one
// reader.
//
// It is a template with two fields, [landingData.Feedback] and
// [landingData.Tutorial]. Each names a card that is there only where
// its route is: 004 prd section 9.4 for the feedback reader, which
// `--feedback-dir` turns on, and 007 prd section 3 for the tutorial,
// which `uireg-registry` serves nowhere.
//
//go:embed landing.html
var landingHTML []byte

// landingTmpl is landingHTML, parsed once. The text is the binary's
// own, so a parse failure is a build error and not a run-time one.
var landingTmpl = template.Must(template.New("landing").Parse(string(landingHTML)))

// landingData is what the landing page's template reads.
type landingData struct {
	// Feedback is true where [Config.FeedbackDir] was given, which is
	// where the reader page and the two report routes exist. False
	// draws the card with no link, which names the flag. 004 prd
	// section 9.4.
	Feedback bool
	// Tutorial is true where /tutorial/ is served, which is `uireg
	// serve` and not `uireg-registry`. False draws no card at all: no
	// flag turns the route on there, so a card with a note would name
	// nothing a reader can do. 007 prd section 3.
	Tutorial bool
}

// renderLanding builds the landing page's bytes. [New] calls it once,
// so a request costs no template run.
//
// A failure leaves the template's own text, which still reads as a
// page. The landing page is not the service, and a broken render is no
// reason to refuse to serve, which is the rule [openSite] follows too.
func renderLanding(feedback, tutorial bool) []byte {
	var (
		buf bytes.Buffer
		err error
	)
	if err = landingTmpl.Execute(&buf, landingData{
		Feedback: feedback,
		Tutorial: tutorial,
	}); err != nil {
		return landingHTML
	}
	return buf.Bytes()
}

// siteFS is the bundled site of prd section 25: the tutorial, **built**.
//
// The directory holds one committed file, placeholder.html, and the
// built sub-directory, which .gitignore keeps out of the tree. The
// committed file is what makes this embed compile on a fresh checkout:
// a pattern that matches nothing is a build error.
//
//go:embed site
var siteFS embed.FS

// siteRoot is the directory inside siteFS.
const siteRoot = "site"

// placeholderMember is the page a part answers with when it was not
// built. prd section 25.1: the answer is 503 and not 200, because a 200
// says the service is well and the page is empty, and it is the other
// way round.
const placeholderMember = "placeholder.html"

// siteParts is one route each, under prd section 24's table. The name is
// the path element and the directory in siteFS, so there is one word to
// change.
var siteParts = []string{"tutorial"}

// feedbackPath is the route the feedback reader page answers at, 004
// prd section 9.4. The landing page's card links it, and the page is
// registered here only where `--feedback-dir` was given.
const feedbackPath = "/feedback/"

// pageCacheControl is what a page and a site member are served with.
// `no-cache` is **revalidate**, not "do not store": the browser keeps
// the bytes and asks with If-None-Match, so the 19 MB adlc.wasm crosses
// the wire once and every later load is a 304.
const pageCacheControl = "no-cache"

// site is the embedded site, with an ETag per member.
//
// The ETags are computed once, at [New], by streaming each member
// through SHA-256. The whole site is about 20 MB, so the walk costs a
// few tens of milliseconds at start-up and saves 19 MB per page load.
type site struct {
	// fsys is siteFS rooted at siteRoot, so a member's name in it is
	// the request's path with the leading slash taken off.
	fsys fs.FS
	// etag is the quoted SHA-256 of each member, by name.
	etag map[string]string
	// built names the parts of siteParts that have a directory.
	built map[string]bool
	// placeholder is the committed page a part answers when it was not
	// built.
	placeholder []byte
}

// openSite reads the embedded site and hashes every member.
//
// **A broken embed is not a reason to refuse to serve.** The registry's
// JSON routes are the service; the pages are over it. So a failure here
// leaves an empty site, and each page route then answers the placeholder
// or a 404.
func openSite() *site {
	var (
		fsys fs.FS
		err  error
	)
	if fsys, err = fs.Sub(siteFS, siteRoot); err != nil {
		return &site{
			etag:  map[string]string{},
			built: map[string]bool{},
		}
	}
	return siteOver(fsys)
}

// siteOver reads one file system as the site: which parts are there,
// the placeholder, and an ETag per member. A test drives this one over
// a file system of its own, so the handler's cases do not depend on
// whether `task uireg:site` has run in this tree.
func siteOver(fsys fs.FS) *site {
	var s = &site{
		fsys:  fsys,
		etag:  map[string]string{},
		built: map[string]bool{},
	}
	s.placeholder, _ = fs.ReadFile(fsys, placeholderMember)
	for _, part := range siteParts {
		if info, err := fs.Stat(fsys, part); err == nil && info.IsDir() {
			s.built[part] = true
		}
	}
	_ = fs.WalkDir(fsys, ".", func(name string, d fs.DirEntry, walkErr error) error {
		var (
			tag string
			ok  bool
		)
		if walkErr != nil || d.IsDir() {
			return nil
		}
		if tag, ok = hashMember(fsys, name); ok {
			s.etag[name] = tag
		}
		return nil
	})
	return s
}

// hashMember is one member's quoted SHA-256. It streams, so the biggest
// member is never held whole in memory.
func hashMember(fsys fs.FS, name string) (string, bool) {
	var (
		f   fs.File
		sum = sha256.New()
		err error
	)
	if f, err = fsys.Open(name); err != nil {
		return "", false
	}
	defer f.Close()
	if _, err = io.Copy(sum, f); err != nil {
		return "", false
	}
	return `"` + hex.EncodeToString(sum.Sum(nil)) + `"`, true
}

// pages registers the three page routes, which [New] adds when
// Config.Pages is true:
//
//	GET /{$}                   the landing page, prd section 24.1
//	GET /registry/{$}          the admin page, prd section 24.2
//	GET /registry/{file}       its stylesheet and its module
//	GET /registry              a 301 to /registry/
//	GET /feedback/{file}       the feedback recorder, 004 prd section 8.2
//	GET /feedback/{$}          the feedback reader, where a directory was given
//	GET /tutorial/             the tutorial, and every artifact with it
//
// **No page adds a route of its own.** Each reads and writes the eight
// routes of prd section 5.2, which is the rule section 19.2 set for the
// admin page and which now covers all three. So `--no-pages` takes away
// the pages and no capability.
//
// None of them answers a CORS header: the pages are the registry's own,
// and another origin has no business reading them.
func (s *server) pages(mux *http.ServeMux) {
	// {$} and not the bare pattern: "GET /" would take every path the
	// other patterns do not, and answer the landing page for a mistyped
	// route instead of a 404.
	mux.HandleFunc("GET /{$}", s.landing)
	s.admin(mux)
	// The recorder module, 004 prd section 8.2. It is here and not with
	// the three feedback routes: those need `--feedback-dir` and this
	// one does not, because a page that records and downloads the
	// recording is useful with no directory to write into.
	s.feedbackAssets(mux)
	// The reader page, 004 prd section 9.4, where a directory was
	// given. It reads the two report routes and nothing else, and
	// those two exist only with the flag, so with no flag there is no
	// page: a reader with nothing to read is a dead page.
	if s.hasFeedback() {
		s.feedbackReader(mux)
	}
	// The bundled site, which is the tutorial. Config.NoTutorial leaves
	// it off: `uireg-registry` serves a registry's pages and teaches
	// nothing, 007 prd section 3.
	if s.cfg.NoTutorial {
		return
	}
	for _, part := range siteParts {
		// A pattern that ends in a slash is a subtree, so net/http
		// redirects /tutorial to /tutorial/ with no code of ours.
		mux.Handle("GET /"+part+"/", s.sitePart(part))
	}
}

// hasFeedback says whether the feedback reader page is served: a
// directory was named, so the two report routes exist.
//
// **The directory is not read.** It is made by the first write, 004
// prd section 8.1, so a registry that has taken no feedback yet has no
// directory and still has a page: the listing answers an empty list,
// which is the page saying "no report has been written yet".
func (s *server) hasFeedback() bool {
	return s.cfg.FeedbackDir != ""
}

// landing answers the landing page. It is revalidated, as every page
// here is: the bytes are the binary's, so a new binary is a new ETag.
func (s *server) landing(w http.ResponseWriter, r *http.Request) {
	s.servePage(w, r, "landing.html", s.landingPage)
}

// servePage answers one page that is a []byte in the binary. The ETag
// is the bytes' own hash, so an upgrade of the binary invalidates every
// cached copy and nothing else does.
func (s *server) servePage(w http.ResponseWriter, r *http.Request, name string, data []byte) {
	var sum = sha256.Sum256(data)
	w.Header().Set("ETag", `"`+hex.EncodeToString(sum[:])+`"`)
	w.Header().Set("Cache-Control", pageCacheControl)
	http.ServeContent(w, r, name, time.Time{}, strings.NewReader(string(data)))
}

// sitePart answers one part of the bundled site, which is the tutorial.
//
// The name is taken from the request's path, which net/http cleaned
// before it routed, and it is opened in the embedded file system. No
// path from a request is joined onto a directory, which is the rule prd
// section 13.7 states for the member route.
func (s *server) sitePart(part string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var (
			name = strings.TrimPrefix(path.Clean(r.URL.Path), "/")
			f    fs.File
			rs   io.ReadSeeker
			tag  string
			ok   bool
			err  error
		)
		if !s.site.built[part] {
			s.notBuilt(w, r, part)
			return
		}
		// A directory is its own index.html, as a static server does.
		if strings.HasSuffix(r.URL.Path, "/") {
			name = path.Join(name, "index.html")
		}
		if f, err = s.site.fsys.Open(name); err != nil {
			s.fail(w, r, http.StatusNotFound, fmt.Errorf("the site holds no %q", name))
			return
		}
		defer f.Close()
		if rs, ok = f.(io.ReadSeeker); !ok {
			s.fail(w, r, http.StatusNotFound, fmt.Errorf("%q is not a file", name))
			return
		}
		if tag, ok = s.site.etag[name]; ok {
			w.Header().Set("ETag", tag)
		}
		w.Header().Set("Cache-Control", pageCacheControl)
		// ServeContent reads the ETag above, so a browser that asks with
		// If-None-Match gets a 304 and the bytes stay where they are.
		http.ServeContent(w, r, name, time.Time{}, rs)
	}
}

// notBuilt answers a part of the site that the binary was built without,
// prd section 25.1. The status is 503: the route is there, and the
// content it needs is not, which is a thing to fix and not a thing to
// read.
func (s *server) notBuilt(w http.ResponseWriter, r *http.Request, part string) {
	if s.cfg.Logger != nil {
		s.cfg.Logger.Printf(
			"%s %s: 503 the site holds no %s; build it with task uireg:site",
			r.Method, r.URL.Path, part,
		)
	}
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(http.StatusServiceUnavailable)
	if len(s.site.placeholder) == 0 {
		_, _ = io.WriteString(w, "This binary was built with no site. Run: task uireg:site\n")
		return
	}
	_, _ = w.Write(s.site.placeholder)
}
