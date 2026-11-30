// Package upstream is the upstream store of
// docs/features/005-embeddable-library prd section 5: a read-only
// [registry.Store] over another instance's /v1/ routes, through
// [client.Client].
//
// It is its own package, under go/registry, because the client imports
// the registry for the shared value rules, so the registry cannot
// import the client back. The store composes as one [registry.Entry]
// of a [registry.Resolver]; `uireg serve --upstream` is the first
// assembly that does.
package upstream

import (
	"errors"
	"fmt"
	"net/http"

	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/client"
	"github.com/wxio/uireg/registry"
)

// Store reads another registry over its /v1/ routes. It is a
// [registry.Store] and not a [registry.Writer]: no publish and no
// bind crosses to an upstream, and the compiler holds the line.
//
// [Store.Member] answers bytes only after their digest matches the
// manifest's line. That is the check the page's loader does; here an
// embedded host gets it with no page.
//
// There is no cache, on purpose. A member cache is safe to add later:
// a version is immutable, so the bytes under one name, version and
// path never change, and a kept copy cannot go stale. The bindings
// and the index must never be cached: a binding is mutable, so a kept
// table keeps answering a component the upstream moved away from.
//
// A down upstream answers errors, bounded by the client's timeout. A
// [registry.Resolver] takes the errors apart (prd section 3), so a
// down upstream hides no other store's hit.
type Store struct {
	c *client.Client
}

// Store is a [registry.Store] and nothing more.
var _ registry.Store = (*Store)(nil)

// New is the store over one client. client.New(url, ca) makes one.
func New(c *client.Client) *Store {
	return &Store{
		c: c,
	}
}

// URL is the upstream this store reads, for a log line.
func (s *Store) URL() string {
	return s.c.URL()
}

// Index reads GET /v1/index.json, uncached: a publish upstream must
// show at the next read.
func (s *Store) Index() ([]registry.Component, error) {
	return s.c.Index()
}

// Bindings reads GET /v1/bindings.json, uncached: a binding is
// mutable.
func (s *Store) Bindings() ([]uireg.Binding, error) {
	return s.c.Bindings()
}

// Resolve forwards the Ask whole, over POST /v1/resolve. The answer's
// base is cleared: a store answers hits with no base ([registry.Store]),
// and the upstream's base names the upstream, not the adapter that
// serves this store.
func (s *Store) Resolve(ask uireg.Ask) (uireg.Answer, error) {
	var (
		ans uireg.Answer
		err error
	)
	if ans, err = s.c.Resolve(ask); err != nil {
		return uireg.Answer{}, err
	}
	ans.Base = ""
	return ans, nil
}

// Manifest reads one version's manifest.json, on the member route. An
// upstream 404 answers [registry.ErrNotFound], so a resolver walks on
// to its next store, and the adapter answers 404, not 500.
func (s *Store) Manifest(name, version string) (uireg.Manifest, error) {
	var (
		m   uireg.Manifest
		err error
	)
	if m, _, err = s.c.Manifest(name, version); err != nil {
		return uireg.Manifest{}, notFound(err)
	}
	return m, nil
}

// Member reads one member, the digest checked first (prd section 5):
// the manifest is fetched, the path is looked up in it, and the bytes
// are refused unless they hash to the manifest's line and are its
// size — [client.Client.Member] holds that check. A path the manifest
// does not name is [registry.ErrNotFound], and no fetch leaves for it.
func (s *Store) Member(name, version, path string) ([]byte, error) {
	var (
		m    uireg.Manifest
		data []byte
		err  error
	)
	if m, err = s.Manifest(name, version); err != nil {
		return nil, err
	}
	for _, ref := range registry.Members(m) {
		if ref.Path != path {
			continue
		}
		if data, err = s.c.Member(name, version, ref); err != nil {
			return nil, notFound(err)
		}
		return data, nil
	}
	return nil, fmt.Errorf(
		"%w: %s %s holds no member %q", registry.ErrNotFound, name, version, path,
	)
}

// notFound maps the upstream's 404 to [registry.ErrNotFound], with
// the upstream's own sentence kept. Every other error passes through:
// a down upstream is an error apart, not a miss.
func notFound(err error) error {
	var se *client.StatusError
	if errors.As(err, &se) && se.Status == http.StatusNotFound {
		return fmt.Errorf("%w: %w", registry.ErrNotFound, err)
	}
	return err
}
