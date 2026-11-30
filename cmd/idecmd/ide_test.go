package idecmd

import (
	"context"
	"encoding/json"
	"io"
	"log"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/wxio/uireg/registry/client"
	"github.com/wxio/uireg/registry/scaffold"
)

// bindingsFixture is a registry's binding table on the wire: one bare
// binding and one flag binding, as GET /v1/bindings.json answers them.
const bindingsFixture = `[` +
	`{"selector":{"everyone":null},"typeName":{"moduleName":"ui_cust_comp","name":"Geoloc"},"component":"ui_cust_comp.geoloc","versionRange":"^1.0.0"},` +
	`{"selector":{"flag":"beta-map"},"typeName":{"moduleName":"ui_cust_comp","name":"Geoloc"},"component":"ui_cust_comp.leaflet","versionRange":"^2.0.0"}` +
	`]`

// upstream is a fake registry: it answers the fixture at
// /v1/bindings.json and nothing else. The caller closes it.
func upstream(t *testing.T) *httptest.Server {
	t.Helper()
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/bindings.json" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, bindingsFixture)
	}))
}

// clientTo is a client at one base. The base is a URL a test owns, so
// New cannot fail on it.
func clientTo(t *testing.T, base string) *client.Client {
	t.Helper()
	var (
		cl  *client.Client
		err error
	)
	if cl, err = client.New(base, ""); err != nil {
		t.Fatalf("client.New(%q): %v", base, err)
	}
	return cl
}

// builtSite is a built page: the placeholder beside it, as the embed
// holds them. The tests drive siteOver directly, so they do not
// depend on whether `task ide:site` has run in this tree.
func builtSite() fstest.MapFS {
	return fstest.MapFS{
		"placeholder.html": &fstest.MapFile{
			Data: []byte("<h1>the page was not built</h1>task ide:site"),
		},
		"page/index.html": &fstest.MapFile{
			Data: []byte("<div id=\"app\"></div>"),
		},
		"page/assets/index-abc.js": &fstest.MapFile{
			Data: []byte("console.log('the page')"),
		},
	}
}

// get drives one request through the site's mux and answers the
// recorder.
func get(s *site, path string) *httptest.ResponseRecorder {
	var (
		rec = httptest.NewRecorder()
		req = httptest.NewRequest(http.MethodGet, path, nil)
	)
	s.mux().ServeHTTP(rec, req)
	return rec
}

// TestServesTheBuiltPage: the root answers index.html, an asset
// answers its bytes, and a member that is not there is a 404.
func TestServesTheBuiltPage(t *testing.T) {
	var (
		s   = siteOver(builtSite(), clientTo(t, "http://127.0.0.1:8099"), scaffold.DefaultHostPackage, "", nil)
		rec *httptest.ResponseRecorder
	)
	if rec = get(s, "/"); rec.Code != http.StatusOK {
		t.Fatalf("GET / answered %d: %s", rec.Code, rec.Body)
	}
	if !strings.Contains(rec.Body.String(), `id="app"`) {
		t.Errorf("GET / is not index.html: %s", rec.Body)
	}
	if rec.Header().Get("ETag") == "" {
		t.Error("GET / carries no ETag")
	}
	if rec = get(s, "/assets/index-abc.js"); rec.Code != http.StatusOK {
		t.Errorf("GET the asset answered %d: %s", rec.Code, rec.Body)
	}
	if rec = get(s, "/assets/missing.js"); rec.Code != http.StatusNotFound {
		t.Errorf("GET a missing member answered %d, want 404", rec.Code)
	}
}

// TestAnswersThePlaceholderWhereThePageWasNotBuilt: every page route
// is a 503 with the committed placeholder, as the playground's absent
// page answers.
func TestAnswersThePlaceholderWhereThePageWasNotBuilt(t *testing.T) {
	var (
		fsys = fstest.MapFS{
			"placeholder.html": builtSite()["placeholder.html"],
		}
		s   = siteOver(fsys, clientTo(t, "http://127.0.0.1:8099"), scaffold.DefaultHostPackage, "", log.New(io.Discard, "", 0))
		rec *httptest.ResponseRecorder
	)
	for _, path := range []string{"/", "/assets/index-abc.js"} {
		if rec = get(s, path); rec.Code != http.StatusServiceUnavailable {
			t.Errorf("GET %s answered %d, want 503", path, rec.Code)
		}
		if !strings.Contains(rec.Body.String(), "task ide:site") {
			t.Errorf("GET %s does not name the task to run: %s", path, rec.Body)
		}
	}
}

// TestConfigCarriesTheRegistry: /config.json answers the client's base,
// built or not — the body is the flag's, not the build's.
func TestConfigCarriesTheRegistry(t *testing.T) {
	var (
		s   = siteOver(fstest.MapFS{}, clientTo(t, "https://reg.example:8448"), scaffold.DefaultHostPackage, "", nil)
		rec = get(s, "/config.json")
		got struct {
			Registry string `json:"registry"`
		}
		err error
	)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /config.json answered %d: %s", rec.Code, rec.Body)
	}
	if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
		t.Errorf("Content-Type is %q", ct)
	}
	if err = json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatalf("the body is not JSON: %v: %s", err, rec.Body)
	}
	if got.Registry != "https://reg.example:8448" {
		t.Errorf("the registry is %q", got.Registry)
	}
}

// TestBindingsProxy: GET /v1/bindings.json answers the registry's
// table, read through the service's client, built page or not. The
// page asks this service and never the registry, 010 prd section 1.
func TestBindingsProxy(t *testing.T) {
	var (
		reg = upstream(t)
		s   *site
		rec *httptest.ResponseRecorder
		got []map[string]any
		err error
	)
	defer reg.Close()
	s = siteOver(fstest.MapFS{}, clientTo(t, reg.URL), scaffold.DefaultHostPackage, "", nil)
	if rec = get(s, "/v1/bindings.json"); rec.Code != http.StatusOK {
		t.Fatalf("GET /v1/bindings.json answered %d: %s", rec.Code, rec.Body)
	}
	if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
		t.Errorf("Content-Type is %q", ct)
	}
	if err = json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatalf("the body is not JSON: %v: %s", err, rec.Body)
	}
	if len(got) != 2 {
		t.Fatalf("the table holds %d bindings, want 2: %s", len(got), rec.Body)
	}
	if got[0]["component"] != "ui_cust_comp.geoloc" || got[1]["component"] != "ui_cust_comp.leaflet" {
		t.Errorf("the table lost its components: %s", rec.Body)
	}
}

// TestBindingsProxyNamesAnUnreachableRegistry: a registry that does
// not answer is a 502, with the client's own sentence in the body.
func TestBindingsProxyNamesAnUnreachableRegistry(t *testing.T) {
	var (
		reg = upstream(t)
		s   *site
		rec *httptest.ResponseRecorder
	)
	reg.Close() // the registry is down before the first ask
	s = siteOver(fstest.MapFS{}, clientTo(t, reg.URL), scaffold.DefaultHostPackage, "", log.New(io.Discard, "", 0))
	if rec = get(s, "/v1/bindings.json"); rec.Code != http.StatusBadGateway {
		t.Fatalf("GET /v1/bindings.json answered %d, want 502: %s", rec.Code, rec.Body)
	}
	if !strings.Contains(rec.Body.String(), "/v1/bindings.json") {
		t.Errorf("the refusal does not name the route it asked: %s", rec.Body)
	}
}

// TestCheckAddr is the loopback refusal, 010 prd section 1: loopback
// or localhost, or the insecure flag.
func TestCheckAddr(t *testing.T) {
	var cases = []struct {
		name     string
		addr     string
		insecure bool
		ok       bool
	}{
		{name: "the default", addr: "127.0.0.1:8101", ok: true},
		{name: "another loopback address", addr: "127.0.0.2:8101", ok: true},
		{name: "localhost", addr: "localhost:8101", ok: true},
		{name: "IPv6 loopback", addr: "[::1]:8101", ok: true},
		{name: "every interface", addr: "0.0.0.0:8101", ok: false},
		{name: "a LAN address", addr: "192.168.1.9:8101", ok: false},
		{name: "a name", addr: "uireg.example:8101", ok: false},
		{name: "no port", addr: "127.0.0.1", ok: false},
		{name: "every interface, with the flag", addr: "0.0.0.0:8101", insecure: true, ok: true},
		{name: "a name, with the flag", addr: "uireg.example:8101", insecure: true, ok: true},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			var err = checkAddr("uireg-ide", c.addr, c.insecure)
			if c.ok && err != nil {
				t.Fatalf("checkAddr(%q, %v) refused it: %v", c.addr, c.insecure, err)
			}
			if !c.ok && err == nil {
				t.Fatalf("checkAddr(%q, %v) took it", c.addr, c.insecure)
			}
			if !c.ok && !strings.Contains(err.Error(), "--insecure-anyone-may-publish") &&
				!strings.Contains(err.Error(), "host:port") {
				t.Errorf("the refusal does not name the flag: %v", err)
			}
		})
	}
}

// TestRunRefusesANonLoopbackAddress: the refusal reaches Run, before
// any listen.
func TestRunRefusesANonLoopbackAddress(t *testing.T) {
	var (
		c   = New()
		err error
	)
	c.Addr = "0.0.0.0:8101"
	if err = c.run(context.Background(), log.New(io.Discard, "", 0), nil); err == nil {
		t.Fatal("Run took a non-loopback address")
	}
	if !strings.Contains(err.Error(), "--insecure-anyone-may-publish") {
		t.Errorf("the refusal does not name the flag: %v", err)
	}
}

// TestRunServes: the whole assembly, over the real embed — listen on a
// free port, answer /config.json and the bindings proxy, and stop with
// the context. The page route answers 200 or 503 by whether this tree
// has run `task ide:site`, so the test takes either and asks only that
// the route answers.
func TestRunServes(t *testing.T) {
	var (
		ctx, cancel = context.WithCancel(context.Background())
		reg         = upstream(t)
		c           = New()
		ready       = make(chan string, 1)
		done        = make(chan error, 1)
		addr        string
		resp        *http.Response
		body        []byte
		err         error
	)
	defer reg.Close()
	c.Addr = "127.0.0.1:0"
	c.Registry = reg.URL
	go func() {
		done <- c.run(ctx, log.New(io.Discard, "", 0), ready)
	}()
	select {
	case addr = <-ready:
	case err = <-done:
		cancel()
		t.Fatalf("run ended before it listened: %v", err)
	case <-time.After(10 * time.Second):
		cancel()
		t.Fatal("run did not listen")
	}
	defer func() {
		cancel()
		select {
		case err := <-done:
			if err != nil {
				t.Errorf("run ended with %v", err)
			}
		case <-time.After(10 * time.Second):
			t.Error("run did not stop")
		}
	}()
	if resp, err = http.Get("http://" + addr + "/config.json"); err != nil {
		t.Fatalf("GET /config.json: %v", err)
	}
	body, _ = io.ReadAll(resp.Body)
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("GET /config.json answered %d: %s", resp.StatusCode, body)
	}
	if !strings.Contains(string(body), reg.URL) {
		t.Errorf("the config does not carry --registry: %s", body)
	}
	if resp, err = http.Get("http://" + addr + "/v1/bindings.json"); err != nil {
		t.Fatalf("GET /v1/bindings.json: %v", err)
	}
	body, _ = io.ReadAll(resp.Body)
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("GET /v1/bindings.json answered %d: %s", resp.StatusCode, body)
	}
	if !strings.Contains(string(body), "ui_cust_comp.geoloc") {
		t.Errorf("the proxied table lost its binding: %s", body)
	}
	if resp, err = http.Get("http://" + addr + "/"); err != nil {
		t.Fatalf("GET /: %v", err)
	}
	_, _ = io.Copy(io.Discard, resp.Body)
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusServiceUnavailable {
		t.Errorf("GET / answered %d, want 200 or 503", resp.StatusCode)
	}
}
