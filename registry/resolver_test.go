package registry

import (
	"bytes"
	"errors"
	"strings"
	"testing"

	"github.com/adl-lang/adl-go/adl/sys/types"

	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/keys"
)

// errDown is what every read of a downStore answers.
var errDown = errors.New("the store is down")

// downStore is a store whose every read errors, as a down upstream
// would.
type downStore struct{}

func (downStore) Index() ([]Component, error) {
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

// addWidgetBound adds the test package with the one binding given, so
// a case can bind a scoped key instead of the bare one.
func addWidgetBound(t *testing.T, s *DynStore, version string, b uireg.Binding) {
	t.Helper()
	var (
		files = dynFiles()
		m     = dynManifest(t, "fixture.widget", version, files)
		err   error
	)
	if _, err = s.Add(dynArchive(t, m, files), []uireg.Binding{b}); err != nil {
		t.Fatalf("Add: %v", err)
	}
}

// TestResolverFirstStoreWins is the plan's first done-when: a
// two-store resolver answers the first store's hit, and the walk ends
// there for that type.
func TestResolverFirstStoreWins(t *testing.T) {
	var (
		one = NewDynStore()
		two = NewDynStore()
		r   *Resolver
		ans uireg.Answer
		err error
	)
	addWidget(t, one, "1.0.0")
	addWidget(t, two, "1.2.0")
	r = NewResolver(
		Entry{
			Name:  "one",
			Store: one,
		},
		Entry{
			Name:  "two",
			Store: two,
		},
	)
	if ans, err = r.Resolve(askFor(theWidget)); err != nil {
		t.Fatalf("Resolve: %v", err)
	}
	if len(ans.Hits) != 1 {
		t.Fatalf("the answer holds %d hits, want 1", len(ans.Hits))
	}
	if ans.Hits[0].Version != "1.0.0" {
		t.Errorf(
			"the hit is %s, want 1.0.0: the first store wins, not the newest version",
			ans.Hits[0].Version,
		)
	}
	if ans.Base != "" {
		t.Errorf("the answer's base is %q, want empty: the base is the adapter's", ans.Base)
	}
}

// TestResolverStoreOrderOutranksKeyOrder: a bare binding in the first
// store beats a user: binding in the second, prd section 3 — an
// override that can lose to a stronger key is not an override.
func TestResolverStoreOrderOutranksKeyOrder(t *testing.T) {
	var (
		one = NewDynStore()
		two = NewDynStore()
		ask = askFor(theWidget)
		r   *Resolver
		ans uireg.Answer
		err error
	)
	addWidget(t, one, "1.0.0")
	addWidgetBound(t, two, "1.2.0", BindingOf(keys.Key{
		Class: keys.ClassUser,
		Value: "dj@wx.io",
		Type:  theWidget,
	}, "fixture.widget", "^1.0.0"))
	ask.User = types.Make_Maybe_just("dj@wx.io")
	r = NewResolver(
		Entry{
			Name:  "one",
			Store: one,
		},
		Entry{
			Name:  "two",
			Store: two,
		},
	)
	if ans, err = r.Resolve(ask); err != nil {
		t.Fatalf("Resolve: %v", err)
	}
	if len(ans.Hits) != 1 {
		t.Fatalf("the answer holds %d hits, want 1", len(ans.Hits))
	}
	if ans.Hits[0].Key != "demo.Widget" || ans.Hits[0].Version != "1.0.0" {
		t.Errorf(
			"the hit is %s %s, want the first store's bare key demo.Widget at 1.0.0",
			ans.Hits[0].Key, ans.Hits[0].Version,
		)
	}
}

// TestResolverErrorsApart is the plan's third done-when: an erroring
// store hides nothing. The hits and the errors come apart, and the
// down store is named in its error.
func TestResolverErrorsApart(t *testing.T) {
	var (
		mem  = NewDynStore()
		r    *Resolver
		ans  uireg.Answer
		errs []error
	)
	addWidget(t, mem, "1.0.0")
	r = NewResolver(
		Entry{
			Name:  "up",
			Store: downStore{},
		},
		Entry{
			Name:  "mem",
			Store: mem,
		},
	)
	ans, errs = r.ResolveApart(askFor(theWidget))
	if len(ans.Hits) != 1 || ans.Hits[0].Version != "1.0.0" {
		t.Fatalf("the hits are %v, want the second store's 1.0.0", ans.Hits)
	}
	if len(errs) != 1 {
		t.Fatalf("the errors are %v, want the down store's one", errs)
	}
	if !errors.Is(errs[0], errDown) || !strings.Contains(errs[0].Error(), `"up"`) {
		t.Errorf("the error is %q, want errDown with the store named", errs[0])
	}
}

// TestResolverIndexNamesEachStore is the plan's second done-when: the
// merged index tags each version with the store that holds it, and a
// version held by two stores appears twice — the index is where the
// duplicate shows.
func TestResolverIndexNamesEachStore(t *testing.T) {
	var (
		one   = NewDynStore()
		two   = NewDynStore()
		r     *Resolver
		comps []Component
		errs  []error
	)
	addWidget(t, one, "1.0.0")
	addWidget(t, two, "1.0.0")
	addWidget(t, two, "1.2.0")
	r = NewResolver(
		Entry{
			Name:  "one",
			Store: one,
		},
		Entry{
			Name:  "two",
			Store: two,
		},
	)
	comps, errs = r.IndexApart()
	if len(errs) != 0 {
		t.Fatalf("the errors are %v, want none", errs)
	}
	if len(comps) != 1 || comps[0].Name != "fixture.widget" {
		t.Fatalf("the index is %v, want one component", comps)
	}
	var (
		wantVersions = []string{"1.0.0", "1.0.0", "1.2.0"}
		wantStores   = []string{"one", "two", "two"}
	)
	if len(comps[0].Versions) != len(wantVersions) {
		t.Fatalf("the versions are %v, want %v", comps[0].Versions, wantVersions)
	}
	for i := range wantVersions {
		if comps[0].Versions[i] != wantVersions[i] || comps[0].Stores[i] != wantStores[i] {
			t.Errorf(
				"entry %d is %s@%s, want %s@%s",
				i, comps[0].Versions[i], comps[0].Stores[i], wantVersions[i], wantStores[i],
			)
		}
	}
}

// TestResolverIndexSkipsADownStore: a down store costs its own entries
// and nothing else, and its error comes apart.
func TestResolverIndexSkipsADownStore(t *testing.T) {
	var (
		mem   = NewDynStore()
		r     *Resolver
		comps []Component
		errs  []error
	)
	addWidget(t, mem, "1.0.0")
	r = NewResolver(
		Entry{
			Name:  "up",
			Store: downStore{},
		},
		Entry{
			Name:  "mem",
			Store: mem,
		},
	)
	comps, errs = r.IndexApart()
	if len(comps) != 1 || comps[0].Stores[0] != "mem" {
		t.Fatalf("the index is %v, want the live store's entry", comps)
	}
	if len(errs) != 1 || !errors.Is(errs[0], errDown) {
		t.Errorf("the errors are %v, want the down store's one", errs)
	}
}

// TestResolverMemberWalksTheOrder: the member and the manifest routes
// ask the stores in order, and the first that holds the version
// answers — past a down store too.
func TestResolverMemberWalksTheOrder(t *testing.T) {
	var (
		one  = NewDynStore()
		two  = NewDynStore()
		r    *Resolver
		m    uireg.Manifest
		data []byte
		err  error
	)
	addWidget(t, one, "1.0.0")
	addWidget(t, two, "1.2.0")
	r = NewResolver(
		Entry{
			Name:  "up",
			Store: downStore{},
		},
		Entry{
			Name:  "one",
			Store: one,
		},
		Entry{
			Name:  "two",
			Store: two,
		},
	)
	// A version only the last store holds answers from there.
	if m, err = r.Manifest("fixture.widget", "1.2.0"); err != nil {
		t.Fatalf("Manifest: %v", err)
	}
	if m.Version != "1.2.0" {
		t.Errorf("the manifest is %s, want 1.2.0", m.Version)
	}
	if data, err = r.Member("fixture.widget", "1.2.0", "component.js"); err != nil {
		t.Fatalf("Member: %v", err)
	}
	if !bytes.Equal(data, dynFiles()["component.js"]) {
		t.Error("the member is not the store's bytes")
	}
	// A version no store holds is ErrNotFound... except the down store
	// erred, so the error carries that instead of a clean miss.
	if _, err = r.Member("fixture.widget", "9.9.9", "component.js"); err == nil {
		t.Error("a version no store holds answered a member")
	}
	// A member the holder does not have is a miss, not a fall-through.
	if _, err = r.Member("fixture.widget", "1.0.0", "no-such.js"); !errors.Is(err, ErrNotFound) {
		t.Errorf("a missing member answered %v, want ErrNotFound", err)
	}
}
