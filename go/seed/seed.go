// Package seed registers the bundled components in a store when
// `uireg serve` starts, docs/features/071-spike-uireg prd section 20.
//
// A components directory holds one **unpacked package** per component:
// `manifest.json`, `component.js`, a stylesheet where there is one, and
// the `.adl` members. It is the package of prd section 3.1 with the tar
// taken off, and `uireg pack --unpacked` writes it.
//
//	components/
//	  geoloc/
//	    manifest.json
//	    component.js
//	    component.css
//	    adl/ui_cust_comp.adl
//	  datepicker/
//	    manifest.json
//	    component.js
//	    adl/ui_date.adl
//
// **It is idempotent, and it never overwrites.** For each component it
// publishes the version when the registry does not hold it, and binds
// the bare key of each `renders` entry when that key is free. So a
// restart publishes nothing and binds nothing, and a binding a person
// moved stays moved. That is the rule that makes the seed safe to run
// on a registry with a history.
//
// The directory is not source code and is not in the binary: prd
// section 20.1 says why. An absent directory is no error — a registry
// with no bundle is a legal registry.
package seed

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strings"

	"uireg/adl/uireg"
	"uireg/keys"
	"uireg/pack"
	"uireg/store"
)

// ManifestMember is the member that configures a component for the
// registry, prd section 20.1. A directory without one is not a
// component, and the seed steps over it.
const ManifestMember = "manifest.json"

// Result is what one run of [Run] did, so the caller logs one line per
// component and a test reads the same thing a person sees.
type Result struct {
	// Published names each component and version the seed wrote, as
	// "<name> <version>".
	Published []string
	// Bound holds each key the seed wrote, in the written form of prd
	// section 4.
	Bound []string
	// Held names each component and version the registry held already,
	// so the seed left it as it is.
	Held []string
	// Skipped holds one line per sub-directory the seed could not read,
	// with the reason. A component that is broken does not stop the
	// others, and does not stop the service from listening.
	Skipped []string
}

// Empty answers whether the run did nothing at all.
func (r Result) Empty() bool {
	return len(r.Published) == 0 && len(r.Bound) == 0 &&
		len(r.Held) == 0 && len(r.Skipped) == 0
}

// Run reads the components directory and registers each component it
// holds. An absent directory answers an empty result and no error.
//
// A directory whose members do not hash to what its manifest says is
// **refused**, and named in Skipped: the hash is the one check the
// registry makes of a package's own bytes, and a bundle is no exception.
func Run(st *store.Store, dir string) (Result, error) {
	var (
		out     Result
		entries []os.DirEntry
		err     error
	)
	if dir == "" {
		return out, nil
	}
	if entries, err = os.ReadDir(dir); err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			return out, nil
		}
		return out, fmt.Errorf("reading the components directory %s: %w", dir, err)
	}
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		if err = one(st, filepath.Join(dir, e.Name()), &out); err != nil {
			out.Skipped = append(out.Skipped, fmt.Sprintf("%s: %s", e.Name(), err))
		}
	}
	return out, nil
}

// one registers the component of one directory.
func one(st *store.Store, dir string, out *Result) error {
	var (
		files map[string][]byte
		m     uireg.Manifest
		err   error
	)
	if files, err = read(dir); err != nil {
		return err
	}
	if m, err = pack.ManifestOf(files); err != nil {
		return err
	}
	if err = check(m, files); err != nil {
		return err
	}
	delete(files, ManifestMember)
	if err = publish(st, m, files, out); err != nil {
		return err
	}
	return bind(st, m, out)
}

// read reads every file of one component's directory, as a member map
// with slash-separated paths. `manifest.json` is one of them, as it is
// in a package.
func read(dir string) (map[string][]byte, error) {
	var (
		files = map[string][]byte{}
		err   error
	)
	if err = filepath.WalkDir(dir, func(p string, d fs.DirEntry, walkErr error) error {
		var (
			rel  string
			data []byte
			err  error
		)
		if walkErr != nil {
			return walkErr
		}
		if d.IsDir() {
			return nil
		}
		if rel, err = filepath.Rel(dir, p); err != nil {
			return err
		}
		if data, err = os.ReadFile(p); err != nil {
			return err
		}
		files[filepath.ToSlash(rel)] = data
		return nil
	}); err != nil {
		return nil, err
	}
	if _, ok := files[ManifestMember]; !ok {
		return nil, fmt.Errorf("no %s, so this is not a component", ManifestMember)
	}
	return files, nil
}

// check holds that every member the manifest names is in the directory
// and hashes to what the manifest says, and that the directory holds no
// member the manifest does not name.
//
// A manifest is written by `uireg pack` from the bytes beside it, so a
// difference means the two were built apart. The registry would refuse
// the same package on the publish route; the seed refuses it here, by
// the same rule and before anything is written.
func check(m uireg.Manifest, files map[string][]byte) error {
	var (
		want  = refs(m)
		named = make([]string, 0, len(want))
		data  []byte
		ok    bool
	)
	for _, r := range want {
		if data, ok = files[r.Path]; !ok {
			return fmt.Errorf("the manifest names %s, which the directory does not hold", r.Path)
		}
		if got := store.HashBytes(data); got != r.Sha256 {
			return fmt.Errorf(
				"%s hashes to %s, and the manifest says %s", r.Path, got[:12], r.Sha256[:12],
			)
		}
		if uint64(len(data)) != r.Size {
			return fmt.Errorf(
				"%s is %d bytes, and the manifest says %d", r.Path, len(data), r.Size,
			)
		}
		named = append(named, r.Path)
	}
	for member := range files {
		if member == ManifestMember {
			continue
		}
		if !slices.Contains(named, member) {
			return fmt.Errorf("%s is in the directory and not in the manifest", member)
		}
	}
	return nil
}

// refs is every member the manifest names, in the order a package holds
// them.
func refs(m uireg.Manifest) []uireg.FileRef {
	var out = make([]uireg.FileRef, 0, 2+len(m.Adl))
	out = append(out, m.JsModule)
	if styles, ok := m.Styles.Cast_just(); ok {
		out = append(out, styles)
	}
	out = append(out, m.Adl...)
	return out
}

// publish writes the version, unless the registry holds it already.
//
// **A version the registry holds is left as it is**, even when the
// bytes differ: a version is immutable, prd section 3.2, and a start-up
// step is not a person with a --force. The line it writes says which
// version it left.
func publish(st *store.Store, m uireg.Manifest, files map[string][]byte, out *Result) error {
	var (
		dup *store.DuplicateError
		err error
	)
	if _, err = st.Get(m.Name, m.Version); err == nil {
		out.Held = append(out.Held, m.Name+" "+m.Version)
		return nil
	}
	if !errors.Is(err, store.ErrNotFound) {
		return err
	}
	if err = st.Put(m, files); err != nil {
		// A publish that lost a race with another writer is the same
		// answer as a version held: the registry has it.
		if errors.As(err, &dup) {
			out.Held = append(out.Held, m.Name+" "+m.Version)
			return nil
		}
		return err
	}
	out.Published = append(out.Published, m.Name+" "+m.Version)
	return nil
}

// bind writes the bare key of each type the component renders, with the
// range `^<major>.0.0`, which is the bind `uireg publish` writes, prd
// section 9.
//
// **A key that is bound already is left alone**, whatever it points at.
// The admin page and `uireg bind` can move a key, and the next restart
// does not take it back.
func bind(st *store.Store, m uireg.Manifest, out *Result) error {
	var (
		held = map[string]bool{}
		err  error
	)
	for _, b := range st.Bindings() {
		held[store.KeyOf(b).String()] = true
	}
	for _, t := range m.Renders {
		var (
			key = keys.Bare(t)
			b   = store.BindingOf(key, m.Name, "^"+major(m.Version)+".0.0")
		)
		if held[key.String()] {
			continue
		}
		if err = st.Bind(b); err != nil {
			return err
		}
		out.Bound = append(out.Bound, key.String()+" -> "+m.Name)
		held[key.String()] = true
	}
	return nil
}

// major is a version's first part. A manifest went through
// store.CheckVersion in the publish that wrote it, so a version with no
// dot cannot reach a store; this answers the whole string for one that
// does, and the bind then fails where a reader can see it.
func major(version string) string {
	if at := strings.Index(version, "."); at > 0 {
		return version[:at]
	}
	return version
}

// Dir cleans a components directory for a message: the path as it was
// given, with its separators in one form.
func Dir(dir string) string {
	return path.Clean(filepath.ToSlash(dir))
}
