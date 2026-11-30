package registry

import (
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/wxio/uireg/registry/adl/uireg"
)

// Entry is one store in a resolver's order: the store, and the name
// the index carries for the versions it holds. The name travels on
// the index alone; the wire of the protocol does not carry it.
type Entry struct {
	Name  string
	Store Store
}

// Resolver is a [Store] over an ordered list of stores
// (docs/features/005-embeddable-library prd section 3). Per type, the
// first store that answers a hit wins, and the walk ends for that
// type. The store order outranks the key order: the key order of
// package keys holds within one store, where each store's own Resolve
// applies it.
//
// A store that errors is skipped, apart. [Resolver.ResolveApart] and
// [Resolver.IndexApart] answer the hits and the errors as two lists,
// so a down store hides no other store's answer, and is not hidden
// either. The [Store] methods answer the same hits, with the errors
// joined; the hits are good even when the error is not nil.
type Resolver struct {
	entries []Entry
}

// Resolver is a [Store]. It is not a [Writer]: a write names one
// store, and the host calls that store itself.
var _ Store = (*Resolver)(nil)

// NewResolver is a resolver over the stores given, first store first.
func NewResolver(entries ...Entry) *Resolver {
	return &Resolver{
		entries: entries,
	}
}

// ResolveApart answers one Ask over the order: the hits, and the
// errors, apart. Each store is asked once, and only for the types
// that still miss, so a later store is not asked for what an earlier
// store answered.
func (r *Resolver) ResolveApart(ask uireg.Ask) (uireg.Answer, []error) {
	var (
		found = map[uireg.TypeName]uireg.Hit{}
		hits  = []uireg.Hit{}
		errs  []error
	)
	for _, e := range r.entries {
		var (
			sub = ask
			ans uireg.Answer
			err error
		)
		sub.Types = missingTypes(ask.Types, found)
		if len(sub.Types) == 0 {
			break
		}
		if ans, err = e.Store.Resolve(sub); err != nil {
			errs = append(errs, fmt.Errorf("the store %q: %w", e.Name, err))
			continue
		}
		for _, h := range ans.Hits {
			if _, held := found[h.TypeName]; !held {
				found[h.TypeName] = h
			}
		}
	}
	// The hits go out in the ask's own order, as [Resolve] writes them.
	for _, t := range ask.Types {
		var h, ok = found[t]
		if ok {
			hits = append(hits, h)
		}
	}
	return uireg.MakeAll_Answer("", hits), errs
}

// missingTypes is the types with no hit yet, in the ask's own order.
func missingTypes(all []uireg.TypeName, found map[uireg.TypeName]uireg.Hit) []uireg.TypeName {
	var out = make([]uireg.TypeName, 0, len(all))
	for _, t := range all {
		if _, ok := found[t]; !ok {
			out = append(out, t)
		}
	}
	return out
}

// Resolve satisfies [Store]: the hits of [Resolver.ResolveApart],
// with the errors joined. The hits are good even when the error is
// not nil; a caller that wants the two apart calls ResolveApart, as
// the HTTP adapter does.
func (r *Resolver) Resolve(ask uireg.Ask) (uireg.Answer, error) {
	var ans, errs = r.ResolveApart(ask)
	return ans, errors.Join(errs...)
}

// IndexApart is the merged index, and the errors, apart. Each version
// entry carries the name of the store that holds it, in
// [Component.Stores]. One name and version held by two stores appears
// twice: the duplicate is a configuration defect, and the index is
// where it shows (prd section 3).
func (r *Resolver) IndexApart() ([]Component, []error) {
	var (
		at   = map[string]int{}
		out  = []Component{}
		errs []error
	)
	for _, e := range r.entries {
		var (
			comps []Component
			err   error
		)
		if comps, err = e.Store.Index(); err != nil {
			errs = append(errs, fmt.Errorf("the store %q: %w", e.Name, err))
			continue
		}
		for _, c := range comps {
			var i, ok = at[c.Name]
			if !ok {
				i = len(out)
				at[c.Name] = i
				out = append(out, Component{
					Name:     c.Name,
					Versions: []string{},
					Stores:   []string{},
				})
			}
			for _, v := range c.Versions {
				out[i].Versions = append(out[i].Versions, v)
				out[i].Stores = append(out[i].Stores, e.Name)
			}
		}
	}
	slices.SortFunc(out, func(a, b Component) int {
		return strings.Compare(a.Name, b.Name)
	})
	return out, errs
}

// Index satisfies [Store]: the merged index, with the errors joined.
// The index is good even when the error is not nil.
func (r *Resolver) Index() ([]Component, error) {
	var comps, errs = r.IndexApart()
	return comps, errors.Join(errs...)
}

// BindingsApart is every store's table, in the order of the stores,
// and the errors, apart. A store that errors is skipped, so a down
// store hides no other store's bindings.
func (r *Resolver) BindingsApart() ([]uireg.Binding, []error) {
	var (
		out  = []uireg.Binding{}
		errs []error
	)
	for _, e := range r.entries {
		var (
			bs  []uireg.Binding
			err error
		)
		if bs, err = e.Store.Bindings(); err != nil {
			errs = append(errs, fmt.Errorf("the store %q: %w", e.Name, err))
			continue
		}
		out = append(out, bs...)
	}
	return out, errs
}

// Bindings satisfies [Store]: the table of [Resolver.BindingsApart],
// with the errors joined. The list is good even when the error is not
// nil.
func (r *Resolver) Bindings() ([]uireg.Binding, error) {
	var bs, errs = r.BindingsApart()
	return bs, errors.Join(errs...)
}

// Manifest is the first store's manifest, in the order: the first
// store that holds the name and the version answers. A store that
// errors is skipped; with no holder the errors come joined, or the
// answer is [ErrNotFound] when there were none.
func (r *Resolver) Manifest(name, version string) (uireg.Manifest, error) {
	var (
		m    uireg.Manifest
		errs []error
	)
	for _, e := range r.entries {
		var err error
		if m, err = e.Store.Manifest(name, version); err == nil {
			return m, nil
		}
		if !errors.Is(err, ErrNotFound) {
			errs = append(errs, fmt.Errorf("the store %q: %w", e.Name, err))
		}
	}
	if len(errs) > 0 {
		return uireg.Manifest{}, errors.Join(errs...)
	}
	return uireg.Manifest{}, fmt.Errorf("%w: %s %s", ErrNotFound, name, version)
}

// Member walks the same order as [Resolver.Manifest]: the first store
// that holds the version answers, so the member route and the
// manifest name one store (prd section 3). A version the first holder
// has without the member is a miss, not a fall-through: bytes from a
// second store would not match the holder's manifest.
func (r *Resolver) Member(name, version, path string) ([]byte, error) {
	var errs []error
	for _, e := range r.entries {
		var err error
		if _, err = e.Store.Manifest(name, version); err == nil {
			return e.Store.Member(name, version, path)
		}
		if !errors.Is(err, ErrNotFound) {
			errs = append(errs, fmt.Errorf("the store %q: %w", e.Name, err))
		}
	}
	if len(errs) > 0 {
		return nil, errors.Join(errs...)
	}
	return nil, fmt.Errorf("%w: %s %s", ErrNotFound, name, version)
}
