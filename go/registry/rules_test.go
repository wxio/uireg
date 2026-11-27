package registry

import "testing"

// TestCheckName holds the name pattern. The name is a directory in
// the database store, so a name that holds a path separator is
// refused before it becomes a path.
func TestCheckName(t *testing.T) {
	var cases = []struct {
		name string
		ok   bool
	}{
		{name: "ui_cust_comp.Geoloc", ok: true},
		{name: "ui_cust_comp.Geoloc.leaflet", ok: true},
		{name: "_private.Thing", ok: true},
		{name: "ui_cust_comp", ok: true},
		{name: "ui_cust_comp.Geoloc_2", ok: true},
		{name: "", ok: false},
		{name: "Geoloc", ok: false},
		{name: "ui_cust_comp/Geoloc", ok: false},
		{name: "../escape", ok: false},
		{name: "ui_cust_comp..Geoloc", ok: false},
		{name: ".Geoloc", ok: false},
		{name: "ui_cust_comp.", ok: false},
		{name: "ui cust comp.Geoloc", ok: false},
		{name: "2geoloc", ok: false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			var err = CheckName(c.name)
			if c.ok && err != nil {
				t.Errorf("CheckName(%q): %v", c.name, err)
			}
			if !c.ok && err == nil {
				t.Errorf("CheckName(%q): accepted", c.name)
			}
		})
	}
}
