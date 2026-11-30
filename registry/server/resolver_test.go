package server

import (
	"bytes"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/keys"
	"github.com/wxio/uireg/registry"
)

// errDown is what every read of a downStore answers.
var errDown = errors.New("the store is down")

// downStore is a store whose every read errors, as a down upstream
// would.
type downStore struct{}

func (downStore) Index() ([]registry.Component, error) {
	return nil, errDown
}

func (downStore) Bindings() ([]uireg.Binding, error) {
	return nil, errDown
}

func (downStore) Manifest(name, version string) (uireg.Manifest, error) {
	return uireg.Manifest{}, errDown
}

func (downStore) Member(name, version, path string) ([]byte, error) {
	return nil, errDown
}

func (downStore) Resolve(ask uireg.Ask) (uireg.Answer, error) {
	return uireg.Answer{}, errDown
}

// dynWith is one dynamic store holding one version of theType's
// component, bound to the bare key.
func dynWith(t *testing.T, version, js string) *registry.DynStore {
	t.Helper()
	var (
		s   = registry.NewDynStore()
		err error
	)
	if _, err = s.Add(packageOf(t, "ui_cust_comp.geoloc", version, js), []uireg.Binding{
		registry.BindingOf(keys.Bare(theType), "ui_cust_comp.geoloc", "^1.0.0"),
	}); err != nil {
		t.Fatalf("Add: %v", err)
	}
	return s
}

// TestIndexNamesEachStore is the plan's done-when on the route: each
// version entry of GET /v1/index.json carries the store that holds
// it, and the member route walks the resolver's order.
func TestIndexNamesEachStore(t *testing.T) {
	var (
		h = New(Config{
			Store: registry.NewResolver(
				registry.Entry{
					Name:  "one",
					Store: dynWith(t, "1.0.0", "export default 1;\n"),
				},
				registry.Entry{
					Name:  "two",
					Store: dynWith(t, "1.1.0", "export default 2;\n"),
				},
			),
		})
		body indexBody
		w    = do(h, httptest.NewRequest(http.MethodGet, "/v1/index.json", nil))
		err  error
	)
	if w.Code != http.StatusOK {
		t.Fatalf("GET /v1/index.json answered %d, want 200: %s", w.Code, w.Body.String())
	}
	if err = json.Unmarshal(w.Body.Bytes(), &body); err != nil {
		t.Fatalf("the answer is not an index: %v: %s", err, w.Body.String())
	}
	if len(body.Components) != 1 {
		t.Fatalf("the index holds %d components, want 1", len(body.Components))
	}
	var c = body.Components[0]
	if len(c.Versions) != 2 || c.Versions[0] != "1.0.0" || c.Versions[1] != "1.1.0" {
		t.Fatalf("the versions are %v, want the two stores' in order", c.Versions)
	}
	if len(c.Stores) != 2 || c.Stores[0] != "one" || c.Stores[1] != "two" {
		t.Errorf("the stores are %v, want [one two]", c.Stores)
	}
	// The member route walks the order: a version only the second
	// store holds answers from there.
	w = do(h, httptest.NewRequest(http.MethodGet,
		"/v1/c/ui_cust_comp.geoloc/1.1.0/component.js", nil))
	if w.Code != http.StatusOK {
		t.Fatalf("GET the second store's member answered %d, want 200: %s",
			w.Code, w.Body.String())
	}
	if w.Body.String() != "export default 2;\n" {
		t.Errorf("the member is %q, want the second store's bytes", w.Body.String())
	}
}

// TestADownStoreHidesNothing: with a down store first in the order,
// the resolve and the index still answer the live store's hits, and
// the adapter logs the error apart — the wire has no error field.
func TestADownStoreHidesNothing(t *testing.T) {
	var (
		logged bytes.Buffer
		h      = New(Config{
			Store: registry.NewResolver(
				registry.Entry{
					Name:  "up",
					Store: downStore{},
				},
				registry.Entry{
					Name:  "mem",
					Store: dynWith(t, "1.0.0", "export default 1;\n"),
				},
			),
			Logger: log.New(&logged, "", 0),
		})
		body indexBody
		ans  uireg.Answer
		w    *httptest.ResponseRecorder
		err  error
	)
	ans, _ = resolve(t, h, askOf("", nil, nil))
	if len(ans.Hits) != 1 || ans.Hits[0].Version != "1.0.0" {
		t.Fatalf("the hits are %v, want the live store's 1.0.0", ans.Hits)
	}
	w = do(h, httptest.NewRequest(http.MethodGet, "/v1/index.json", nil))
	if w.Code != http.StatusOK {
		t.Fatalf("GET /v1/index.json answered %d, want 200: %s", w.Code, w.Body.String())
	}
	if err = json.Unmarshal(w.Body.Bytes(), &body); err != nil {
		t.Fatalf("the answer is not an index: %v", err)
	}
	if len(body.Components) != 1 || body.Components[0].Stores[0] != "mem" {
		t.Errorf("the index is %v, want the live store's entry", body.Components)
	}
	// The bindings route too: a down store must not 500 it. The live
	// store's one binding answers, and the error goes to the log.
	w = do(h, httptest.NewRequest(http.MethodGet, "/v1/bindings.json", nil))
	if w.Code != http.StatusOK {
		t.Fatalf("GET /v1/bindings.json answered %d, want 200: %s", w.Code, w.Body.String())
	}
	if !strings.Contains(w.Body.String(), "ui_cust_comp.geoloc") {
		t.Errorf("the bindings are %q, want the live store's one", w.Body.String())
	}
	if !strings.Contains(logged.String(), "the store is down") ||
		!strings.Contains(logged.String(), `"up"`) {
		t.Errorf("the log is %q, want the down store's error, named", logged.String())
	}
}
