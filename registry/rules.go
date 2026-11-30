package registry

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"regexp"

	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/keys"
)

// namePattern is the form a component's name takes. The name is a
// directory in the database store, so it holds no path separator and
// starts with a lower-case letter or an underscore.
var namePattern = regexp.MustCompile(`^[a-z_][a-z0-9_]*(\.[A-Za-z0-9_]+)*$`)

// CheckName refuses a name that is not namePattern's form. Every path
// a store builds from a name goes through it first, so a name from a
// request cannot climb out of a root.
func CheckName(name string) error {
	if name == "" {
		return fmt.Errorf("the component name is empty")
	}
	if !namePattern.MatchString(name) {
		return fmt.Errorf("the component name %q is not %s", name, namePattern)
	}
	return nil
}

// CheckVersion refuses a version that is not three numbers. It is the
// same guard as CheckName, for the second part of a version's path.
func CheckVersion(v string) error {
	var err error
	if _, err = parseVersion(v); err != nil {
		return err
	}
	return nil
}

// CheckRange refuses a version range that is not one of the four
// written forms of semver.go. A range a store cannot read is refused
// at the bind, so no resolution has to guess.
func CheckRange(rng string) error {
	var err error
	if _, err = parseRange(rng); err != nil {
		return err
	}
	return nil
}

// HashBytes is the digest rule of the protocol: the lower-case hex of
// the SHA-256 of the bytes. A manifest names a member by it, a store
// files a blob under it, and the page's loader checks a fetch against
// it. One hasher, in one place: two ways to hash would disagree about
// every member.
func HashBytes(data []byte) string {
	var sum = sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

// Members is every file a manifest names: the module, the styles if
// it has them, and each .adl. The order is the order a publish writes
// the blobs in.
func Members(m uireg.Manifest) []uireg.FileRef {
	var (
		out = []uireg.FileRef{m.JsModule}
		st  uireg.FileRef
		ok  bool
	)
	if st, ok = m.Styles.Cast_just(); ok {
		out = append(out, st)
	}
	out = append(out, m.Adl...)
	return out
}

// KeyOf is the binding's key: its selector and its type, as package
// keys holds them. Every comparison of a candidate key with a binding
// goes through it, in a store and in `uireg unbind`, which says which
// binding it took away. It is the inverse of SelectorOf below.
func KeyOf(b uireg.Binding) keys.Key {
	return uireg.Handle_Selector(
		b.Selector,
		func(v string) keys.Key {
			return keys.Key{
				Class: keys.ClassUser,
				Value: v,
				Type:  b.TypeName,
			}
		},
		func(v string) keys.Key {
			return keys.Key{
				Class: keys.ClassRole,
				Value: v,
				Type:  b.TypeName,
			}
		},
		func(v string) keys.Key {
			return keys.Key{
				Class: keys.ClassFlag,
				Value: v,
				Type:  b.TypeName,
			}
		},
		func(struct{}) keys.Key {
			return keys.Bare(b.TypeName)
		},
		func() keys.Key {
			return keys.Bare(b.TypeName)
		},
	)
}

// SelectorOf is the key's selector, as the ADL union. It is the
// inverse of KeyOf, and it is what a command that reads a key from a
// person uses to build the Binding it sends.
func SelectorOf(k keys.Key) uireg.Selector {
	switch k.Class {
	case keys.ClassUser:
		return uireg.Make_Selector_user(k.Value)
	case keys.ClassRole:
		return uireg.Make_Selector_role(k.Value)
	case keys.ClassFlag:
		return uireg.Make_Selector_flag(k.Value)
	}
	return uireg.Make_Selector_everyone()
}

// BindingOf makes the binding one key asks for.
func BindingOf(k keys.Key, component, versionRange string) uireg.Binding {
	return uireg.MakeAll_Binding(
		SelectorOf(k),
		k.Type,
		component,
		versionRange,
	)
}
