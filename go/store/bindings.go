package store

import (
	"fmt"
	"os"
	"path/filepath"

	"github.com/adl-lang/adl-go/adl/gojson"

	"uireg/adl/uireg"
	"uireg/keys"
)

// bindingsFile is the name of the binding table under the root.
const bindingsFile = "bindings.json"

// encodeBindings and decodeBindings are the ADL codecs of the list.
// bindings.json is a JSON array of uireg.Binding, so the one
// definition of the wire is the one definition of the file too.
func encodeBindings(w *gojson.Writer, v *[]uireg.Binding) error {
	return gojson.EncodeVector(w, v, uireg.Encode_Binding)
}

func decodeBindings(r *gojson.Reader, v *[]uireg.Binding) error {
	return gojson.DecodeVector(r, v, uireg.Decode_Binding)
}

// readBindings reads the whole table. A root with no bindings.json is
// a registry with no bindings, which is a legal state and not an
// error: a fresh root has none.
func readBindings(root string) ([]uireg.Binding, error) {
	var (
		out  = []uireg.Binding{}
		data []byte
		err  error
	)
	if data, err = os.ReadFile(filepath.Join(root, bindingsFile)); err != nil {
		if os.IsNotExist(err) {
			return out, nil
		}
		return nil, err
	}
	if err = gojson.Unmarshal(data, &out, decodeBindings); err != nil {
		return nil, fmt.Errorf("%s/%s: %w", root, bindingsFile, err)
	}
	return out, nil
}

// writeBindings writes the whole table, through a temporary file and a
// rename. The table is small, and a half-written binding table is
// worse than a lost one, prd section 6.
//
// The bytes are indented after the ADL encoder wrote them, because a
// person reads this file by hand and the encoder writes one line.
func writeBindings(root string, bs []uireg.Binding) error {
	var (
		data []byte
		err  error
	)
	if data, err = gojson.Marshal(&bs, encodeBindings); err != nil {
		return err
	}
	if data, err = indentJSON(data); err != nil {
		return err
	}
	return writeAtomic(filepath.Join(root, bindingsFile), data)
}

// Bindings is every binding, in the file's order. The caller gets a
// copy, so it cannot change the table the store holds.
func (s *Store) Bindings() []uireg.Binding {
	s.mu.RLock()
	defer s.mu.RUnlock()
	var out = make([]uireg.Binding, len(s.bindings))
	copy(out, s.bindings)
	return out
}

// Bind points one key at a component and a version range. A key has
// one binding: a second bind of the same key replaces the first in
// its place, so the file's order does not change under a rebind.
//
// The component need not exist. A bind before the publish is a legal
// order, prd section 9, and a key whose component has no matching
// version simply answers no hit.
func (s *Store) Bind(b uireg.Binding) error {
	var (
		k   keys.Key
		i   int
		err error
	)
	if k, err = checkBinding(b); err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	for i = range s.bindings {
		if KeyOf(s.bindings[i]) == k {
			s.bindings[i] = b
			return writeBindings(s.root, s.bindings)
		}
	}
	s.bindings = append(s.bindings, b)
	return writeBindings(s.root, s.bindings)
}

// Unbind removes the binding of one key. It answers whether it
// removed one, so a caller can tell a removal from a key that was
// never bound.
func (s *Store) Unbind(k keys.Key) (bool, error) {
	var (
		out = []uireg.Binding{}
		hit bool
	)
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, b := range s.bindings {
		if KeyOf(b) == k {
			hit = true
			continue
		}
		out = append(out, b)
	}
	if !hit {
		return false, nil
	}
	s.bindings = out
	return true, writeBindings(s.root, s.bindings)
}

// checkBinding refuses a binding the store cannot write or read back,
// and answers the key it binds. The key goes out through keys.Key's
// printer and back in through its parser, so the one parser of
// package keys decides every written form, here as on the wire.
func checkBinding(b uireg.Binding) (keys.Key, error) {
	var (
		k    = KeyOf(b)
		back keys.Key
		err  error
	)
	if back, err = keys.Parse(k.String()); err != nil {
		return k, err
	}
	if back != k {
		return k, fmt.Errorf("the binding key %q does not read back as itself", k.String())
	}
	if err = CheckName(b.Component); err != nil {
		return k, err
	}
	if _, err = parseRange(b.VersionRange); err != nil {
		return k, err
	}
	return k, nil
}

// KeyOf is the binding's key: its selector and its type, as package
// keys holds them. Every comparison of a candidate key with a binding
// goes through it, in the store and in `uireg unbind`, which says which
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
// inverse of keyOf, and it is what a command that reads a key from a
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
