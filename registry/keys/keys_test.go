package keys_test

import (
	"testing"

	"github.com/wxio/uireg/registry/keys"
)

// TestParseRoundTrip reads every written form of prd section 4 and
// prints it again. The printed text must equal the input, so the two
// halves of the package cannot drift apart.
func TestParseRoundTrip(t *testing.T) {
	var cases = []struct {
		key    string
		class  keys.Class
		value  string
		module string
		name   string
	}{
		{
			key:    "ui_cust_comp.Geoloc",
			class:  keys.ClassEveryone,
			value:  "",
			module: "ui_cust_comp",
			name:   "Geoloc",
		},
		{
			key:    "flag:beta-map/ui_cust_comp.Geoloc",
			class:  keys.ClassFlag,
			value:  "beta-map",
			module: "ui_cust_comp",
			name:   "Geoloc",
		},
		{
			key:    "role:analyst/ui_cust_comp.Geoloc",
			class:  keys.ClassRole,
			value:  "analyst",
			module: "ui_cust_comp",
			name:   "Geoloc",
		},
		{
			key:    "user:dj@wx.io/ui_cust_comp.Geoloc",
			class:  keys.ClassUser,
			value:  "dj@wx.io",
			module: "ui_cust_comp",
			name:   "Geoloc",
		},
		{
			// A module with dots of its own, as sys.types has.
			key:    "role:analyst/common.ui.CustomRenderer",
			class:  keys.ClassRole,
			value:  "analyst",
			module: "common.ui",
			name:   "CustomRenderer",
		},
		{
			// Digits and underscores, after the first rune.
			key:    "flag:beta_map2/ui_cust_comp.Geoloc_2",
			class:  keys.ClassFlag,
			value:  "beta_map2",
			module: "ui_cust_comp",
			name:   "Geoloc_2",
		},
		{
			key:    "_private.Thing",
			class:  keys.ClassEveryone,
			value:  "",
			module: "_private",
			name:   "Thing",
		},
	}
	for _, c := range cases {
		t.Run(c.key, func(t *testing.T) {
			var (
				got keys.Key
				err error
			)
			if got, err = keys.Parse(c.key); err != nil {
				t.Fatalf("Parse(%q): %v", c.key, err)
			}
			if got.Class != c.class {
				t.Errorf("class: got %v, want %v", got.Class, c.class)
			}
			if got.Value != c.value {
				t.Errorf("value: got %q, want %q", got.Value, c.value)
			}
			if got.Type.ModuleName != c.module {
				t.Errorf("module: got %q, want %q", got.Type.ModuleName, c.module)
			}
			if got.Type.Name != c.name {
				t.Errorf("name: got %q, want %q", got.Type.Name, c.name)
			}
			if got.String() != c.key {
				t.Errorf("String: got %q, want %q", got.String(), c.key)
			}
		})
	}
}

// TestParseRefusals holds one case per malformed key. The plan's
// phase 1 names the four kinds: two selectors, an unknown selector,
// an empty part, and a / in the type part.
func TestParseRefusals(t *testing.T) {
	var cases = []struct {
		what string
		key  string
	}{
		{
			what: "two selectors",
			key:  "user:dj@wx.io/flag:beta-map",
		},
		{
			what: "two selectors, each with its own separator",
			key:  "flag:beta-map/role:analyst/ui_cust_comp.Geoloc",
		},
		{
			what: "two selectors in one part",
			key:  "user:dj@wx.io:role:analyst/ui_cust_comp.Geoloc",
		},
		{
			what: "an unknown selector",
			key:  "group:admin/ui_cust_comp.Geoloc",
		},
		{
			what: "a selector with no class",
			key:  "beta-map/ui_cust_comp.Geoloc",
		},
		{
			what: "a selector with no type",
			key:  "flag:beta-map",
		},
		{
			what: "an empty key",
			key:  "",
		},
		{
			what: "an empty selector value",
			key:  "flag:/ui_cust_comp.Geoloc",
		},
		{
			what: "an empty type",
			key:  "flag:beta-map/",
		},
		{
			what: "an empty declaration",
			key:  "ui_cust_comp.",
		},
		{
			what: "an empty module",
			key:  ".Geoloc",
		},
		{
			what: "an empty module part",
			key:  "common..Widget",
		},
		{
			what: "a / in the type part",
			key:  "flag:beta-map/ui_cust_comp/Geoloc",
		},
		{
			what: "a / in a bare type",
			key:  "ui_cust_comp/Geoloc",
		},
		{
			what: "a type with no module",
			key:  "Geoloc",
		},
		{
			what: "a declaration that starts with a digit",
			key:  "ui_cust_comp.2Geoloc",
		},
	}
	for _, c := range cases {
		t.Run(c.what, func(t *testing.T) {
			var (
				got keys.Key
				err error
			)
			if got, err = keys.Parse(c.key); err == nil {
				t.Fatalf("Parse(%q): no error, got %v", c.key, got)
			}
		})
	}
}

// TestOrder holds the class order of prd section 4. The store walks
// Order, so a change to it changes which binding wins.
func TestOrder(t *testing.T) {
	var want = []string{"user", "role", "flag", "everyone"}
	if len(keys.Order) != len(want) {
		t.Fatalf("Order has %d classes, want %d", len(keys.Order), len(want))
	}
	for i, w := range want {
		if keys.Order[i].String() != w {
			t.Errorf("Order[%d]: got %q, want %q", i, keys.Order[i].String(), w)
		}
		if int(keys.Order[i]) != i {
			t.Errorf("Order[%d]: the Class value is %d, want %d", i, int(keys.Order[i]), i)
		}
	}
}

// TestBare makes the fallback key a publish writes.
func TestBare(t *testing.T) {
	var (
		k   keys.Key
		err error
	)
	if k, err = keys.Parse("flag:beta-map/ui_cust_comp.Geoloc"); err != nil {
		t.Fatalf("Parse: %v", err)
	}
	if keys.Bare(k.Type).String() != "ui_cust_comp.Geoloc" {
		t.Errorf("Bare: got %q, want %q", keys.Bare(k.Type).String(), "ui_cust_comp.Geoloc")
	}
}
