package store

import (
	"uireg/adl/uireg"
	"uireg/keys"
)

// Resolve answers one Ask: for each type the page names, the first
// binding in the class order of prd section 4.
//
// The order is `user:`, then each role, then each flag, then the bare
// key. Inside a class the ask's own list is the priority, so the
// first role that has a binding wins and the answer is reproducible
// from the request alone. The store invents no order.
//
// A type with no binding is left out of the answer. No binding at all
// is a legal answer, and the page then draws the type the generic way;
// a miss is not an error, so Resolve returns none.
//
// Answer.Base is empty. The store does not know the URL it is served
// at, so the server fills the field in before it encodes the answer.
func (s *Store) Resolve(ask uireg.Ask) uireg.Answer {
	var (
		hits = []uireg.Hit{}
		hit  uireg.Hit
		ok   bool
	)
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, t := range ask.Types {
		if hit, ok = s.resolveOne(ask, t); ok {
			hits = append(hits, hit)
		}
	}
	return uireg.MakeAll_Answer("", hits)
}

// resolveOne walks the candidate keys of one type and takes the first
// that has a binding.
//
// **The first binding ends the walk.** prd section 4 says the registry
// takes the first key that has a binding, so a binding whose range
// matches no published version answers no hit, and the walk does not
// fall on to a less specific key. A reader who is bound to a version
// that is not there gets the generic form, and not another reader's
// component. The runner-up — treat such a binding as absent and carry
// on down the classes — hides the publishing mistake instead.
func (s *Store) resolveOne(ask uireg.Ask, t uireg.TypeName) (uireg.Hit, bool) {
	var (
		out  uireg.Hit
		b    uireg.Binding
		v    Version
		text string
		ok   bool
		err  error
	)
	for _, k := range candidates(ask, t) {
		if b, ok = s.bindingFor(k); !ok {
			continue
		}
		if text, err = s.latestLocked(b.Component, b.VersionRange); err != nil {
			return out, false
		}
		if v, err = s.getLocked(b.Component, text); err != nil {
			return out, false
		}
		return uireg.MakeAll_Hit(
			t,
			k.String(),
			b.Component,
			text,
			v.Manifest,
		), true
	}
	return out, false
}

// candidates is the key order of prd section 4 for one type. It walks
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
// index: one list, and Bind keeps one binding per key, so the first
// match is the only match.
func (s *Store) bindingFor(k keys.Key) (uireg.Binding, bool) {
	for _, b := range s.bindings {
		if KeyOf(b) == k {
			return b, true
		}
	}
	return uireg.Binding{}, false
}
