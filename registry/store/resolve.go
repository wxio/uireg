package store

import (
	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry"
)

// Resolve answers one Ask through [registry.Resolve], the resolution
// rule written once for every store, over this store's bindings and
// versions.
//
// The disk store resolves in memory, so the error is always nil; it
// is in the signature because a store may cross the network.
func (s *Store) Resolve(ask uireg.Ask) (uireg.Answer, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return registry.Resolve(ask, s.bindings, s.manifestsLocked), nil
}

// manifestsLocked is the [registry.VersionsOf] of this store: one
// component's manifests, by version. The caller holds the read lock.
func (s *Store) manifestsLocked(name string) map[string]uireg.Manifest {
	var out = make(map[string]uireg.Manifest, len(s.comps[name]))
	for text, v := range s.comps[name] {
		out[text] = v.Manifest
	}
	return out
}
