// Package playgroundcmd is `uireg-playground`: the playground page,
// served from the binary, plus optional folder-per-report feedback
// routes. docs/features/008-playground/prd.md section 3 and
// docs/features/015-new-and-improved_source/prd.md section 6 are the
// arguments.
//
// The page is `web/playground`'s build, embedded as the tutorial is:
// the built sub-directory is gitignored, and the committed
// placeholder.html answers 503 where the binary was built without it.
//
// The page learns its registry and feedback availability from
// GET /config.json, which carries `--registry` and whether
// `--feedback-dir` is enabled; `?registry=<url>` in the page's own URL
// overrides the registry base.
//
// **There is no loopback refusal here.** When `--feedback-dir` is set
// on a non-loopback address, start-up logs a warning because the
// feedback routes have no auth; `--feedback-dir=""` disables them. The
// component risk still rides with whoever opens the page: a component
// the registry binds runs on this origin with the page's full
// authority — README.md, "This is not a sandbox" — and the page says
// so on its face.
package playgroundcmd

import (
	"context"
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path"
	"strings"
	"sync"
	"syscall"
	"time"
)

// shutdownGrace is how long an in-flight request has after the signal.
// A request here is one static file, so the grace is short.
const shutdownGrace = 5 * time.Second

// siteFS is the embedded page: `web/playground`'s build, copied in by
// `task playground:site`.
//
// The directory holds one committed file, placeholder.html, and the
// built sub-directory, which .gitignore keeps out of the tree. The
// committed file is what makes this embed compile on a fresh checkout:
// a pattern that matches nothing is a build error. go/server/site is
// the same pattern, for the tutorial.
//
//go:embed site
var siteFS embed.FS

// siteRoot is the directory inside siteFS.
const siteRoot = "site"

// pageDir is the built page's sub-directory inside the site, which
// `task playground:site` writes.
const pageDir = "page"

// placeholderMember is the page every route answers with when the page
// was not built. The answer is 503 and not 200: the route is there,
// and the content it needs is not, which is a thing to fix and not a
// thing to read.
const placeholderMember = "placeholder.html"

// configPath is the one route beside the page: the registry base the
// binary was started with, as JSON, so the page knows which registry
// to ask. The page fetches it relative, and `?registry=` in the
// page's URL wins over it.
const configPath = "/config.json"

// pageCacheControl is what every member is served with. `no-cache` is
// revalidate, not "do not store": a member with an ETag answers 304
// to If-None-Match, and the bytes stay where they are.
const pageCacheControl = "no-cache"

// Cmd is `uireg-playground`: the flags of 008 prd section 3 and 015 prd
// section 6.
type Cmd struct {
	Addr        string `opts:"short=a,env=UIREG_PLAYGROUND_ADDR" help:"Host:port to listen on. A non-loopback address with --feedback-dir enabled logs a warning because the feedback routes have no auth. The risk of an open page also rides with whoever opens it (README.md: this is not a sandbox)."`
	Registry    string `opts:"short=r,env=UIREG_URL" help:"The /v1/ base the page asks, served to it at /config.json. It defaults to UIREG_URL, then to uireg serve's address. The page may point elsewhere with ?registry=<url> in its own URL."`
	FeedbackDir string `opts:"name=feedback-dir,short=-,env=UIREG_PLAYGROUND_FEEDBACK_DIR" help:"Directory that feedback reports are written into. Defaults to .bugreports and is created on the first write. Empty disables all /api/feedback routes."`
}

// New carries the defaults. 8100 is the first free port above the
// registry's 8099.
func New() *Cmd {
	return &Cmd{
		Addr:        "127.0.0.1:8100",
		Registry:    "http://127.0.0.1:8099",
		FeedbackDir: ".bugreports",
	}
}

// Run serves until the process is interrupted.
func (c *Cmd) Run() error {
	return c.run(context.Background(), log.New(os.Stderr, "", log.LstdFlags), nil)
}

// run is Run with its context, its log and a channel that takes the
// address once the listener is up. A test drives this one.
func (c *Cmd) run(ctx context.Context, logger *log.Logger, ready chan<- string) error {
	var (
		ctx2, stop = signal.NotifyContext(ctx, os.Interrupt, syscall.SIGTERM)
		s          = openSite(c.Registry, c.FeedbackDir, logger)
		ln         net.Listener
		hs         *http.Server
		serveErr   = make(chan error, 1)
		shutCtx    context.Context
		shutCancel context.CancelFunc
		err        error
	)
	defer stop()
	if ln, err = net.Listen("tcp", c.Addr); err != nil {
		return fmt.Errorf("listening on %s: %w", c.Addr, err)
	}
	hs = &http.Server{
		Handler:           s.mux(),
		ReadHeaderTimeout: 10 * time.Second,
	}
	logger.Printf("uireg-playground serving the page on http://%s/", ln.Addr())
	logger.Printf("the registry it names: %s (the page may point elsewhere with ?registry=<url>)", c.Registry)
	logger.Printf("a component the registry binds runs on this origin with the page's full authority (README.md: this is not a sandbox)")
	if c.FeedbackDir != "" && !isLoopbackAddr(c.Addr) {
		logger.Printf(
			"WARNING: listening on non-loopback address %s with --feedback-dir=%q enabled; feedback routes have no auth — pass --feedback-dir=\"\" to disable them",
			c.Addr, c.FeedbackDir,
		)
	}
	if !s.built {
		logger.Printf("the page was not built; every route answers the placeholder. Run: task playground:site, then task build")
	}
	go func() {
		var err error
		if err = hs.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
			serveErr <- err
		}
	}()
	if ready != nil {
		ready <- ln.Addr().String()
	}
	select {
	case err = <-serveErr:
		err = fmt.Errorf("serving: %w", err)
	case <-ctx2.Done():
	}
	shutCtx, shutCancel = context.WithTimeout(context.Background(), shutdownGrace)
	defer shutCancel()
	if shutErr := hs.Shutdown(shutCtx); shutErr != nil && err == nil {
		err = shutErr
	}
	return err
}

// site is the embedded page, with an ETag per member, the config body
// /config.json answers, and optional feedback storage.
type site struct {
	// fsys is siteFS rooted at siteRoot, so pageDir is a top-level
	// directory in it.
	fsys fs.FS
	// built says the page's sub-directory is there.
	built bool
	// placeholder is the committed page every route answers when the
	// page was not built.
	placeholder []byte
	// etag is the quoted SHA-256 of each member, by name, computed
	// once. The site is small, so the walk costs nothing at start-up
	// and saves the bundle on every later load.
	etag map[string]string
	// config is /config.json's body: the registry base and feedback
	// flag, as JSON.
	config []byte
	// feedbackDir is the directory feedback reports land in. Empty
	// disables all /api/feedback routes.
	feedbackDir string
	// feedbackMu serialises folder creation and part writes inside
	// feedbackDir.
	feedbackMu sync.Mutex
	// now supplies the timestamp for feedback folder names. Tests may
	// override it to exercise same-minute collisions reliably.
	now func() time.Time
	// logger takes one line per placeholder answer or error. nil logs
	// nothing.
	logger *log.Logger
}

// openSite reads the embedded site. A broken embed is not a reason to
// refuse to serve: the routes then answer the placeholder or a 404,
// which the first request names.
func openSite(registry, feedbackDir string, logger *log.Logger) *site {
	var (
		fsys fs.FS
		err  error
	)
	if fsys, err = fs.Sub(siteFS, siteRoot); err != nil {
		return siteOver(nil, registry, feedbackDir, logger)
	}
	return siteOver(fsys, registry, feedbackDir, logger)
}

// siteOver reads one file system as the site. A test drives this one
// over a file system of its own, so the handler's cases do not depend
// on whether `task playground:site` has run in this tree.
func siteOver(fsys fs.FS, registry, feedbackDir string, logger *log.Logger) *site {
	var (
		s = &site{
			fsys:        fsys,
			etag:        map[string]string{},
			feedbackDir: feedbackDir,
			now:         time.Now,
			logger:      logger,
		}
		err error
	)
	if s.config, err = json.Marshal(struct {
		Registry string `json:"registry"`
		Feedback bool   `json:"feedback"`
	}{
		Registry: registry,
		Feedback: feedbackDir != "",
	}); err != nil {
		// The input is one flag string and a bool, so this does not
		// happen; an empty body is the page's fallback either way.
		s.config = []byte(`{}`)
	}
	if fsys == nil {
		return s
	}
	s.placeholder, _ = fs.ReadFile(fsys, placeholderMember)
	if info, statErr := fs.Stat(fsys, pageDir); statErr == nil && info.IsDir() {
		s.built = true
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

// hashMember is one member's quoted SHA-256. It streams, so the
// biggest member is never held whole in memory.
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

// mux is the whole service: the config route, optional feedback routes,
// and the page under everything else.
func (s *site) mux() *http.ServeMux {
	var mux = http.NewServeMux()
	mux.HandleFunc("GET "+configPath, s.serveConfig)
	if s.feedbackDir != "" {
		s.registerFeedback(mux)
	}
	mux.HandleFunc("GET /", s.page)
	return mux
}

// serveConfig answers the registry base the binary was started with.
// It answers whether or not the page was built: the body is the
// flag's, not the build's. `no-store`, because the body follows the
// flag and a cached copy would outlive a restart.
func (s *site) serveConfig(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(s.config)
}

// page answers one member of the built page. The name is taken from
// the request's path, which net/http cleaned before it routed, and it
// is opened in the embedded file system: no path from a request is
// joined onto a directory.
func (s *site) page(w http.ResponseWriter, r *http.Request) {
	var (
		name = strings.TrimPrefix(path.Clean(r.URL.Path), "/")
		f    fs.File
		rs   io.ReadSeeker
		tag  string
		ok   bool
		err  error
	)
	if !s.built {
		s.notBuilt(w, r)
		return
	}
	// A directory is its own index.html, as a static server does. The
	// root's name cleans to "", which joins to index.html the same way.
	if name == "" || strings.HasSuffix(r.URL.Path, "/") {
		name = path.Join(name, "index.html")
	}
	name = path.Join(pageDir, name)
	if f, err = s.fsys.Open(name); err != nil {
		s.fail(w, r, http.StatusNotFound, fmt.Errorf("the page holds no %q", name))
		return
	}
	defer f.Close()
	if rs, ok = f.(io.ReadSeeker); !ok {
		s.fail(w, r, http.StatusNotFound, fmt.Errorf("%q is not a file", name))
		return
	}
	if tag, ok = s.etag[name]; ok {
		w.Header().Set("ETag", tag)
	}
	w.Header().Set("Cache-Control", pageCacheControl)
	// ServeContent reads the ETag above, so a browser that asks with
	// If-None-Match gets a 304 and the bytes stay where they are.
	http.ServeContent(w, r, name, time.Time{}, rs)
}

// notBuilt answers a binary that was built without the page. The
// status is 503: the route is there, and the content it needs is not,
// which is a thing to fix and not a thing to read.
func (s *site) notBuilt(w http.ResponseWriter, r *http.Request) {
	if s.logger != nil {
		s.logger.Printf(
			"%s %s: 503 the page was not built; build it with task playground:site",
			r.Method, r.URL.Path,
		)
	}
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(http.StatusServiceUnavailable)
	if len(s.placeholder) == 0 {
		_, _ = io.WriteString(w, "This binary was built with no page. Run: task playground:site\n")
		return
	}
	_, _ = w.Write(s.placeholder)
}

// fail logs one line and answers the status with its reason.
func (s *site) fail(w http.ResponseWriter, r *http.Request, status int, reason error) {
	if s.logger != nil {
		s.logger.Printf("%s %s: %d %v", r.Method, r.URL.Path, status, reason)
	}
	http.Error(w, reason.Error(), status)
}
