package server

import (
	"embed"
	"fmt"
	"net/http"
	"path"
	"strings"
)

// adminFS holds the admin page: one HTML file, one stylesheet and one
// module, with no build step, as uireg/proof/ has none.
//
//go:embed admin
var adminFS embed.FS

// adminRoot is the directory inside adminFS.
const adminRoot = "admin"

// adminPage is the file GET / answers.
const adminPage = "index.html"

// admin registers the page's three routes, which [pages] adds when
// Config.Pages is true:
//
//	GET /registry/{$}       the page
//	GET /registry/{file}    its stylesheet and its module
//	GET /registry           a 301 to /registry/
//
// **The page moved off `/` in phase 15**, prd section 24.2. The landing
// page is the front door now, and the administrator's screen is one of
// the three things it links. The page and the two files it loads share
// one prefix, so there is one path to reason about.
//
// **The page adds no route of its own.** It reads the index, the
// bindings, a manifest and a resolve, and it writes through publish and
// bind, so everything it can do a curl can do, and turning it off takes
// nothing away from the service.
//
// It is served from the registry's own origin, which is why `publish`
// and `bind` answer it: those two answer no CORS header at all (prd
// section 13.4), and a same-origin request needs none. So the page can
// publish and bind, and a page on another origin still cannot. The
// defence that is left is the listen address, prd section 13.1.
//
// These routes answer no CORS header either: the page is the registry's
// own, and another origin has no business reading it.
func (s *server) admin(mux *http.ServeMux) {
	// {$} and not a subtree pattern: "GET /registry/" would take every
	// path under it, and answer the page for a mistyped asset instead
	// of a 404.
	mux.HandleFunc("GET /registry/{$}", s.adminIndex)
	mux.HandleFunc("GET /registry/{file}", s.adminAsset)
	// A person types the short form. The subtree redirect net/http
	// writes for a pattern that ends in a slash is not written for
	// these two, so this is it.
	mux.HandleFunc("GET /registry", func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, "/registry/", http.StatusMovedPermanently)
	})
}

// adminIndex answers the page itself. It is no-store: the page reads
// the registry at load, and a cached copy of an older build would read
// it with an older module.
func (s *server) adminIndex(w http.ResponseWriter, r *http.Request) {
	s.adminFile(w, r, adminPage, "no-store")
}

// adminAsset answers the stylesheet and the module. The name is one
// path element, from the pattern, and it is read from the embedded
// file system, so no path from a request reaches a directory.
func (s *server) adminAsset(w http.ResponseWriter, r *http.Request) {
	s.adminFile(w, r, r.PathValue("file"), "no-store")
}

// adminFile answers one file of the embedded page.
func (s *server) adminFile(w http.ResponseWriter, r *http.Request, name string, cache string) {
	var (
		data []byte
		err  error
	)
	// The pattern gives one element, so this holds already; the check is
	// here because the cost of being wrong is reading another file.
	if name == "" || strings.ContainsAny(name, "/\\") {
		s.fail(w, r, http.StatusNotFound, fmt.Errorf("the page holds no %q", name))
		return
	}
	if data, err = adminFS.ReadFile(path.Join(adminRoot, name)); err != nil {
		s.fail(w, r, http.StatusNotFound, fmt.Errorf("the page holds no %q", name))
		return
	}
	w.Header().Set("Cache-Control", cache)
	s.write(w, http.StatusOK, adminType(name), data)
}

// adminType is the type one file of the page is served as. It is a
// short list on purpose: the page is three files.
func adminType(name string) string {
	switch strings.ToLower(path.Ext(name)) {
	case ".html":
		return "text/html; charset=utf-8"
	case ".css":
		return "text/css; charset=utf-8"
	case ".js":
		return "text/javascript; charset=utf-8"
	}
	return "application/octet-stream"
}
