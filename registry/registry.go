// Package registry is the registry as a library:
// docs/features/005-embeddable-library prd section 1.
//
// It holds the two interfaces every store answers, the resolution
// rule, and the shared value rules of the protocol. A store holds
// versions, which never change, and bindings, which do. The disk tree
// of package store is the database store; the other stores of the PRD
// stand where it stands, behind [Store] and [Writer].
//
// The package speaks no HTTP and knows no URL. The HTTP adapter is
// package server, and `uireg serve` is one assembly of both.
package registry

import (
	"errors"
	"fmt"

	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/keys"
)

// ErrNotFound is the error of a component, a version or a member a
// store does not hold. The HTTP adapter answers it with 404.
var ErrNotFound = errors.New("the registry does not hold it")

// Component is one entry of the index: a name, and its versions,
// lowest first.
//
// Stores names the store that holds each version: Stores[i] holds
// Versions[i]. A [Resolver] fills it in with its entries' names; a
// single store leaves it empty, and an index that predates the field
// reads the same way — a reader shows a blank store then. The name
// travels on the index alone, never on the wire of the protocol (prd
// section 3).
type Component struct {
	Name     string   `json:"name"`
	Versions []string `json:"versions"`
	Stores   []string `json:"stores,omitempty"`
}

// Store is the read side every store answers. The reads return
// errors because a store may cross the network (prd section 5).
type Store interface {
	// Index is every component and its versions, by name.
	Index() ([]Component, error)
	// Bindings is every binding, in the store's own order.
	Bindings() ([]uireg.Binding, error)
	// Manifest is the manifest of one version.
	Manifest(name, version string) (uireg.Manifest, error)
	// Member is the bytes of one member of one version.
	Member(name, version, path string) ([]byte, error)
	// Resolve answers one Ask. Answer.base stays empty: a store does
	// not know the URL it is served at, so the adapter fills it in.
	Resolve(ask uireg.Ask) (uireg.Answer, error)
}

// Writer is the write side only some stores have. A read-only store
// does not implement it, so a publish to one is refused by the
// compiler, not at run time.
type Writer interface {
	// Publish writes one version: the manifest, and the members the
	// manifest names. A second publish of a name and a version is a
	// [DuplicateError].
	Publish(m uireg.Manifest, files map[string][]byte) error
	// Bind points one key at a component and a version range. A key
	// has one binding: a second bind of the same key replaces it.
	Bind(b uireg.Binding) error
	// Unbind removes the binding of one key. It answers whether it
	// removed one.
	Unbind(k keys.Key) (bool, error)
}

// DuplicateError says that the name and the version are published
// already. A version is published once, and the refusal names the hash
// the registry holds, so the publisher can see whether they are
// republishing the same bytes. The HTTP adapter answers it with 409.
type DuplicateError struct {
	Name    string
	Version string
	// Sha256 is the stored version's jsModule hash. Every package has
	// that member, so it is the one hash a refusal can always name.
	Sha256 string
}

// Error writes the refusal, with the hash the store holds.
func (e *DuplicateError) Error() string {
	return fmt.Sprintf(
		"%s %s is published already, with jsModule %s; a version is published once",
		e.Name, e.Version, e.Sha256,
	)
}
