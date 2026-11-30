package registry

import (
	"fmt"

	"github.com/wxio/uireg/registry/adl/uireg"
)

// CheckMembers is the digest verifier, written once for every store.
//
// It holds that files is the members the manifest names, exactly:
// every member is there, hashes to the manifest's digest by
// [HashBytes], and is the manifest's size; and files holds nothing the
// manifest does not name. `manifest.json` in files is stepped over —
// it is the manifest itself, and a manifest cannot name its own hash.
//
// Every refusal names the member. The caller adds its own context: the
// embed's directory, the seed's component, or the archive an Add read.
func CheckMembers(m uireg.Manifest, files map[string][]byte) error {
	var (
		named = map[string]bool{}
		data  []byte
		ok    bool
	)
	for _, r := range Members(m) {
		if r.Path == "" {
			return fmt.Errorf("a member of the manifest has an empty path")
		}
		if data, ok = files[r.Path]; !ok {
			return fmt.Errorf(
				"the manifest names %s, which the package does not hold", r.Path,
			)
		}
		if got := HashBytes(data); got != r.Sha256 {
			return fmt.Errorf(
				"the member %q hashes to %s, and the manifest says %s",
				r.Path, got, r.Sha256,
			)
		}
		if uint64(len(data)) != r.Size {
			return fmt.Errorf(
				"the member %q is %d bytes, and the manifest says %d",
				r.Path, len(data), r.Size,
			)
		}
		named[r.Path] = true
	}
	for member := range files {
		if member == manifestMember {
			continue
		}
		if !named[member] {
			return fmt.Errorf(
				"the member %q is in the package and not in the manifest", member,
			)
		}
	}
	return nil
}
