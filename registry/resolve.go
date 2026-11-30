package registry

import (
	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/keys"
)

// VersionsOf answers the versions one component has: the manifest of
// each, keyed by the written version. A component the store does not
// hold answers an empty map, or nil.
type VersionsOf func(component string) map[string]uireg.Manifest

// Resolve is the resolution rule, written once: for each type the ask
// names, the first binding in the class order of package keys.
//
// The order is `user:`, then each role, then each flag, then the bare
// key. Inside a class the ask's own list is the priority, so the
// first role that has a binding wins and the answer is reproducible
// from the request alone. The rule invents no order.
//
// A type with no binding is left out of the answer. No binding at all
// is a legal answer, and the page then draws the type the generic way;
// a miss is not an error, so Resolve returns none.
//
// Answer.base is empty. A store does not know the URL it is served
// at, so the HTTP adapter fills the field in before it encodes the
// answer.
//
// Every local store answers its own Resolve through this function,
// over its bindings and its versions. The upstream store is the one
// that answers remotely, which is why Resolve is on the [Store]
// interface and not only here.
func Resolve(ask uireg.Ask, bindings []uireg.Binding, versions VersionsOf) uireg.Answer {
	var (
		hits = []uireg.Hit{}
		hit  uireg.Hit
		ok   bool
	)
	for _, t := range ask.Types {
		if hit, ok = resolveOne(ask, t, bindings, versions); ok {
			hits = append(hits, hit)
		}
	}
	return uireg.MakeAll_Answer("", hits)
}

// resolveOne walks the candidate keys of one type and takes the first
// that has a binding.
//
// **The first binding ends the walk.** The registry takes the first
// key that has a binding, so a binding whose range matches no
// published version answers no hit, and the walk does not fall on to
// a less specific key. A reader who is bound to a version that is not
// there gets the generic form, and not another reader's component.
// The runner-up — treat such a binding as absent and carry on down the
// classes — hides the publishing mistake instead.
func resolveOne(
	ask uireg.Ask,
	t uireg.TypeName,
	bindings []uireg.Binding,
	versions VersionsOf,
) (uireg.Hit, bool) {
	var (
		out  uireg.Hit
		b    uireg.Binding
		held map[string]uireg.Manifest
		text string
		ok   bool
	)
	for _, k := range candidates(ask, t) {
		if b, ok = bindingFor(bindings, k); !ok {
			continue
		}
		held = versions(b.Component)
		if text, ok = latestIn(held, b.VersionRange); !ok {
			return out, false
		}
		return uireg.MakeAll_Hit(
			t,
			k.String(),
			b.Component,
			text,
			held[text],
		), true
	}
	return out, false
}

// latestIn is the highest version in the map that the range matches.
// A range the rule cannot read matches nothing: the bind checks a
// range, so such a binding did not come through a store's own write.
func latestIn(held map[string]uireg.Manifest, rng string) (string, bool) {
	var (
		texts = make([]string, 0, len(held))
		best  string
		ok    bool
		err   error
	)
	for text := range held {
		texts = append(texts, text)
	}
	if best, ok, err = LatestMatch(texts, rng); err != nil {
		return "", false
	}
	return best, ok
}

// candidates is the key order of package keys for one type. It walks
// keys.Order, so the class order has one home — package keys — and a
// change there changes the resolution here.
func candidates(ask uireg.Ask, t uireg.TypeName) []keys.Key {
	var (
		out  = make([]keys.Key, 0, 2+len(ask.Roles)+len(ask.Flags))
		user string
		ok   bool
	)
	for _, class := range keys.Order {
		switch class {
		case keys.ClassUser:
			if user, ok = ask.User.Cast_just(); ok && user != "" {
				out = append(out, keys.Key{
					Class: keys.ClassUser,
					Value: user,
					Type:  t,
				})
			}
		case keys.ClassRole:
			for _, r := range ask.Roles {
				if r == "" {
					continue
				}
				out = append(out, keys.Key{
					Class: keys.ClassRole,
					Value: r,
					Type:  t,
				})
			}
		case keys.ClassFlag:
			for _, f := range ask.Flags {
				if f == "" {
					continue
				}
				out = append(out, keys.Key{
					Class: keys.ClassFlag,
					Value: f,
					Type:  t,
				})
			}
		case keys.ClassEveryone:
			out = append(out, keys.Bare(t))
		}
	}
	return out
}

// bindingFor is the binding of one key, if the table holds it. A
// registry holds a handful of bindings, so the walk is the whole
// table: one list, and a store keeps one binding per key, so the
// first match is the only match.
func bindingFor(bindings []uireg.Binding, k keys.Key) (uireg.Binding, bool) {
	for _, b := range bindings {
		if KeyOf(b) == k {
			return b, true
		}
	}
	return uireg.Binding{}, false
}
