package registry

import (
	"testing"

	"github.com/adl-lang/adl-go/adl/sys/types"

	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/keys"
)

// TestCandidatesOrder is the key order of package keys, written out:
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
