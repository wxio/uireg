// Package keys reads and writes a binding key: a selector and an ADL
// scoped name, in the four written forms of
// docs/features/071-spike-uireg prd section 4.
//
//	ui_cust_comp.Geoloc                  the bare key
//	flag:beta-map/ui_cust_comp.Geoloc    a feature flag
//	role:analyst/ui_cust_comp.Geoloc     a role
//	user:dj@wx.io/ui_cust_comp.Geoloc    one person
//
// The package parses, prints and validates. It resolves nothing: the
// store walks [Order] and asks for each class in turn.
package keys

import (
	"fmt"
	"strings"

	"github.com/wxio/uireg/registry/adl/uireg"
)

// Class is a selector's class. The four classes are ordered, most
// specific first, so a lower Class wins a resolution. prd section 4
// is the table.
type Class int

const (
	// ClassUser names one person, as user:dj@wx.io.
	ClassUser Class = iota
	// ClassRole names everyone with a role, as role:analyst.
	ClassRole
	// ClassFlag names everyone with a flag on, as flag:beta-map.
	ClassFlag
	// ClassEveryone is the bare key, the fallback for every reader.
	ClassEveryone
)

// Order is the class order of prd section 4, most specific first. A
// resolution walks it, so the order has one home. The Class values
// run in the same order, so a sort by Class is the same order.
var Order = [4]Class{
	ClassUser,
	ClassRole,
	ClassFlag,
	ClassEveryone,
}

// String is the class's written prefix: "user", "role" or "flag".
// ClassEveryone has no prefix and prints as "everyone", which never
// appears in a key.
func (c Class) String() string {
	switch c {
	case ClassUser:
		return "user"
	case ClassRole:
		return "role"
	case ClassFlag:
		return "flag"
	case ClassEveryone:
		return "everyone"
	}
	return fmt.Sprintf("Class(%d)", int(c))
}

// Key is one binding key: a selector, and the ADL scoped name of the
// type the page draws.
type Key struct {
	Class Class
	// Value is the selector's value — the user id, the role name or
	// the flag name. It is empty for ClassEveryone.
	Value string
	Type  uireg.TypeName
}

// Bare makes the fallback key for a type, the key every reader falls
// to.
func Bare(t uireg.TypeName) Key {
	return Key{
		Class: ClassEveryone,
		Value: "",
		Type:  t,
	}
}

// String writes the key in the form Parse reads.
func (k Key) String() string {
	var t = FormatTypeName(k.Type)
	if k.Class == ClassEveryone {
		return t
	}
	return k.Class.String() + ":" + k.Value + "/" + t
}

// Parse reads a binding key. It refuses a key with two selectors, an
// unknown selector, an empty part, or a path separator in the type.
func Parse(s string) (Key, error) {
	var (
		k     Key
		sel   string
		rest  string
		class string
		value string
		found bool
		err   error
	)
	if s == "" {
		return k, fmt.Errorf("the binding key is empty")
	}
	if sel, rest, found = strings.Cut(s, "/"); !found {
		// No separator, so the whole key is the type part.
		if strings.Contains(s, ":") {
			return k, fmt.Errorf("the binding key %q has a selector and no type; write <selector>/<module>.<decl>", s)
		}
		k.Class = ClassEveryone
		if k.Type, err = ParseTypeName(s); err != nil {
			return Key{}, fmt.Errorf("the binding key %q is not a type: %w", s, err)
		}
		return k, nil
	}
	if class, value, found = strings.Cut(sel, ":"); !found {
		return k, fmt.Errorf("the binding key %q has no selector class; write user:, role: or flag: before the value", s)
	}
	switch class {
	case ClassUser.String():
		k.Class = ClassUser
	case ClassRole.String():
		k.Class = ClassRole
	case ClassFlag.String():
		k.Class = ClassFlag
	default:
		return k, fmt.Errorf("the binding key %q names the unknown selector %q; the classes are user, role and flag", s, class)
	}
	if value == "" {
		return k, fmt.Errorf("the binding key %q has an empty %s", s, class)
	}
	if strings.Contains(value, ":") {
		return k, fmt.Errorf("the binding key %q has two selectors; a key holds one", s)
	}
	if strings.Contains(rest, "/") {
		return k, fmt.Errorf("the binding key %q has a / in the type part; a key holds one selector", s)
	}
	if strings.Contains(rest, ":") {
		return k, fmt.Errorf("the binding key %q has two selectors; a key holds one", s)
	}
	k.Value = value
	if k.Type, err = ParseTypeName(rest); err != nil {
		return Key{}, fmt.Errorf("the binding key %q is not a type after the selector: %w", s, err)
	}
	return k, nil
}

// FormatTypeName writes a scoped name as the type part of a key.
func FormatTypeName(t uireg.TypeName) string {
	return t.ModuleName + "." + t.Name
}

// ParseTypeName reads an ADL scoped name, as "ui_cust_comp.Geoloc".
// The last part is the declaration. Every part before it is the
// module, which holds dots of its own, as "sys.types".
func ParseTypeName(s string) (uireg.TypeName, error) {
	var (
		last   int
		module string
		name   string
	)
	if s == "" {
		return uireg.TypeName{}, fmt.Errorf("the type is empty")
	}
	if strings.Contains(s, "/") {
		return uireg.TypeName{}, fmt.Errorf("the type %q holds a path separator", s)
	}
	if last = strings.LastIndex(s, "."); last < 0 {
		return uireg.TypeName{}, fmt.Errorf("the type %q has no module; write <module>.<decl>", s)
	}
	module, name = s[:last], s[last+1:]
	if name == "" {
		return uireg.TypeName{}, fmt.Errorf("the type %q has an empty declaration", s)
	}
	for _, part := range strings.Split(module, ".") {
		if !isIdent(part) {
			return uireg.TypeName{}, fmt.Errorf("the type %q has %q as a module part, which is not an identifier", s, part)
		}
	}
	if !isIdent(name) {
		return uireg.TypeName{}, fmt.Errorf("the type %q has %q as a declaration, which is not an identifier", s, name)
	}
	return uireg.MakeAll_TypeName(module, name), nil
}

// isIdent answers whether s is an ADL identifier: a letter or an
// underscore, then letters, digits and underscores.
func isIdent(s string) bool {
	if s == "" {
		return false
	}
	for i, r := range s {
		switch {
		case r == '_':
		case r >= 'a' && r <= 'z':
		case r >= 'A' && r <= 'Z':
		case r >= '0' && r <= '9' && i > 0:
		default:
			return false
		}
	}
	return true
}
