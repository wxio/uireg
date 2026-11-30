// Package idecmd is `uireg-ide`: the IDE service's skeleton — the
// page shell, served from the binary, and the registry client behind
// it. docs/features/010-ide-mcp/prd.md section 1 is the argument.
//
// The page is `web/ide`'s build, embedded as the playground's page is
// (go/playgroundcmd): the built sub-directory is gitignored, and the
// committed placeholder.html answers 503 where the binary was built
// without it.
//
// The page learns its registry from GET /config.json, which carries
// `--registry`. The page does not ask the registry itself: the
// service holds the one registry client, and the page asks the
// service. GET /v1/bindings.json here answers the registry's binding
// table, read through that client, so the type picker knows what a
// component could answer. PRD section 4 is why the client sits
// server-side: release and registry traffic cross through the
// service's client, not through the page.
//
// **The loopback refusal applies**, PRD section 1: the service will
// build and run what a caller sends, and it holds a client that can
// publish, so a non-loopback listen needs
// `--insecure-anyone-may-publish` — same name, same warning as
// `uireg serve`.
package idecmd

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
	"syscall"
	"time"

	"github.com/adl-lang/adl-go/adl/gojson"

	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/client"
	"github.com/wxio/uireg/registry/scaffold"
)

// shutdownGrace is how long an in-flight request has after the signal.
// A request here is one static file or one proxied read, so the grace
// is short.
const shutdownGrace = 5 * time.Second

// siteFS is the embedded page: `web/ide`'s build, copied in by
// `task ide:site`.
//
// The directory holds one committed file, placeholder.html, and the
// built sub-directory, which .gitignore keeps out of the tree. The
// committed file is what makes this embed compile on a fresh checkout:
// a pattern that matches nothing is a build error. go/playgroundcmd is
// the same pattern, for the playground.
//
//go:embed site
var siteFS embed.FS

// siteRoot is the directory inside siteFS.
const siteRoot = "site"

// pageDir is the built page's sub-directory inside the site, which
// `task ide:site` writes.
const pageDir = "page"

// placeholderMember is the page every route answers with when the page
// was not built. The answer is 503 and not 200: the route is there,
// and the content it needs is not, which is a thing to fix and not a
// thing to read.
const placeholderMember = "placeholder.html"

// configPath is the route beside the page that names the registry: the
// base the binary was started with, as JSON, so the page can say which
// registry the service speaks to.
const configPath = "/config.json"

// bindingsPath is the one registry read of phase 1: the binding table,
// read through the service's client and answered as the registry
// answers it. The page asks this route, not the registry; the client
// is the service's, PRD section 4.
const bindingsPath = "/v1/bindings.json"

// pageCacheControl is what every page member is served with. `no-cache`
// is revalidate, not "do not store": a member with an ETag answers 304
// to If-None-Match, and the bytes stay where they are.
const pageCacheControl = "no-cache"

// Cmd is `uireg-ide`: the flags of 010 prd section 1.
type Cmd struct {
	Addr                     string `opts:"short=a,env=UIREG_IDE_ADDR" help:"Host:port to listen on. It must be loopback — 127.0.0.1, ::1 or localhost — unless --insecure-anyone-may-publish is given: the service will build and run what a caller sends, and it holds a client that can publish to its registry."`
	Registry                 string `opts:"short=r,env=UIREG_URL" help:"The /v1/ base the service's client speaks to. The page reads it at /config.json, and the service answers the registry's binding table at /v1/bindings.json through its own client."`
	Root                     string `opts:"short=-,env=UIREG_IDE_ROOT" help:"The drafts directory: one sub-directory per draft, the file set plus the last build (010 prd section 2). It is made by the first write. Each draft is inspectable, plain files in uireg pack's own layout."`
	HostPackage              string `opts:"name=host-package,short=-,env=UIREG_HOST_PACKAGE" help:"The host page's import map key a scaffolded component imports its types from, as @acme/adl-ui. The blank door's GET /v1/scaffold.json renders the scaffold's sample against it. The default is the placeholder @host/adl-ui, because the name belongs to the host page and not to this repository."`
	InsecureAnyoneMayPublish bool   `opts:"name=insecure-anyone-may-publish,short=-" help:"Listen on an address that is not loopback. There is no auth: every person and every program that reaches the port may edit, build and run code here, and the service's client can publish to its registry. Do not give it on a shared network."`
	AllowRelease             bool   `opts:"name=allow-release,short=-" help:"Open the agent surface's release door: POST /v1/drafts/{id}/release may then publish and bind through the service's client. Without the flag the route answers 403 — release is a right the agent's edit loop does not hold (003's publish-rights decision). The page's own publish door does not read this flag."`
}

// New carries the defaults. 8101 is the first free port above the
// playground's 8100, as 8100 is above the registry's 8099. ./drafts
// is the drafts root, as ./registry is `uireg serve`'s.
func New() *Cmd {
	return &Cmd{
		Addr:        "127.0.0.1:8101",
		Registry:    client.DefaultURL,
		Root:        "./drafts",
		HostPackage: scaffold.DefaultHostPackage,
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
		cl         *client.Client
		s          *site
		ln         net.Listener
		hs         *http.Server
		serveErr   = make(chan error, 1)
		shutCtx    context.Context
		shutCancel context.CancelFunc
		err        error
	)
	defer stop()
	if err = checkAddr("uireg-ide", c.Addr, c.InsecureAnyoneMayPublish); err != nil {
		return err
	}
	if cl, err = client.New(c.Registry, ""); err != nil {
		return err
	}
	s = openSite(cl, c.HostPackage, c.Root, logger)
	s.allowRelease = c.AllowRelease
	if ln, err = net.Listen("tcp", c.Addr); err != nil {
		return fmt.Errorf("listening on %s: %w", c.Addr, err)
	}
	hs = &http.Server{
		Handler:           s.mux(),
		ReadHeaderTimeout: 10 * time.Second,
	}
	logger.Printf("uireg-ide serving the page on http://%s/", ln.Addr())
	logger.Printf("the registry it speaks to: %s (through the service's client; the page asks this service)", cl.URL())
	logger.Printf("the host package: %s (the blank door scaffolds against it; uireg new reads %s)", c.HostPackage, scaffold.EnvHostPackage)
	logger.Printf("the service builds and runs what a caller sends, with the page's full authority (README.md: this is not a sandbox)")
	if c.Root != "" {
		logger.Printf("the drafts root: %s (one directory per draft, plain files; made by the first write)", c.Root)
	} else {
		logger.Printf("no --root given; the draft routes answer 503 until one is")
	}
	if c.AllowRelease {
		logger.Printf("release is open: POST /v1/drafts/{id}/release may publish (--allow-release)")
	} else {
		logger.Printf("release is denied: POST /v1/drafts/{id}/release answers 403 without --allow-release; the page's publish door is apart")
	}
	if !s.built {
		logger.Printf("the page was not built; every page route answers the placeholder. Run: task ide:site, then task build")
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

// checkAddr refuses a listen address that is not loopback, unless the
// flag says to listen there anyway — `uireg serve`'s refusal, restated
// for this service (010 prd section 1). name is the command the
// refusal names.
//
// A name that is not `localhost` is refused, even where it resolves to
// loopback: the check reads the flag's text and asks no resolver, so
// its answer does not change with the network.
func checkAddr(name, addr string, insecure bool) error {
	var (
		host string
		ip   net.IP
		err  error
	)
	if insecure {
		return nil
	}
	if host, _, err = net.SplitHostPort(addr); err != nil {
		return fmt.Errorf("the address %q is not host:port: %w", addr, err)
	}
	if host == "localhost" {
		return nil
	}
	if ip = net.ParseIP(host); ip != nil && ip.IsLoopback() {
		return nil
	}
	return fmt.Errorf(
		"%s would listen on %q, which is not loopback, and the service has no auth: "+
			"anyone who reaches the port may edit, build and run code here, and the service's "+
			"client can publish to its registry (010 prd section 1). Listen on 127.0.0.1, ::1 "+
			"or localhost, or give --insecure-anyone-may-publish to listen there anyway",
		name, addr,
	)
}

// site is the embedded page, with an ETag per member, the config the
// page reads, and the registry client the bindings route asks.
type site struct {
	// fsys is siteFS rooted at siteRoot, so pageDir is a top-level
	// directory in it.
	fsys fs.FS
	// built says the page's sub-directory is there.
	built bool
	// placeholder is the committed page every page route answers when
	// the page was not built.
	placeholder []byte
	// etag is the quoted SHA-256 of each member, by name, computed
	// once. The site is small, so the walk costs nothing at start-up
	// and saves the bundle on every later load.
	etag map[string]string
	// config is /config.json's body: the registry base, as JSON.
	config []byte
	// client speaks to the registry. The bindings route goes through
	// it, and later phases publish through it.
	client *client.Client
	// hostPackage is the import map key the blank door's scaffold
	// imports its types from — `--host-package`, as `uireg new` takes
	// it.
	hostPackage string
	// drafts is the draft store under `--root`, or nil where the flag
	// was emptied; the draft routes then answer 503 and name it.
	drafts *draftStore
	// allowRelease opens the agent surface's release door. It is false
	// unless `--allow-release` was given: release is denied by default,
	// 003's publish-rights decision.
	allowRelease bool
	// logger takes one line per refusal and per placeholder answer.
	// nil logs nothing.
	logger *log.Logger
}

// openSite reads the embedded site. A broken embed is not a reason to
// refuse to serve: the routes then answer the placeholder or a 404,
// which the first request names.
func openSite(cl *client.Client, hostPackage, root string, logger *log.Logger) *site {
	var (
		fsys fs.FS
		err  error
	)
	if fsys, err = fs.Sub(siteFS, siteRoot); err != nil {
		return siteOver(nil, cl, hostPackage, root, logger)
	}
	return siteOver(fsys, cl, hostPackage, root, logger)
}

// siteOver reads one file system as the site. A test drives this one
// over a file system of its own, so the handler's cases do not depend
// on whether `task ide:site` has run in this tree.
func siteOver(fsys fs.FS, cl *client.Client, hostPackage, root string, logger *log.Logger) *site {
	var (
		s = &site{
			fsys:        fsys,
			etag:        map[string]string{},
			client:      cl,
			hostPackage: hostPackage,
			drafts:      openDrafts(root),
			logger:      logger,
		}
		err error
	)
	if s.config, err = json.Marshal(struct {
		Registry string `json:"registry"`
	}{
		Registry: cl.URL(),
	}); err != nil {
		// The input is one flag string, so this does not happen; an
		// empty body is the page's fallback either way.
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

// mux is the whole service today: the config route, the bindings read,
// the build route, the blank door's scaffold, the draft store and its
// publish door, the agent surface of 003, and the page under
// everything else.
func (s *site) mux() *http.ServeMux {
	var mux = http.NewServeMux()
	mux.HandleFunc("GET "+configPath, s.serveConfig)
	mux.HandleFunc("GET "+bindingsPath, s.serveBindings)
	mux.HandleFunc("POST "+buildPath, s.serveBuild)
	mux.HandleFunc("GET "+scaffoldPath, s.serveScaffold)
	// The draft store, 010 prd section 2; drafts.go holds the
	// handlers, and publish.go the one door to the immutable store.
	mux.HandleFunc("GET "+draftsPath, s.withDrafts(s.serveDraftList))
	mux.HandleFunc("POST "+draftsPath, s.withDrafts(s.serveDraftCreate))
	mux.HandleFunc("GET /v1/drafts/{id}/files.json", s.withDrafts(s.serveDraftFiles))
	mux.HandleFunc("PUT /v1/drafts/{id}/files", s.withDrafts(s.serveDraftWrite))
	mux.HandleFunc("DELETE /v1/drafts/{id}", s.withDrafts(s.serveDraftDelete))
	mux.HandleFunc("POST /v1/drafts/{id}/build", s.withDrafts(s.serveDraftBuild))
	mux.HandleFunc("GET /v1/drafts/{id}/build.json", s.withDrafts(s.serveDraftBuildRecord))
	mux.HandleFunc("GET /v1/drafts/{id}/build/{member}", s.withDrafts(s.serveDraftArtifact))
	mux.HandleFunc("POST /v1/drafts/{id}/publish", s.withDrafts(s.serveDraftPublish))
	// The agent surface, 003 section 2; agent.go holds the handlers,
	// and the release door is denied without `--allow-release`.
	mux.HandleFunc("GET /v1/drafts/{id}/errors.json", s.withDrafts(s.serveDraftErrors))
	mux.HandleFunc("GET /v1/drafts/{id}/render.json", s.withDrafts(s.serveDraftRender))
	mux.HandleFunc("GET /v1/drafts/{id}/checks.json", s.withDrafts(s.serveDraftChecks))
	mux.HandleFunc("POST /v1/drafts/{id}/release", s.withDrafts(s.serveDraftRelease))
	mux.HandleFunc("GET "+contextPath, s.serveContext)
	mux.HandleFunc("GET "+rulesPath, s.serveRules)
	// The MCP endpoint, 010 prd section 3: the streamable HTTP
	// transport, every tool one route's handler in-process; mcp.go
	// holds it. The transport speaks three methods — POST carries the
	// calls, GET the server's stream, DELETE the session's end — and
	// each is named here, so the pattern does not fight "GET /".
	var mcpHandler = s.mcpHandler()
	mux.Handle("POST "+mcpPath, mcpHandler)
	mux.Handle("GET "+mcpPath, mcpHandler)
	mux.Handle("DELETE "+mcpPath, mcpHandler)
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

// serveBindings answers the registry's binding table, read through the
// service's client on each call: a binding is mutable, so nothing here
// is cached. The body is the table re-encoded by the generated codec,
// so the route answers only what decoded as a Vector<Binding>. A
// registry that cannot be reached is a 502, with the client's own
// sentence.
func (s *site) serveBindings(w http.ResponseWriter, r *http.Request) {
	var (
		bindings []uireg.Binding
		data     []byte
		err      error
	)
	if bindings, err = s.client.Bindings(); err != nil {
		s.fail(w, r, http.StatusBadGateway, err)
		return
	}
	if data, err = gojson.Marshal(&bindings, encodeBindings); err != nil {
		s.fail(w, r, http.StatusInternalServerError, err)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(data)
}

// encodeBindings is the codec of the binding table: a JSON array of
// Binding, as the registry's GET /v1/bindings.json answers it.
func encodeBindings(w *gojson.Writer, v *[]uireg.Binding) error {
	return gojson.EncodeVector(w, v, uireg.Encode_Binding)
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
			"%s %s: 503 the page was not built; build it with task ide:site",
			r.Method, r.URL.Path,
		)
	}
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(http.StatusServiceUnavailable)
	if len(s.placeholder) == 0 {
		_, _ = io.WriteString(w, "This binary was built with no page. Run: task ide:site\n")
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
