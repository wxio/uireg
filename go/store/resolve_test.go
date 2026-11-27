package store

import (
	"testing"

	"github.com/adl-lang/adl-go/adl/sys/types"

	"uireg/adl/uireg"
	"uireg/keys"
)

// bindRow is one line of a case's binding table: a key in the written
// form of prd section 4, the component it points at, and the range.
type bindRow struct {
	key       string
	component string
	rng       string
}

// wantHit is one line of the answer a case expects.
type wantHit struct {
	typ       string
	key       string
	component string
	version   string
}

// resolveCase is one row of the precedence table of prd section 4.
type resolveCase struct {
	what  string
	binds []bindRow
	// The ask, as the page sends it. roles and flags are in the page's
	// own priority order, and that order breaks a tie inside a class.
	user  string
	roles []string
	flags []string
	types []string
	want  []wantHit
}

// resolveStore publishes the components every case resolves against,
// then applies the case's binding table.
func resolveStore(t *testing.T, c resolveCase) *Store {
	t.Helper()
	var (
		s   = openTemp(t)
		k   keys.Key
		err error
	)
	put(t, s, "ui_cust_comp.Geoloc", "1.0.0", "the svg map")
	put(t, s, "ui_cust_comp.Geoloc", "1.1.0", "the svg map, again")
	put(t, s, "ui_cust_comp.Geoloc.leaflet", "2.0.0", "the tiled map")
	put(t, s, "ui_cust_comp.Geoloc.expert", "1.0.0", "the expert map")
	for _, b := range c.binds {
		if k, err = keys.Parse(b.key); err != nil {
			t.Fatalf("keys.Parse(%q): %v", b.key, err)
		}
		if err = s.Bind(BindingOf(k, b.component, b.rng)); err != nil {
			t.Fatalf("Bind(%q): %v", b.key, err)
		}
	}
	return s
}

// askOf builds the Ask of one case.
func askOf(t *testing.T, c resolveCase) uireg.Ask {
	t.Helper()
	var (
		ts   = []uireg.TypeName{}
		tn   uireg.TypeName
		user = types.Make_Maybe_nothing[string]()
		err  error
	)
	for _, name := range c.types {
		if tn, err = keys.ParseTypeName(name); err != nil {
			t.Fatalf("keys.ParseTypeName(%q): %v", name, err)
		}
		ts = append(ts, tn)
	}
	if c.user != "" {
		user = types.Make_Maybe_just(c.user)
	}
	return uireg.MakeAll_Ask(ts, user, c.roles, c.flags)
}

// TestResolvePrecedence is the precedence table of prd section 4, one
// row per rule. The class order is user, then role, then flag, then
// the bare key, and the client's own list breaks a tie inside a class.
func TestResolvePrecedence(t *testing.T) {
	var cases = []resolveCase{
		{
			what: "the user's key beats the role, the flag and the bare key",
			binds: []bindRow{
				{key: "user:dj@wx.io/ui_cust_comp.Geoloc", component: "ui_cust_comp.Geoloc.expert", rng: "*"},
				{key: "role:analyst/ui_cust_comp.Geoloc", component: "ui_cust_comp.Geoloc.leaflet", rng: "*"},
				{key: "flag:beta-map/ui_cust_comp.Geoloc", component: "ui_cust_comp.Geoloc.leaflet", rng: "*"},
				{key: "ui_cust_comp.Geoloc", component: "ui_cust_comp.Geoloc", rng: "^1.0.0"},
			},
			user:  "dj@wx.io",
			roles: []string{"analyst"},
			flags: []string{"beta-map"},
			types: []string{"ui_cust_comp.Geoloc"},
			want: []wantHit{
				{
					typ:       "ui_cust_comp.Geoloc",
					key:       "user:dj@wx.io/ui_cust_comp.Geoloc",
					component: "ui_cust_comp.Geoloc.expert",
					version:   "1.0.0",
				},
			},
		},
		{
			what: "the role beats the flag and the bare key",
			binds: []bindRow{
				{key: "role:analyst/ui_cust_comp.Geoloc", component: "ui_cust_comp.Geoloc.expert", rng: "*"},
				{key: "flag:beta-map/ui_cust_comp.Geoloc", component: "ui_cust_comp.Geoloc.leaflet", rng: "*"},
				{key: "ui_cust_comp.Geoloc", component: "ui_cust_comp.Geoloc", rng: "^1.0.0"},
			},
			user:  "someone@wx.io",
			roles: []string{"analyst"},
			flags: []string{"beta-map"},
			types: []string{"ui_cust_comp.Geoloc"},
			want: []wantHit{
				{
					typ:       "ui_cust_comp.Geoloc",
					key:       "role:analyst/ui_cust_comp.Geoloc",
					component: "ui_cust_comp.Geoloc.expert",
					version:   "1.0.0",
				},
			},
		},
		{
			what: "the flag beats the bare key",
			binds: []bindRow{
				{key: "flag:beta-map/ui_cust_comp.Geoloc", component: "ui_cust_comp.Geoloc.leaflet", rng: "^2.0.0"},
				{key: "ui_cust_comp.Geoloc", component: "ui_cust_comp.Geoloc", rng: "^1.0.0"},
			},
			roles: []string{"analyst"},
			flags: []string{"beta-map"},
			types: []string{"ui_cust_comp.Geoloc"},
			want: []wantHit{
				{
					typ:       "ui_cust_comp.Geoloc",
					key:       "flag:beta-map/ui_cust_comp.Geoloc",
					component: "ui_cust_comp.Geoloc.leaflet",
					version:   "2.0.0",
				},
			},
		},
		{
			what: "the bare key is the fallback, and the range picks the highest version",
			binds: []bindRow{
				{key: "flag:beta-map/ui_cust_comp.Geoloc", component: "ui_cust_comp.Geoloc.leaflet", rng: "^2.0.0"},
				{key: "ui_cust_comp.Geoloc", component: "ui_cust_comp.Geoloc", rng: "^1.0.0"},
			},
			user:  "nobody@wx.io",
			roles: []string{"admin"},
			flags: []string{"other-flag"},
			types: []string{"ui_cust_comp.Geoloc"},
			want: []wantHit{
				{
					typ:       "ui_cust_comp.Geoloc",
					key:       "ui_cust_comp.Geoloc",
					component: "ui_cust_comp.Geoloc",
					version:   "1.1.0",
				},
			},
		},
		{
			what: "inside a class the ask's own order decides: the first role wins",
			binds: []bindRow{
				{key: "role:analyst/ui_cust_comp.Geoloc", component: "ui_cust_comp.Geoloc.expert", rng: "*"},
				{key: "role:admin/ui_cust_comp.Geoloc", component: "ui_cust_comp.Geoloc.leaflet", rng: "*"},
			},
			roles: []string{"admin", "analyst"},
			types: []string{"ui_cust_comp.Geoloc"},
			want: []wantHit{
				{
					typ:       "ui_cust_comp.Geoloc",
					key:       "role:admin/ui_cust_comp.Geoloc",
					component: "ui_cust_comp.Geoloc.leaflet",
					version:   "2.0.0",
				},
			},
		},
		{
			what: "the same two roles the other way round give the other answer",
			binds: []bindRow{
				{key: "role:analyst/ui_cust_comp.Geoloc", component: "ui_cust_comp.Geoloc.expert", rng: "*"},
				{key: "role:admin/ui_cust_comp.Geoloc", component: "ui_cust_comp.Geoloc.leaflet", rng: "*"},
			},
			roles: []string{"analyst", "admin"},
			types: []string{"ui_cust_comp.Geoloc"},
			want: []wantHit{
				{
					typ:       "ui_cust_comp.Geoloc",
					key:       "role:analyst/ui_cust_comp.Geoloc",
					component: "ui_cust_comp.Geoloc.expert",
					version:   "1.0.0",
				},
			},
		},
		{
			// prd section 14.5's open question, settled the same way as
			// the roles: two flags on, and both bound, answers the
			// first flag in the ask's list. The page's order is the
			// page's to choose, and the registry invents none.
			what: "two flags are on, and both have a binding: the first in the ask wins",
			binds: []bindRow{
				{key: "flag:beta-map/ui_cust_comp.Geoloc", component: "ui_cust_comp.Geoloc.leaflet", rng: "*"},
				{key: "flag:expert-map/ui_cust_comp.Geoloc", component: "ui_cust_comp.Geoloc.expert", rng: "*"},
			},
			flags: []string{"expert-map", "beta-map"},
			types: []string{"ui_cust_comp.Geoloc"},
			want: []wantHit{
				{
					typ:       "ui_cust_comp.Geoloc",
					key:       "flag:expert-map/ui_cust_comp.Geoloc",
					component: "ui_cust_comp.Geoloc.expert",
					version:   "1.0.0",
				},
			},
		},
		{
			what:  "no binding at all is a legal answer, and not an error",
			binds: []bindRow{},
			user:  "dj@wx.io",
			roles: []string{"analyst"},
			flags: []string{"beta-map"},
			types: []string{"ui_cust_comp.Geoloc"},
			want:  []wantHit{},
		},
		{
			what: "a type with no binding is left out, and its neighbour is still answered",
			binds: []bindRow{
				{key: "ui_cust_comp.Geoloc", component: "ui_cust_comp.Geoloc", rng: "^1.0.0"},
			},
			types: []string{"ui_cust_comp.Address", "ui_cust_comp.Geoloc"},
			want: []wantHit{
				{
					typ:       "ui_cust_comp.Geoloc",
					key:       "ui_cust_comp.Geoloc",
					component: "ui_cust_comp.Geoloc",
					version:   "1.1.0",
				},
			},
		},
		{
			// The first binding ends the walk, so a binding whose range
			// names no published version answers no hit. It does not
			// fall on to the bare key: a reader bound to a version that
			// is not there gets the generic form, and not a component
			// somebody else was given.
			what: "a binding whose range matches no version answers no hit",
			binds: []bindRow{
				{key: "flag:beta-map/ui_cust_comp.Geoloc", component: "ui_cust_comp.Geoloc", rng: "^9.0.0"},
				{key: "ui_cust_comp.Geoloc", component: "ui_cust_comp.Geoloc", rng: "^1.0.0"},
			},
			flags: []string{"beta-map"},
			types: []string{"ui_cust_comp.Geoloc"},
			want:  []wantHit{},
		},
		{
			what: "a binding to a component that is not published answers no hit",
			binds: []bindRow{
				{key: "ui_cust_comp.Geoloc", component: "ui_cust_comp.Geoloc.nothing", rng: "*"},
			},
			types: []string{"ui_cust_comp.Geoloc"},
			want:  []wantHit{},
		},
		{
			what: "one ask, two types, two hits",
			binds: []bindRow{
				{key: "ui_cust_comp.Geoloc", component: "ui_cust_comp.Geoloc", rng: "^1.0.0"},
				{key: "ui_cust_comp.Address", component: "ui_cust_comp.Geoloc.expert", rng: "*"},
			},
			types: []string{"ui_cust_comp.Geoloc", "ui_cust_comp.Address"},
			want: []wantHit{
				{
					typ:       "ui_cust_comp.Geoloc",
					key:       "ui_cust_comp.Geoloc",
					component: "ui_cust_comp.Geoloc",
					version:   "1.1.0",
				},
				{
					typ:       "ui_cust_comp.Address",
					key:       "ui_cust_comp.Address",
					component: "ui_cust_comp.Geoloc.expert",
					version:   "1.0.0",
				},
			},
		},
		{
			what: "a binding on one type does not answer another type",
			binds: []bindRow{
				{key: "flag:beta-map/ui_cust_comp.Address", component: "ui_cust_comp.Geoloc.leaflet", rng: "*"},
			},
			flags: []string{"beta-map"},
			types: []string{"ui_cust_comp.Geoloc"},
			want:  []wantHit{},
		},
	}
	for _, c := range cases {
		t.Run(c.what, func(t *testing.T) {
			var (
				s   = resolveStore(t, c)
				got = s.Resolve(askOf(t, c))
			)
			if got.Base != "" {
				t.Errorf("Base is %q; the store does not know the URL it is served at", got.Base)
			}
			if len(got.Hits) != len(c.want) {
				t.Fatalf("the answer holds %d hits, want %d: %v", len(got.Hits), len(c.want), got.Hits)
			}
			for i, w := range c.want {
				var h = got.Hits[i]
				if keys.FormatTypeName(h.TypeName) != w.typ {
					t.Errorf("hit %d: the type is %s, want %s", i, keys.FormatTypeName(h.TypeName), w.typ)
				}
				if h.Key != w.key {
					t.Errorf("hit %d: the key is %s, want %s", i, h.Key, w.key)
				}
				if h.Component != w.component {
					t.Errorf("hit %d: the component is %s, want %s", i, h.Component, w.component)
				}
				if h.Version != w.version {
					t.Errorf("hit %d: the version is %s, want %s", i, h.Version, w.version)
				}
				if h.Manifest.Name != w.component || h.Manifest.Version != w.version {
					t.Errorf("hit %d: the manifest is %s %s", i, h.Manifest.Name, h.Manifest.Version)
				}
			}
		})
	}
}

// TestResolveTheDemosUpgrade is the demo of prd section 12.3, exactly
// as the two tasks build it, and it is the one case the page plays by
// hand.
//
//	task uireg:example       publishes 1.0.0 and binds the bare key
//	task uireg:example:beta  publishes 2.0.0 with --no-bind, then binds
//	                         flag:beta-map/ui_cust_comp.Geoloc to it
//
// The table above holds the rule — a flag beats the bare key — over a
// store with four versions in it. This holds the registry the demo
// really has: two components, one version each, and the two bindings
// those commands write. With the flag the answer is the flag's hit and
// the flag's key; without it, the bare one. **One tick each way, and
// nothing in the registry changes between them.**
func TestResolveTheDemosUpgrade(t *testing.T) {
	var (
		s    = openTemp(t)
		bare keys.Key
		flag keys.Key
		err  error
	)
	put(t, s, "ui_cust_comp.Geoloc", "1.0.0", "the svg map")
	put(t, s, "ui_cust_comp.Geoloc.leaflet", "2.0.0", "the tiled map")
	if bare, err = keys.Parse("ui_cust_comp.Geoloc"); err != nil {
		t.Fatalf("keys.Parse: %v", err)
	}
	if flag, err = keys.Parse("flag:beta-map/ui_cust_comp.Geoloc"); err != nil {
		t.Fatalf("keys.Parse: %v", err)
	}
	// The ranges the two commands write: `publish` binds `^<major>.0.0`
	// for every type in renders, and the beta bind names the same form.
	if err = s.Bind(BindingOf(bare, "ui_cust_comp.Geoloc", "^1.0.0")); err != nil {
		t.Fatalf("Bind the bare key: %v", err)
	}
	if err = s.Bind(BindingOf(flag, "ui_cust_comp.Geoloc.leaflet", "^2.0.0")); err != nil {
		t.Fatalf("Bind the flag key: %v", err)
	}

	var cases = []struct {
		what      string
		flags     []string
		key       string
		component string
		version   string
	}{
		{
			what:      "beta-map is ticked, so the flag's key answers",
			flags:     []string{"beta-map"},
			key:       "flag:beta-map/ui_cust_comp.Geoloc",
			component: "ui_cust_comp.Geoloc.leaflet",
			version:   "2.0.0",
		},
		{
			what:      "beta-map is unticked, so the bare key answers",
			flags:     []string{},
			key:       "ui_cust_comp.Geoloc",
			component: "ui_cust_comp.Geoloc",
			version:   "1.0.0",
		},
		{
			what:      "another flag is on, and it has no binding, so the bare key answers",
			flags:     []string{"some-other-flag"},
			key:       "ui_cust_comp.Geoloc",
			component: "ui_cust_comp.Geoloc",
			version:   "1.0.0",
		},
	}
	for _, c := range cases {
		t.Run(c.what, func(t *testing.T) {
			var got = s.Resolve(askOf(t, resolveCase{
				flags: c.flags,
				types: []string{"ui_cust_comp.Geoloc"},
			}))
			if len(got.Hits) != 1 {
				t.Fatalf("the answer holds %d hits, want 1: %v", len(got.Hits), got.Hits)
			}
			var h = got.Hits[0]
			if keys.FormatTypeName(h.TypeName) != "ui_cust_comp.Geoloc" {
				t.Errorf("the type is %s", keys.FormatTypeName(h.TypeName))
			}
			if h.Key != c.key {
				t.Errorf("the key is %s, want %s", h.Key, c.key)
			}
			if h.Component != c.component || h.Version != c.version {
				t.Errorf("the hit is %s %s, want %s %s", h.Component, h.Version, c.component, c.version)
			}
			// The page shows the manifest's own numbers, so they are the
			// hit's and not a second read.
			if h.Manifest.Name != c.component || h.Manifest.Version != c.version {
				t.Errorf("the manifest is %s %s", h.Manifest.Name, h.Manifest.Version)
			}
		})
	}
}

// TestBindReplacesOneKey is the binding table's one rule: a key has
// one binding, and a second bind of the same key replaces the first in
// its place.
func TestBindReplacesOneKey(t *testing.T) {
	var (
		s   = openTemp(t)
		k   keys.Key
		bs  []uireg.Binding
		s2  *Store
		err error
	)
	put(t, s, "ui_cust_comp.Geoloc", "1.0.0", "the svg map")
	put(t, s, "ui_cust_comp.Geoloc.leaflet", "2.0.0", "the tiled map")
	if k, err = keys.Parse("ui_cust_comp.Geoloc"); err != nil {
		t.Fatalf("keys.Parse: %v", err)
	}
	if err = s.Bind(BindingOf(k, "ui_cust_comp.Geoloc", "^1.0.0")); err != nil {
		t.Fatalf("Bind: %v", err)
	}
	if err = s.Bind(BindingOf(k, "ui_cust_comp.Geoloc.leaflet", "^2.0.0")); err != nil {
		t.Fatalf("Bind again: %v", err)
	}
	if bs = s.Bindings(); len(bs) != 1 {
		t.Fatalf("the table holds %d bindings, want 1", len(bs))
	}
	if bs[0].Component != "ui_cust_comp.Geoloc.leaflet" {
		t.Errorf("the binding points at %s", bs[0].Component)
	}
	// bindings.json is the whole state: a second Open reads the same
	// table.
	if s2, err = Open(s.Root()); err != nil {
		t.Fatalf("Open again: %v", err)
	}
	if bs = s2.Bindings(); len(bs) != 1 || bs[0].Component != "ui_cust_comp.Geoloc.leaflet" {
		t.Errorf("after a second Open the table is %v", bs)
	}
	if KeyOf(bs[0]) != k {
		t.Errorf("the binding's key reads back as %s, want %s", KeyOf(bs[0]).String(), k.String())
	}
}

// TestUnbind removes one key and leaves the rest.
func TestUnbind(t *testing.T) {
	var (
		s    = openTemp(t)
		bare keys.Key
		flag keys.Key
		hit  bool
		err  error
	)
	put(t, s, "ui_cust_comp.Geoloc", "1.0.0", "the svg map")
	if bare, err = keys.Parse("ui_cust_comp.Geoloc"); err != nil {
		t.Fatalf("keys.Parse: %v", err)
	}
	if flag, err = keys.Parse("flag:beta-map/ui_cust_comp.Geoloc"); err != nil {
		t.Fatalf("keys.Parse: %v", err)
	}
	if err = s.Bind(BindingOf(bare, "ui_cust_comp.Geoloc", "*")); err != nil {
		t.Fatalf("Bind: %v", err)
	}
	if err = s.Bind(BindingOf(flag, "ui_cust_comp.Geoloc", "*")); err != nil {
		t.Fatalf("Bind: %v", err)
	}
	if hit, err = s.Unbind(flag); err != nil || !hit {
		t.Fatalf("Unbind: hit=%v err=%v", hit, err)
	}
	if hit, err = s.Unbind(flag); err != nil || hit {
		t.Errorf("the second Unbind: hit=%v err=%v", hit, err)
	}
	if len(s.Bindings()) != 1 || KeyOf(s.Bindings()[0]) != bare {
		t.Errorf("the table is %v", s.Bindings())
	}
}

// TestBindRefusals holds the bindings the store does not write. Each
// one would read back as something else, or name a path, or name a
// range no resolution can read.
func TestBindRefusals(t *testing.T) {
	var cases = []struct {
		what    string
		binding uireg.Binding
	}{
		{
			what: "a component name with a path separator",
			binding: uireg.MakeAll_Binding(
				uireg.Make_Selector_everyone(),
				uireg.MakeAll_TypeName("ui_cust_comp", "Geoloc"),
				"../escape",
				"*",
			),
		},
		{
			what: "a range the store cannot read",
			binding: uireg.MakeAll_Binding(
				uireg.Make_Selector_everyone(),
				uireg.MakeAll_TypeName("ui_cust_comp", "Geoloc"),
				"ui_cust_comp.Geoloc",
				">=1.0.0",
			),
		},
		{
			what: "a selector value with a path separator",
			binding: uireg.MakeAll_Binding(
				uireg.Make_Selector_flag("beta/map"),
				uireg.MakeAll_TypeName("ui_cust_comp", "Geoloc"),
				"ui_cust_comp.Geoloc",
				"*",
			),
		},
		{
			what: "a selector value with a second selector in it",
			binding: uireg.MakeAll_Binding(
				uireg.Make_Selector_flag("beta:map"),
				uireg.MakeAll_TypeName("ui_cust_comp", "Geoloc"),
				"ui_cust_comp.Geoloc",
				"*",
			),
		},
		{
			what: "a type with no module",
			binding: uireg.MakeAll_Binding(
				uireg.Make_Selector_everyone(),
				uireg.MakeAll_TypeName("", "Geoloc"),
				"ui_cust_comp.Geoloc",
				"*",
			),
		},
	}
	for _, c := range cases {
		t.Run(c.what, func(t *testing.T) {
			var (
				s   = openTemp(t)
				err error
			)
			if err = s.Bind(c.binding); err == nil {
				t.Fatal("the bind was accepted")
			}
			if len(s.Bindings()) != 0 {
				t.Errorf("the refused bind left %v in the table", s.Bindings())
			}
		})
	}
}

// TestCandidatesOrder is the key order of prd section 4, written out:
// the user, then each role in the ask's order, then each flag in the
// ask's order, then the bare key.
func TestCandidatesOrder(t *testing.T) {
	var (
		tn   uireg.TypeName
		got  []string
		want = []string{
			"user:dj@wx.io/ui_cust_comp.Geoloc",
			"role:admin/ui_cust_comp.Geoloc",
			"role:analyst/ui_cust_comp.Geoloc",
			"flag:beta-map/ui_cust_comp.Geoloc",
			"flag:expert-map/ui_cust_comp.Geoloc",
			"ui_cust_comp.Geoloc",
		}
		err error
	)
	if tn, err = keys.ParseTypeName("ui_cust_comp.Geoloc"); err != nil {
		t.Fatalf("keys.ParseTypeName: %v", err)
	}
	for _, k := range candidates(uireg.MakeAll_Ask(
		[]uireg.TypeName{tn},
		types.Make_Maybe_just("dj@wx.io"),
		[]string{"admin", "analyst"},
		[]string{"beta-map", "expert-map"},
	), tn) {
		got = append(got, k.String())
	}
	if len(got) != len(want) {
		t.Fatalf("the candidates are %v, want %v", got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("candidate %d: got %s, want %s", i, got[i], want[i])
		}
	}
}
