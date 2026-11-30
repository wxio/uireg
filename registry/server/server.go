// Package server is the HTTP half of uireg: the eight routes of
// docs/features/071-spike-uireg prd section 5.2 over one
// [registry.Store] and its [registry.Writer].
//
// It is a thin adapter, and it mounts on a caller's mux: `uireg
// serve` is one assembly of it over the database store, and an
// embedding host is another (docs/features/005-embeddable-library prd
// section 1). The store holds the resolution rule, the name check and
// the member lookup; this package reads a request, calls one method,
// and writes the answer. The one thing it adds is the URL: a store
// does not know the address it is served at, so the server fills in
// `Answer.base` ([baseURL]) before it encodes an answer.
//
//	GET    /v1/index.json                  every component, and its versions
//	GET    /v1/bindings.json               every binding
//	POST   /v1/resolve                     an Ask, and an Answer back
//	GET    /v1/resolve?type=…&flag=…       the same, for a browser or a curl
//	GET    /v1/c/{name}/{version}/{file}   a member of a version, manifest.json included
//	POST   /v1/publish                     the tarball; 201, or 409
//	PUT    /v1/bind                        one Binding; 204
//	DELETE /v1/bind?key=…                  remove one binding; 204
//	GET    /                               the landing page, Config.Pages
//	GET    /registry/                      the admin page
//	GET    /registry/{file}                its stylesheet and its module
//	GET    /feedback/{file}                the feedback recorder, 004 prd section 8.2
//	GET    /tutorial/                      the tutorial, built
//
// Three more routes answer where Config.FeedbackDir is given, and
// nowhere else (004 prd section 8.1); feedback.go holds them:
//
//	POST   /v1/feedback                    one recording; the directory, two files, 201
//	GET    /v1/feedback                    the reports, newest first
//	GET    /v1/feedback/{name}/{file}      one report's report.md or feedback.json
//
// The three pages drive those routes and add none; pages.go holds the
// rule, and admin.go the reason the admin page may publish and bind.
// prd sections 24 and 25 are the design.
//
// **There is no auth.** Anyone who reaches the port may publish a
// component and bind a key, prd section 13.1. `uireg serve` refuses a
// non-loopback address without `--insecure-anyone-may-publish`, which
// keeps the default exposure to one machine and is the whole of the
// defence.
package server

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"path"
	"strings"
	"sync"

	"github.com/adl-lang/adl-go/adl/gojson"
	"github.com/adl-lang/adl-go/adl/sys/types"

	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/keys"
	"github.com/wxio/uireg/registry"
)

// DefaultMaxUpload is the bytes POST /v1/publish reads from a body, prd
// section 13.7. One ES module, a stylesheet and a few ADL files are far
// under it. The number lives in package registry, so a client-only
// command reads it without this package.
const DefaultMaxUpload = registry.DefaultMaxUpload

// askCap is the bytes a resolve or a bind reads from a body. An Ask
// names a handful of types and a Binding is one line, so the cap is
// generous and the route is not a way to spend the server's memory.
const askCap = 1 << 20

// manifestMember is the member of a package that holds the Manifest,
// prd section 3.1. It is the one member the store does not take: the
// store takes the manifest as a value and the other members as bytes.
const manifestMember = "manifest.json"

// fileCacheControl is what a member of a version is served with. A
// version never changes, so the bytes under one URL never change
// either, prd section 5.2.
const fileCacheControl = "public, max-age=31536000, immutable"

// Config is what [New] needs. Store and Writer are the fields with no
// default.
type Config struct {
	// Store is the registry the read routes ask.
	Store registry.Store
	// Writer is the write side the mutating routes call: publish,
	// bind and unbind. `uireg serve` passes the database store as
	// both fields.
	Writer registry.Writer
	// MaxUpload is the bytes POST /v1/publish reads from a body. Zero
	// is DefaultMaxUpload.
	MaxUpload int64
	// Limits caps the unpack of a package. A zero Limits is
	// registry.LimitsFor(MaxUpload).
	Limits registry.Limits
	// Logger, when it is not nil, logs every refusal: the method, the
	// path, the status and the reason. A served request logs nothing.
	Logger *log.Logger
	// Pages serves the three pages of prd section 24: the landing page,
	// the admin page and the tutorial. Each drives the routes above and
	// adds none, so turning them off takes nothing away from the
	// service; [server.pages] holds the rule, and [server.admin] the
	// reason the admin page may publish and bind.
	Pages bool
	// NoTutorial leaves the tutorial route off while the other pages
	// serve. `uireg-registry` sets it: a deployed registry teaches
	// nothing (007 prd section 3). With Pages false it changes
	// nothing, and false, the default, keeps `uireg serve` as it is.
	NoTutorial bool
	// FeedbackDir is the directory a feedback report is written into,
	// which `--feedback-dir` gives. 004 prd section 8.1: with no
	// directory there is no route, and the page downloads the recording
	// instead.
	//
	// **The routes it turns on write files, and there is no auth.**
	// Anyone who reaches the port may write into the directory, and
	// with `--insecure-anyone-may-publish` that is anyone on the
	// network (004 prd section 11). The directory is made by the first
	// write, not at start-up.
	FeedbackDir string
	// PublicURL is the registry's origin as the page reaches it, as
	// "https://host:8448". It overrides the whole of [server.baseURL],
	// for a deploy whose proxy the request cannot describe. Empty is
	// the default: the base comes from the request.
	PublicURL string
}

// server holds the configuration the handlers read.
type server struct {
	cfg Config
	// site is the bundled site of prd section 25, with an ETag per
	// member. It is read once, at [New].
	site *site
	// landingPage is the landing page's bytes, rendered once, at [New].
	landingPage []byte
	// feedbackMu guards a feedback write. The name of a report is
	// chosen from the names that are taken, so two writes in one minute
	// with one title must not choose it at the same moment;
	// [server.feedbackSave] holds the case.
	feedbackMu sync.Mutex
}

// indexBody is the shape of GET /v1/index.json, and of the database
// store's own index.json. It is an object and not a bare list, so the
// route can take a second field later without changing its readers.
type indexBody struct {
	Components []registry.Component `json:"components"`
}

// apartStore is the composed store of [registry.Resolver]: the hits
// and the errors as two lists, 005 prd section 3. The adapter logs
// the errors and answers the hits, so a down store hides nothing and
// is not hidden; the wire has no error field, and does not grow one.
type apartStore interface {
	ResolveApart(ask uireg.Ask) (uireg.Answer, []error)
	IndexApart() ([]registry.Component, []error)
	BindingsApart() ([]uireg.Binding, []error)
}

// New builds the routes over one store. Every pattern names its method,
// so a GET of a publish route is a 405 from the mux itself and no
// handler reads it.
func New(cfg Config) http.Handler {
	var (
		mux = http.NewServeMux()
		s   *server
	)
	if cfg.MaxUpload <= 0 {
		cfg.MaxUpload = DefaultMaxUpload
	}
	if cfg.Limits == (registry.Limits{}) {
		cfg.Limits = registry.LimitsFor(cfg.MaxUpload)
	}
	s = &server{
		cfg:  cfg,
		site: openSite(),
	}
	// A card is there, or is a link, where its route is: the feedback
	// card follows the directory, and the tutorial card follows the
	// route NoTutorial takes away. One answer, read once.
	s.landingPage = renderLanding(s.hasFeedback(), !cfg.NoTutorial)
	// Every GET, and POST /v1/resolve: the page reads these from
	// another origin, so each answers Access-Control-Allow-Origin.
	mux.HandleFunc("GET /v1/index.json", cors(s.index))
	mux.HandleFunc("GET /v1/bindings.json", cors(s.bindings))
	mux.HandleFunc("POST /v1/resolve", cors(s.resolvePost))
	mux.HandleFunc("GET /v1/resolve", cors(s.resolveGet))
	mux.HandleFunc("OPTIONS /v1/resolve", preflight)
	// {file...} and not {file}: the name is looked up in files.json and
	// never joined onto a directory, so a member in a sub-path is as
	// safe as one beside it. net/http cleans the request's path before
	// it routes, so the value holds no `..`.
	mux.HandleFunc("GET /v1/c/{name}/{version}/{file...}", cors(s.file))
	// The two mutating routes answer no CORS header at all, prd section
	// 13.4, so they are registered bare.
	mux.HandleFunc("POST /v1/publish", s.publish)
	mux.HandleFunc("PUT /v1/bind", s.bind)
	mux.HandleFunc("DELETE /v1/bind", s.unbind)
	// The three feedback routes, where a directory was given. They
	// answer no CORS header either, and with no directory they are not
	// registered at all, so the path is a 404 (004 prd section 8.1).
	if cfg.FeedbackDir != "" {
		s.feedback(mux)
	}
	// The three pages of prd section 24, over those same routes and no
	// other. pages.go holds the rule.
	if cfg.Pages {
		s.pages(mux)
	}
	return mux
}

// index answers every component and its versions — each tagged with
// the store that holds it, where the store is a composed one. The
// answer is no-store: a publish changes it.
func (s *server) index(w http.ResponseWriter, r *http.Request) {
	var (
		comps []registry.Component
		errs  []error
		apart apartStore
		ok    bool
		err   error
	)
	if apart, ok = s.cfg.Store.(apartStore); ok {
		comps, errs = apart.IndexApart()
		s.logApart(r, errs)
	} else if comps, err = s.cfg.Store.Index(); err != nil {
		s.fail(w, r, http.StatusInternalServerError, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	s.writeJSON(w, r, http.StatusOK, indexBody{
		Components: comps,
	})
}

// bindings answers the whole binding table, as the ADL JSON of a vector
// of Binding — the bytes bindings.json holds. prd section 13.5: this
// route names every user id and role that has a binding, and nothing
// authenticates the caller.
func (s *server) bindings(w http.ResponseWriter, r *http.Request) {
	var (
		bs    []uireg.Binding
		errs  []error
		apart apartStore
		data  []byte
		ok    bool
		err   error
	)
	if apart, ok = s.cfg.Store.(apartStore); ok {
		bs, errs = apart.BindingsApart()
		s.logApart(r, errs)
	} else if bs, err = s.cfg.Store.Bindings(); err != nil {
		s.fail(w, r, http.StatusInternalServerError, err)
		return
	}
	if data, err = gojson.Marshal(&bs, encodeBindings); err != nil {
		s.fail(w, r, http.StatusInternalServerError, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	s.write(w, http.StatusOK, "application/json", data)
}

// resolvePost reads an Ask as ADL JSON and answers the Answer.
func (s *server) resolvePost(w http.ResponseWriter, r *http.Request) {
	var (
		ask  uireg.Ask
		data []byte
		err  error
	)
	if data, err = s.readBody(w, r, askCap); err != nil {
		s.failBody(w, r, err)
		return
	}
	if err = gojson.Unmarshal(data, &ask, uireg.Decode_Ask); err != nil {
		s.fail(w, r, http.StatusBadRequest, fmt.Errorf("the body is not an Ask: %w", err))
		return
	}
	s.answer(w, r, ask)
}

// resolveGet is the same resolve, from the query string, for a browser
// and a curl. `type` is repeated once per type; `role` and `flag` are
// repeated too, and their order in the query is the priority order the
// store walks.
func (s *server) resolveGet(w http.ResponseWriter, r *http.Request) {
	var (
		q    = r.URL.Query()
		want = []uireg.TypeName{}
		user = types.Make_Maybe_nothing[string]()
		t    uireg.TypeName
		err  error
	)
	for _, text := range q["type"] {
		if t, err = keys.ParseTypeName(text); err != nil {
			s.fail(w, r, http.StatusBadRequest, err)
			return
		}
		want = append(want, t)
	}
	if len(want) == 0 {
		s.fail(w, r, http.StatusBadRequest, fmt.Errorf(
			"the query names no type; write ?type=<module>.<decl>, once per type",
		))
		return
	}
	if q.Get("user") != "" {
		user = types.Make_Maybe_just(q.Get("user"))
	}
	s.answer(w, r, uireg.MakeAll_Ask(
		want,
		user,
		q["role"],
		q["flag"],
	))
}

// answer resolves one Ask and writes the Answer. It fills in
// Answer.base, which the store leaves empty: a store does not know
// the URL it is served at.
func (s *server) answer(w http.ResponseWriter, r *http.Request, ask uireg.Ask) {
	var (
		out   uireg.Answer
		errs  []error
		apart apartStore
		data  []byte
		ok    bool
		err   error
	)
	if apart, ok = s.cfg.Store.(apartStore); ok {
		out, errs = apart.ResolveApart(ask)
		s.logApart(r, errs)
	} else if out, err = s.cfg.Store.Resolve(ask); err != nil {
		s.fail(w, r, http.StatusInternalServerError, err)
		return
	}
	out.Base = s.baseURL(r)
	if data, err = gojson.Marshal(&out, uireg.Encode_Answer); err != nil {
		s.fail(w, r, http.StatusInternalServerError, err)
		return
	}
	// A binding changes under the page, prd section 5.2.
	w.Header().Set("Cache-Control", "no-store")
	s.write(w, http.StatusOK, "application/json", data)
}

// file answers one member of one version, with its hash as the ETag and
// a long Cache-Control: a version never changes.
//
// The name and the version are matched against the registry's own
// patterns before they are used, and the member is looked up in the
// manifest, so no path from a request is joined onto a directory, prd
// section 13.7.
func (s *server) file(w http.ResponseWriter, r *http.Request) {
	var (
		name    = r.PathValue("name")
		version = r.PathValue("version")
		member  = r.PathValue("file")
		m       uireg.Manifest
		hash    string
		etag    string
		data    []byte
		err     error
	)
	if err = registry.CheckName(name); err != nil {
		s.fail(w, r, http.StatusBadRequest, err)
		return
	}
	if err = registry.CheckVersion(version); err != nil {
		s.fail(w, r, http.StatusBadRequest, err)
		return
	}
	if m, err = s.cfg.Store.Manifest(name, version); err != nil {
		s.failStore(w, r, err)
		return
	}
	if member == manifestMember {
		s.manifest(w, r, m)
		return
	}
	for _, ref := range registry.Members(m) {
		if ref.Path == member {
			hash = ref.Sha256
			break
		}
	}
	if hash == "" {
		s.fail(w, r, http.StatusNotFound, fmt.Errorf(
			"%s %s holds no member %q", name, version, member,
		))
		return
	}
	etag = `"` + hash + `"`
	w.Header().Set("ETag", etag)
	w.Header().Set("Cache-Control", fileCacheControl)
	w.Header().Set("Content-Type", contentType(member))
	if r.Header.Get("If-None-Match") == etag {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	if data, err = s.cfg.Store.Member(name, version, member); err != nil {
		s.failStore(w, r, err)
		return
	}
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}

// manifest answers one version's manifest.json, on the member route.
//
// The store holds no such member: a manifest cannot name its own hash,
// so the publish takes it as a value and the other members as bytes. The
// bytes here are encoded from that value, through the one codec of prd
// section 5.1, and the ETag is their hash.
//
// It is on the member route because prd section 3.1 names manifest.json
// the first member of a package, so a person, `uireg show` and `uireg
// fetch` all read it where the other members are. A version never
// changes, so the answer is immutable like the rest.
func (s *server) manifest(w http.ResponseWriter, r *http.Request, m uireg.Manifest) {
	var (
		data []byte
		etag string
		err  error
	)
	if data, err = gojson.Marshal(&m, uireg.Encode_Manifest); err != nil {
		s.fail(w, r, http.StatusInternalServerError, err)
		return
	}
	etag = `"` + registry.HashBytes(data) + `"`
	w.Header().Set("ETag", etag)
	w.Header().Set("Cache-Control", fileCacheControl)
	w.Header().Set("Content-Type", "application/json")
	if r.Header.Get("If-None-Match") == etag {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}

// publish reads one package and writes the version it holds. It answers
// 201 with the manifest the store kept, or 409 when the name and the
// version are published already.
func (s *server) publish(w http.ResponseWriter, r *http.Request) {
	var (
		files map[string][]byte
		m     uireg.Manifest
		data  []byte
		dup   *registry.DuplicateError
		ok    bool
		err   error
	)
	r.Body = http.MaxBytesReader(w, r.Body, s.cfg.MaxUpload)
	if files, err = registry.Unpack(r.Body, s.cfg.Limits); err != nil {
		s.failBody(w, r, err)
		return
	}
	if data, ok = files[manifestMember]; !ok {
		s.fail(w, r, http.StatusBadRequest, fmt.Errorf(
			"the package holds no %s", manifestMember,
		))
		return
	}
	delete(files, manifestMember)
	if err = gojson.Unmarshal(data, &m, uireg.Decode_Manifest); err != nil {
		s.fail(w, r, http.StatusBadRequest, fmt.Errorf(
			"%s is not a Manifest: %w", manifestMember, err,
		))
		return
	}
	if err = s.cfg.Writer.Publish(m, files); err != nil {
		if errors.As(err, &dup) {
			s.fail(w, r, http.StatusConflict, err)
			return
		}
		s.fail(w, r, http.StatusBadRequest, err)
		return
	}
	if data, err = gojson.Marshal(&m, uireg.Encode_Manifest); err != nil {
		s.fail(w, r, http.StatusInternalServerError, err)
		return
	}
	s.write(w, http.StatusCreated, "application/json", data)
}

// bind points one key at a component and a range. The body is one
// Binding as ADL JSON.
func (s *server) bind(w http.ResponseWriter, r *http.Request) {
	var (
		b    uireg.Binding
		data []byte
		err  error
	)
	if data, err = s.readBody(w, r, askCap); err != nil {
		s.failBody(w, r, err)
		return
	}
	if err = gojson.Unmarshal(data, &b, uireg.Decode_Binding); err != nil {
		s.fail(w, r, http.StatusBadRequest, fmt.Errorf("the body is not a Binding: %w", err))
		return
	}
	if err = s.cfg.Writer.Bind(b); err != nil {
		s.fail(w, r, http.StatusBadRequest, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// unbind removes the binding of one key, named in the written form of
// prd section 4. It answers 204 whether or not the key was bound: a
// removal is idempotent, and prd section 5.2 gives the route one
// status.
func (s *server) unbind(w http.ResponseWriter, r *http.Request) {
	var (
		text = r.URL.Query().Get("key")
		k    keys.Key
		err  error
	)
	if text == "" {
		s.fail(w, r, http.StatusBadRequest, fmt.Errorf(
			"the query names no key; write ?key=<selector>/<module>.<decl>",
		))
		return
	}
	if k, err = keys.Parse(text); err != nil {
		s.fail(w, r, http.StatusBadRequest, err)
		return
	}
	if _, err = s.cfg.Writer.Unbind(k); err != nil {
		s.fail(w, r, http.StatusInternalServerError, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// baseURL is the Answer's base: the URL of the store's c/ collection,
// with its slash. prd section 5.1 says every FileRef path is under it,
// and the page reads one as <base><component>/<version>/<path>, which
// is the file route of section 5.2.
//
// It is derived from the request, so one registry answers the right
// base to a page that reaches it on loopback and to one that reaches
// it by a name. Config.PublicURL overrides the whole of it, for a
// deploy whose proxy the request cannot describe.
//
// **The scheme is the part a request gets wrong.** A proxy that ends
// the TLS forwards plain HTTP, so `r.TLS` is nil at a registry that the
// page reached over HTTPS, and a base of `http://` is a URL the page
// cannot fetch: the browser refuses it as mixed content, and nothing
// answers on that port anyway. Tailscale Serve, and every other
// terminating proxy, says which scheme the client used in
// `X-Forwarded-Proto`, so that header is read before `r.TLS`.
// prd section 18.4 is the case; it cost a stack that drew no component.
func (s *server) baseURL(r *http.Request) string {
	if s.cfg.PublicURL != "" {
		return strings.TrimSuffix(s.cfg.PublicURL, "/") + "/v1/c/"
	}
	return forwardedScheme(r) + "://" + r.Host + "/v1/c/"
}

// forwardedScheme is the scheme the client used, as the request can
// tell it.
//
// **Only the scheme is taken from the header, never the host.** A
// client may send any header, so a hostile one can ask for `http` or
// `https` on the registry's own host and no more. The host comes from
// `r.Host`, and `--public-url` overrides both, which is what a deploy
// that does not want to believe a header uses.
func forwardedScheme(r *http.Request) string {
	var proto = r.Header.Get("X-Forwarded-Proto")
	// A proxy chain writes a list, and the first entry is the client's.
	if at := strings.Index(proto, ","); at >= 0 {
		proto = proto[:at]
	}
	switch strings.ToLower(strings.TrimSpace(proto)) {
	case "https":
		return "https"
	case "http":
		return "http"
	}
	if r.TLS != nil {
		return "https"
	}
	return "http"
}

// contentType is the type a member is served as, by its extension. The
// registry reads none of them: an .adl file is text to it, prd section
// 3.4.
func contentType(member string) string {
	switch strings.ToLower(path.Ext(member)) {
	case ".js", ".mjs":
		return "text/javascript; charset=utf-8"
	case ".css":
		return "text/css; charset=utf-8"
	case ".json", ".map":
		return "application/json"
	}
	return "text/plain; charset=utf-8"
}

// encodeBindings writes the binding table, as bindings.json holds it.
// The one definition of the wire, prd section 5.1, is the one
// definition of the file.
func encodeBindings(w *gojson.Writer, v *[]uireg.Binding) error {
	return gojson.EncodeVector(w, v, uireg.Encode_Binding)
}

// readBody reads a body, capped at limit bytes.
func (s *server) readBody(w http.ResponseWriter, r *http.Request, limit int64) ([]byte, error) {
	var (
		data []byte
		err  error
	)
	r.Body = http.MaxBytesReader(w, r.Body, limit)
	if data, err = io.ReadAll(r.Body); err != nil {
		return nil, err
	}
	return data, nil
}

// write answers one body.
func (s *server) write(w http.ResponseWriter, status int, mime string, data []byte) {
	w.Header().Set("Content-Type", mime)
	w.WriteHeader(status)
	_, _ = w.Write(data)
}

// writeJSON answers one value that is not an ADL type. The ADL types
// go through their generated codecs; this is for the index, which is
// the store's own shape and not on the wire of prd section 5.1.
func (s *server) writeJSON(w http.ResponseWriter, r *http.Request, status int, v any) {
	var (
		data []byte
		err  error
	)
	if data, err = json.Marshal(v); err != nil {
		s.fail(w, r, http.StatusInternalServerError, err)
		return
	}
	s.write(w, status, "application/json", data)
}

// logApart logs the errors a composed store answered apart, 005 prd
// section 3. The hits are served as usual; the wire has no error
// field, so the log is the one place the errors land.
func (s *server) logApart(r *http.Request, errs []error) {
	if s.cfg.Logger == nil {
		return
	}
	for _, err := range errs {
		s.cfg.Logger.Printf("%s %s: answered, with an error apart: %s", r.Method, r.URL.Path, err)
	}
}

// fail answers one refusal: the status, and the reason as plain text.
// The reason is the error the store, the key parser or the unpack gave,
// so it names the member, the key or the version it refused.
func (s *server) fail(w http.ResponseWriter, r *http.Request, status int, err error) {
	if s.cfg.Logger != nil {
		s.cfg.Logger.Printf("%s %s: %d %s", r.Method, r.URL.Path, status, err)
	}
	http.Error(w, err.Error(), status)
}

// failStore answers an error from the store: 404 for a component, a
// version or a member it does not hold, and 500 for anything else,
// which is a broken tree and not a bad request.
func (s *server) failStore(w http.ResponseWriter, r *http.Request, err error) {
	if errors.Is(err, registry.ErrNotFound) {
		s.fail(w, r, http.StatusNotFound, err)
		return
	}
	s.fail(w, r, http.StatusInternalServerError, err)
}

// failBody answers an error from reading a body: 413 for a body past
// its cap, and 400 for every other refusal, which is a package the
// unpack would not read.
func (s *server) failBody(w http.ResponseWriter, r *http.Request, err error) {
	var big *http.MaxBytesError
	if errors.As(err, &big) {
		s.fail(w, r, http.StatusRequestEntityTooLarge, fmt.Errorf(
			"the body is past the %d bytes the registry reads; see --max-upload", big.Limit,
		))
		return
	}
	s.fail(w, r, http.StatusBadRequest, err)
}
