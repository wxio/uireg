package upstream_test

import (
	"bytes"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/adl-lang/adl-go/adl/sys/types"

	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/client"
	"github.com/wxio/uireg/registry"
	"github.com/wxio/uireg/registry/upstream"
	"github.com/wxio/uireg/registry/server"
)

// fixtureDir is the fixture package of the built-in store's tests:
// fixture.widget 1.2.0, its manifest written by genfixture.go.
const fixtureDir = "../testdata/components"

// theWidget is the type the fixture renders.
var theWidget = uireg.MakeAll_TypeName("demo", "Widget")

// askFor is one Ask with no user, no roles and no flags, for the
// named types.
func askFor(ts ...uireg.TypeName) uireg.Ask {
	return uireg.MakeAll_Ask(
		ts,
		types.Make_Maybe_nothing[string](),
		[]string{},
		[]string{},
	)
}

// newClient makes one client over plain HTTP, with no CA file. A bad
// URL fails the test.
func newClient(t *testing.T, url string) *client.Client {
	t.Helper()
	var (
		cl  *client.Client
		err error
	)
	if cl, err = client.New(url, ""); err != nil {
		t.Fatalf("client.New(%q): %v", url, err)
	}
	return cl
}

// secondRegistry is a whole second registry over httptest: the HTTP
// adapter over the fixture tree, read-only. It is what `uireg serve`
// is, less the listener and the disk.
func secondRegistry(t *testing.T) *httptest.Server {
	t.Helper()
	var (
		fss *registry.FSStore
		ts  *httptest.Server
		err error
	)
	if fss, err = registry.OpenFS(os.DirFS(fixtureDir)); err != nil {
		t.Fatalf("OpenFS: %v", err)
	}
	ts = httptest.NewServer(server.New(server.Config{
		Store: fss,
	}))
	t.Cleanup(ts.Close)
	return ts
}

// TestUpstreamStoreReads: every read of the store answers what the
// second registry holds, and the members come back byte-for-byte.
func TestUpstreamStoreReads(t *testing.T) {
	var (
		ts   = secondRegistry(t)
		up   = upstream.New(newClient(t, ts.URL))
		ans  uireg.Answer
		m    uireg.Manifest
		data []byte
		want []byte
		err  error
	)
	if ans, err = up.Resolve(askFor(theWidget)); err != nil {
		t.Fatalf("Resolve: %v", err)
	}
	if len(ans.Hits) != 1 || ans.Hits[0].Version != "1.2.0" {
		t.Fatalf("the hits are %v, want the fixture's 1.2.0", ans.Hits)
	}
	if ans.Base != "" {
		t.Errorf("the answer's base is %q, want empty: the base is the adapter's", ans.Base)
	}
	if m, err = up.Manifest("fixture.widget", "1.2.0"); err != nil {
		t.Fatalf("Manifest: %v", err)
	}
	for _, ref := range registry.Members(m) {
		if data, err = up.Member("fixture.widget", "1.2.0", ref.Path); err != nil {
			t.Fatalf("Member(%s): %v", ref.Path, err)
		}
		if want, err = os.ReadFile(filepath.Join(fixtureDir, "widget", ref.Path)); err != nil {
			t.Fatalf("the fixture member %s: %v", ref.Path, err)
		}
		if !bytes.Equal(data, want) {
			t.Errorf("the member %s is not the upstream's bytes", ref.Path)
		}
	}
	// A miss upstream is ErrNotFound here, so a resolver walks on and
	// the adapter answers 404, not 500.
	if _, err = up.Manifest("fixture.widget", "9.9.9"); !errors.Is(err, registry.ErrNotFound) {
		t.Errorf("a missing version answered %v, want ErrNotFound", err)
	}
	if _, err = up.Member("fixture.widget", "1.2.0", "no-such.js"); !errors.Is(err, registry.ErrNotFound) {
		t.Errorf("a member the manifest does not name answered %v, want ErrNotFound", err)
	}
}

// TestUpstreamMemberRefusesAFlippedByte: the digest is checked before
// the bytes are answered. The hostile registry serves the true
// manifest and a module with one byte flipped; the store refuses the
// member, named.
func TestUpstreamMemberRefusesAFlippedByte(t *testing.T) {
	var (
		manifest []byte
		module   []byte
		mux      = http.NewServeMux()
		ts       *httptest.Server
		up       *upstream.Store
		data     []byte
		err      error
	)
	if manifest, err = os.ReadFile(filepath.Join(fixtureDir, "widget", "manifest.json")); err != nil {
		t.Fatalf("the fixture manifest: %v", err)
	}
	if module, err = os.ReadFile(filepath.Join(fixtureDir, "widget", "component.js")); err != nil {
		t.Fatalf("the fixture module: %v", err)
	}
	module[0] ^= 1
	mux.HandleFunc("GET /v1/c/fixture.widget/1.2.0/manifest.json",
		func(w http.ResponseWriter, r *http.Request) {
			_, _ = w.Write(manifest)
		})
	mux.HandleFunc("GET /v1/c/fixture.widget/1.2.0/component.js",
		func(w http.ResponseWriter, r *http.Request) {
			_, _ = w.Write(module)
		})
	ts = httptest.NewServer(mux)
	defer ts.Close()
	up = upstream.New(newClient(t, ts.URL))
	if data, err = up.Member("fixture.widget", "1.2.0", "component.js"); err == nil {
		t.Fatal("the flipped member was answered, want a refusal")
	}
	if data != nil {
		t.Error("the refusal still answered bytes")
	}
	if !strings.Contains(err.Error(), "component.js") {
		t.Errorf("the refusal is %q, want the member named", err)
	}
}

// TestUpstreamHitNamesTheStore: composed behind a resolver, a hit only
// the upstream holds answers, and the index names the upstream as its
// store.
func TestUpstreamHitNamesTheStore(t *testing.T) {
	var (
		ts = secondRegistry(t)
		r  = registry.NewResolver(
			registry.Entry{
				Name:  "database",
				Store: registry.NewDynStore(),
			},
			registry.Entry{
				Name:  "upstream",
				Store: upstream.New(newClient(t, ts.URL)),
			},
		)
		ans   uireg.Answer
		comps []registry.Component
		errs  []error
	)
	ans, errs = r.ResolveApart(askFor(theWidget))
	if len(errs) != 0 {
		t.Fatalf("the errors are %v, want none", errs)
	}
	if len(ans.Hits) != 1 || ans.Hits[0].Component != "fixture.widget" {
		t.Fatalf("the hits are %v, want the upstream's fixture.widget", ans.Hits)
	}
	comps, errs = r.IndexApart()
	if len(errs) != 0 {
		t.Fatalf("the index errors are %v, want none", errs)
	}
	if len(comps) != 1 || len(comps[0].Stores) != 1 || comps[0].Stores[0] != "upstream" {
		t.Errorf("the index is %v, want fixture.widget named to the upstream", comps)
	}
}

// TestADownUpstreamHidesNoLocalHit: with the upstream's port closed,
// the local store still answers, and the upstream's error comes
// apart, named.
func TestADownUpstreamHidesNoLocalHit(t *testing.T) {
	var (
		ts   = httptest.NewServer(http.NotFoundHandler())
		fss  *registry.FSStore
		r    *registry.Resolver
		ans  uireg.Answer
		errs []error
		err  error
	)
	ts.Close()
	if fss, err = registry.OpenFS(os.DirFS(fixtureDir)); err != nil {
		t.Fatalf("OpenFS: %v", err)
	}
	r = registry.NewResolver(
		registry.Entry{
			Name:  "database",
			Store: fss,
		},
		registry.Entry{
			Name:  "upstream",
			Store: upstream.New(newClient(t, ts.URL)),
		},
	)
	ans, errs = r.ResolveApart(askFor(theWidget))
	if len(ans.Hits) != 1 || ans.Hits[0].Version != "1.2.0" {
		t.Fatalf("the hits are %v, want the local 1.2.0", ans.Hits)
	}
	if len(errs) != 0 {
		t.Fatalf("the errors are %v, want none: the local store answered first", errs)
	}
	// The same ask with the local store empty: the hit is gone, and
	// the down upstream's error comes apart, named.
	r = registry.NewResolver(
		registry.Entry{
			Name:  "database",
			Store: registry.NewDynStore(),
		},
		registry.Entry{
			Name:  "upstream",
			Store: upstream.New(newClient(t, ts.URL)),
		},
	)
	ans, errs = r.ResolveApart(askFor(theWidget))
	if len(ans.Hits) != 0 {
		t.Fatalf("the hits are %v, want none", ans.Hits)
	}
	if len(errs) != 1 || !strings.Contains(errs[0].Error(), `"upstream"`) {
		t.Errorf("the errors are %v, want the down upstream's one, named", errs)
	}
}
