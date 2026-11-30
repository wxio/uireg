// Package servecmd is `uireg serve`: the registry on an address, over a
// root directory. It opens the store of
// docs/features/071-spike-uireg prd section 6, builds the routes of its
// section 5.2, and listens.
//
// It also holds [RegistryCmd], the second assembly of the same flags:
// the `uireg-registry` binary of docs/features/007-registry-service prd
// section 1. The two share [Flags] and one run; [assembly] names what
// tells them apart.
//
// **It refuses a non-loopback address.** The service has no auth, so
// anyone who reaches the port may publish a component and bind a key,
// prd section 13.1, and a binding is mutable: an attacker publishes a
// 1.0.1 under an existing ^1.0.0 binding and every reader takes it at
// the next resolve. `--insecure-anyone-may-publish` is the way to
// listen anywhere else, and its name is the warning.
package servecmd

import (
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/wxio/uireg/registry/client"
	"github.com/wxio/uireg/registry"
	"github.com/wxio/uireg/registry/upstream"
	"github.com/wxio/uireg/registry/scaffold"
	"github.com/wxio/uireg/registry/seed"
	"github.com/wxio/uireg/registry/server"
	"github.com/wxio/uireg/registry/store"
)

// shutdownGrace is how long an in-flight request has after the signal.
// A request of this service is one file or one publish, so the grace is
// short.
const shutdownGrace = 5 * time.Second

// Flags is the flags `uireg serve` and `uireg-registry` share: every
// flag of the service but `--host-package`, which is [ServeCmd]'s own.
// 007 prd section 1 holds the cut.
//
// `--insecure-anyone-may-publish` has no short alias, on purpose. Its
// whole name is the warning, and `-i` is not, so `short=-` takes the
// alias opts would give it away.
type Flags struct {
	Addr                     string `opts:"short=a,env=UIREG_ADDR" help:"Host:port to listen on. It must be loopback — 127.0.0.1, ::1 or localhost — unless --insecure-anyone-may-publish is given: the registry has no auth, so anyone who reaches the port may publish a component and bind a key."`
	Root                     string `opts:"short=r,env=UIREG_ROOT" help:"The registry's directory: the blobs, one directory per version, and bindings.json. It is made when it is absent, and a fresh directory is a legal empty registry."`
	MaxUpload                int64  `opts:"name=max-upload,env=UIREG_MAX_UPLOAD" help:"The bytes POST /v1/publish reads from a body. The caps on the unpacked package follow from it: eight times for the whole package, four times for one member."`
	InsecureAnyoneMayPublish bool   `opts:"name=insecure-anyone-may-publish,short=-" help:"Listen on an address that is not loopback. There is no auth: every person and every program that reaches the port may publish a component and bind a key, and a binding is mutable, so a published 1.0.1 reaches every reader of a ^1.0.0 binding at the next resolve. Do not give it on a shared network."`
	NoPages                  bool   `opts:"name=no-pages,short=-" help:"Serve none of the pages: the landing page at GET /, the admin page at /registry/ and, under uireg serve, the tutorial at /tutorial/. Each page drives the routes under /v1/ and adds none, so this flag takes away the pages and no capability. It also takes away the one hole they open: with no page on the registry's origin, no loaded component runs there (prd section 13.9)."`
	Components               string `opts:"name=components,short=-" help:"A directory of bundled components, one unpacked package per sub-directory, which are published and bound before the listener opens. It publishes a version the registry does not hold, and binds a key that is free, so a restart changes nothing and a binding you moved stays moved. An absent directory is no error."`
	FeedbackDir              string `opts:"name=feedback-dir,short=-,env=UIREG_FEEDBACK_DIR" help:"A directory that feedback reports are written into. It turns on three routes: POST /v1/feedback writes one report as a directory of two files, and two GET routes list the reports and read them. Empty, the default, registers no route, and a page that records feedback downloads the recording instead. The route writes files and there is no auth: anyone who reaches the port may write into the directory, and with --insecure-anyone-may-publish that is anyone on the network. The directory is made by the first write."`
	PublicURL                string `opts:"name=public-url,short=-,env=UIREG_PUBLIC_URL" help:"The registry's origin as the page reaches it, as https://host:8448. It is the base of every member URL a resolve answers with. Empty, the default, reads the base off the request, which is right on loopback and behind a proxy that sends X-Forwarded-Proto. Give it where the proxy says nothing: a base of the wrong scheme is a URL the browser refuses."`
	Upstream                 string `opts:"name=upstream,short=-,env=UIREG_UPSTREAM" help:"The URL of another registry this one also reads, as http://host:8099. The database store answers first, and the upstream answers what the database does not hold; the index names the store of each version. Reads only: a publish and a bind land in the database store, and nothing crosses to the upstream. A member fetched from the upstream is checked against its manifest's digest before it is served. Empty, the default, composes no upstream."`
}

// defaultFlags carries the defaults both assemblies start from. 8099 is
// free: the host repository's own services take the ports below it, prd
// section 7.
func defaultFlags() Flags {
	return Flags{
		Addr:       "127.0.0.1:8099",
		Root:       "./.registry",
		MaxUpload:  server.DefaultMaxUpload,
		Components: "./components",
	}
}

// ServeCmd is the flags of `uireg serve`: [Flags], plus the scaffold's
// `--host-package`.
type ServeCmd struct {
	Flags       `opts:"mode=embedded"`
	HostPackage string `opts:"name=host-package,short=-,env=UIREG_HOST_PACKAGE" help:"The host page's import map key a component imports its types from, as @acme/adl-ui. It names the page this registry serves, so uireg new reads the same flag and the same variable, and a component scaffolded in this shell is written against this page. The default is the placeholder @host/adl-ui, because the name belongs to the host page and not to this repository."`
}

// NewServeCmd carries the defaults.
func NewServeCmd() *ServeCmd {
	return &ServeCmd{
		Flags:       defaultFlags(),
		HostPackage: scaffold.DefaultHostPackage,
	}
}

// Run serves until the process is interrupted.
func (c *ServeCmd) Run() error {
	return c.run(context.Background(), log.New(os.Stderr, "", log.LstdFlags), nil)
}

// run is Run with its context, its log and a channel that takes the
// address once the listener is up. A test drives this one.
func (c *ServeCmd) run(ctx context.Context, logger *log.Logger, ready chan<- string) error {
	return c.Flags.run(ctx, logger, ready, assembly{
		name:        "uireg serve",
		bin:         "uireg",
		tutorial:    true,
		hostPackage: c.HostPackage,
	})
}

// assembly is what tells the two binaries apart, 007 prd section 1:
// `uireg serve` carries the tutorial and the scaffold's host package,
// and `uireg-registry` carries neither.
type assembly struct {
	// name is the command as the person typed it, as "uireg serve".
	// The loopback refusal names it.
	name string
	// bin is the binary's name, which the serving line starts with.
	bin string
	// tutorial serves /tutorial/ and logs its line.
	tutorial bool
	// hostPackage is the scaffold's import map key. Empty logs no
	// line: a registry with no scaffold has no page to name.
	hostPackage string
	// tls answers the listener's TLS setup once the root is open, from
	// the root and the listen host. nil serves plain HTTP, which is
	// `uireg serve` always, and `uireg-registry` under --http.
	tls func(root, host string, logger *log.Logger) (*tls.Config, error)
}

// run is the one assembly both commands share: open the store, seed,
// compose the upstream, listen, and serve until the context ends.
// ready, when it is not nil, takes the address once the listener is up.
func (c *Flags) run(ctx context.Context, logger *log.Logger, ready chan<- string, asm assembly) error {
	var (
		ctx2, stop = signal.NotifyContext(ctx, os.Interrupt, syscall.SIGTERM)
		st         *store.Store
		rd         registry.Store
		up         *client.Client
		ln         net.Listener
		hs         *http.Server
		tconf      *tls.Config
		scheme     = "http"
		host       string
		serveErr   = make(chan error, 1)
		shutCtx    context.Context
		shutCancel context.CancelFunc
		err        error
	)
	defer stop()
	if err = checkAddr(asm.name, c.Addr, c.InsecureAnyoneMayPublish); err != nil {
		return err
	}
	if st, err = store.Open(c.Root); err != nil {
		return fmt.Errorf("opening the registry at %s: %w", c.Root, err)
	}
	// The bundled components, before the listener: a page that reaches
	// the registry at its first second finds them there. prd section 20.
	if err = c.seed(st, logger); err != nil {
		return err
	}
	// The read side. Alone, it is the database store. With --upstream
	// it is the first composed assembly, 005 prd section 6: a resolver
	// over the database store first and the upstream second, so a
	// local version wins and the index names each version's store. The
	// write side stays the database store: nothing crosses to an
	// upstream (prd section 5).
	rd = st
	if c.Upstream != "" {
		// The upstream client takes no --ca of its own; UIREG_CA names
		// the file where the upstream's pair is self-signed.
		if up, err = client.New(c.Upstream, ""); err != nil {
			return fmt.Errorf("the upstream registry: %w", err)
		}
		rd = registry.NewResolver(
			registry.Entry{
				Name:  "database",
				Store: st,
			},
			registry.Entry{
				Name:  "upstream",
				Store: upstream.New(up),
			},
		)
	}
	// The TLS setup, before the listener: a bad pair takes no port. The
	// host of --addr is what the generated certificate answers for.
	if asm.tls != nil {
		host, _, _ = net.SplitHostPort(c.Addr)
		if tconf, err = asm.tls(c.Root, host, logger); err != nil {
			return err
		}
		scheme = "https"
	}
	if ln, err = net.Listen("tcp", c.Addr); err != nil {
		return fmt.Errorf("listening on %s: %w", c.Addr, err)
	}
	hs = &http.Server{
		// One assembly: the database store is the write side always,
		// and the read side too unless --upstream composed one.
		Handler: server.New(server.Config{
			Store:       rd,
			Writer:      st,
			MaxUpload:   c.MaxUpload,
			Logger:      logger,
			Pages:       !c.NoPages,
			NoTutorial:  !asm.tutorial,
			PublicURL:   c.PublicURL,
			FeedbackDir: c.FeedbackDir,
		}),
		TLSConfig:         tconf,
		ReadHeaderTimeout: 10 * time.Second,
	}
	logger.Printf("%s serving %s on %s://%s/v1/index.json", asm.bin, st.Root(), scheme, ln.Addr())
	if c.Upstream != "" {
		logger.Printf("the upstream registry: %s (reads only; the database store answers first)", client.URL(c.Upstream))
	}
	if c.PublicURL != "" {
		logger.Printf("a resolve answers member URLs under %s", c.PublicURL)
	}
	if c.NoPages {
		logger.Printf("no page of any kind: --no-pages")
	} else {
		// The landing page first, because it is the way in: it links
		// the other pages. prd section 24.
		logger.Printf("the landing page:   %s://%s/", scheme, ln.Addr())
		logger.Printf("the registry:       %s://%s/registry/", scheme, ln.Addr())
		if asm.tutorial {
			logger.Printf("the tutorial:       %s://%s/tutorial/", scheme, ln.Addr())
		}
		// The reader page, 004 prd section 9.4. It is served where
		// `--feedback-dir` was given, and nowhere else, so it is named
		// only there.
		if c.FeedbackDir != "" {
			logger.Printf("the feedback:       %s://%s/feedback/", scheme, ln.Addr())
		}
	}
	// The feedback routes, and what they let anyone do. A write
	// surface is named where it is turned on (004 prd section 11).
	if c.FeedbackDir != "" {
		logger.Printf("feedback reports go in %s", c.FeedbackDir)
		logger.Printf("anyone who reaches the port may write a report into it")
	}
	// The host package, so a person who scaffolds a component in this
	// shell sees the specifier it is written against. `uireg new` reads
	// the same variable, 072 prd section 7. `uireg-registry` carries no
	// scaffold, so it has no line here.
	if asm.hostPackage != "" {
		logger.Printf("the host package:   %s (uireg new reads %s)", asm.hostPackage, scaffold.EnvHostPackage)
	}
	logger.Printf("there is no auth: anyone who reaches the port may publish and bind (prd section 13.1)")
	go func() {
		var err error
		if tconf != nil {
			// The pair is in TLSConfig already, so the two paths are
			// empty here.
			err = hs.ServeTLS(ln, "", "")
		} else {
			err = hs.Serve(ln)
		}
		if err != nil && !errors.Is(err, http.ErrServerClosed) {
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

// seed registers the bundled components of --components, prd section
// 20.2, and logs one line per thing it did.
//
// **A component it cannot read does not stop the service.** The seed
// names it and the registry serves the rest: a registry that refuses to
// start because one bundled directory is broken is worse than one that
// starts without it.
func (c *Flags) seed(st *store.Store, logger *log.Logger) error {
	var (
		got seed.Result
		err error
	)
	if got, err = seed.Run(st, c.Components); err != nil {
		return err
	}
	for _, line := range got.Published {
		logger.Printf("the bundle published %s", line)
	}
	for _, line := range got.Bound {
		logger.Printf("the bundle bound %s", line)
	}
	for _, line := range got.Held {
		logger.Printf("the bundle left %s as the registry holds it", line)
	}
	for _, line := range got.Skipped {
		logger.Printf("the bundle skipped %s", line)
	}
	if got.Empty() {
		logger.Printf("no bundled component in %s", seed.Dir(c.Components))
	}
	return nil
}

// checkAddr refuses a listen address that is not loopback, unless the
// flag says to listen there anyway, prd section 13.1. name is the
// command the refusal names, as "uireg serve".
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
		"%s would listen on %q, which is not loopback, and the registry has no auth: "+
			"anyone who reaches the port may publish a component and bind a key, and a binding "+
			"is mutable (prd section 13.1). Listen on 127.0.0.1, ::1 or localhost, or give "+
			"--insecure-anyone-may-publish to listen there anyway",
		name, addr,
	)
}
