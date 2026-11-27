package registry

import (
	"errors"
	"fmt"
	"io/fs"
	"path"
	"slices"
	"strings"

	"github.com/adl-lang/adl-go/adl/gojson"

	"uireg/adl/uireg"
	"uireg/keys"
)

const (
	// manifestMember is the member that makes a directory a package.
	// A directory without one is not a package, and the open refuses
	// the tree.
	manifestMember = "manifest.json"
	// bindingsFile is the optional table beside the packages. When it
	// is there, it replaces the derived table whole.
	bindingsFile = "bindings.json"
)

// FSStore is the built-in store of
// docs/features/005-embeddable-library prd section 2: a read-only
// [Store] over an fs.FS a host fixes at build time, with go:embed.
//
// The layout is the `--components` convention of `uireg serve`: one
// unpacked package per directory, `manifest.json` beside the members.
// The bindings are the bare keys the manifests render, with the range
// `^<major>.0.0`, as the seed binds them. A `bindings.json` beside
// the packages replaces that table whole, for a host that wants
// ranges or scoped keys.
//
// [OpenFS] reads the tree once and checks every member's digest, so a
// broken embed fails in the host's tests, not at the first resolve.
// After OpenFS the store never changes, so every method is safe to
// call from more than one goroutine, with no lock.
type FSStore struct {
	fsys fs.FS
	// comps maps a component's name to its versions, by version.
	comps map[string]map[string]fsVersion
	// bindings is bindings.json as it is, or the derived table.
	bindings []uireg.Binding
}

// FSStore is a [Store] and not a [Writer]: the compiler refuses a
// publish to an embed.
var _ Store = (*FSStore)(nil)

// fsVersion is one package of the tree: its manifest, the directory
// that holds it, and the members the manifest names.
type fsVersion struct {
	manifest uireg.Manifest
	dir      string
	members  map[string]bool
}

// OpenFS reads the packages of fsys and answers the store of them.
//
// It checks every package at the open: the manifest decodes, the name
// and the version are the registry's forms, every member the manifest
// names is there and hashes to what the manifest says, and the
// directory holds nothing the manifest does not name. The refusal
// names the directory and the member, so a broken embed is found in
// the host's tests. An fs with no package directory is a legal empty
// store.
func OpenFS(fsys fs.FS) (*FSStore, error) {
	var (
		s = &FSStore{
			fsys:  fsys,
			comps: map[string]map[string]fsVersion{},
		}
		entries  []fs.DirEntry
		packages []fsVersion
		v        fsVersion
		held     fsVersion
		ok       bool
		err      error
	)
	if entries, err = fs.ReadDir(fsys, "."); err != nil {
		return nil, fmt.Errorf("the built-in store: %w", err)
	}
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		if v, err = readFSPackage(fsys, e.Name()); err != nil {
			return nil, fmt.Errorf("the built-in store: %w", err)
		}
		if held, ok = s.comps[v.manifest.Name][v.manifest.Version]; ok {
			return nil, fmt.Errorf(
				"the built-in store: %s and %s both hold %s %s",
				held.dir, v.dir, v.manifest.Name, v.manifest.Version,
			)
		}
		if s.comps[v.manifest.Name] == nil {
			s.comps[v.manifest.Name] = map[string]fsVersion{}
		}
		s.comps[v.manifest.Name][v.manifest.Version] = v
		packages = append(packages, v)
	}
	if s.bindings, err = readFSBindings(fsys, packages); err != nil {
		return nil, fmt.Errorf("the built-in store: %w", err)
	}
	return s, nil
}

// readFSPackage reads and checks one package directory. The check is
// the seed's: every member the manifest names is there, hashes to
// what the manifest says, and is the size the manifest says; a member
// the manifest does not name is refused. Every refusal names the
// directory and the member.
func readFSPackage(fsys fs.FS, dir string) (fsVersion, error) {
	var (
		out = fsVersion{
			dir:     dir,
			members: map[string]bool{},
		}
		files map[string][]byte
		data  []byte
		ok    bool
		err   error
	)
	if files, err = readFSDir(fsys, dir); err != nil {
		return out, err
	}
	if data, ok = files[manifestMember]; !ok {
		return out, fmt.Errorf("%s holds no %s, so it is not a package", dir, manifestMember)
	}
	if err = gojson.Unmarshal(data, &out.manifest, uireg.Decode_Manifest); err != nil {
		return out, fmt.Errorf("%s/%s: %w", dir, manifestMember, err)
	}
	if err = CheckName(out.manifest.Name); err != nil {
		return out, fmt.Errorf("%s: %w", dir, err)
	}
	if err = CheckVersion(out.manifest.Version); err != nil {
		return out, fmt.Errorf("%s: %w", dir, err)
	}
	for _, r := range Members(out.manifest) {
		if data, ok = files[r.Path]; !ok {
			return out, fmt.Errorf(
				"%s: the manifest names %s, which the directory does not hold",
				dir, r.Path,
			)
		}
		if got := HashBytes(data); got != r.Sha256 {
			return out, fmt.Errorf(
				"%s: the member %q hashes to %s, and the manifest says %s",
				dir, r.Path, got, r.Sha256,
			)
		}
		if uint64(len(data)) != r.Size {
			return out, fmt.Errorf(
				"%s: the member %q is %d bytes, and the manifest says %d",
				dir, r.Path, len(data), r.Size,
			)
		}
		out.members[r.Path] = true
	}
	for member := range files {
		if member == manifestMember {
			continue
		}
		if !out.members[member] {
			return out, fmt.Errorf(
				"%s: %s is in the directory and not in the manifest", dir, member,
			)
		}
	}
	return out, nil
}

// readFSDir reads every file of one package's directory, as a member
// map with slash-separated paths. `manifest.json` is one of them, as
// it is in a package.
func readFSDir(fsys fs.FS, dir string) (map[string][]byte, error) {
	var (
		files = map[string][]byte{}
		err   error
	)
	if err = fs.WalkDir(fsys, dir, func(p string, d fs.DirEntry, walkErr error) error {
		var (
			data []byte
			err  error
		)
		if walkErr != nil {
			return walkErr
		}
		if d.IsDir() {
			return nil
		}
		if data, err = fs.ReadFile(fsys, p); err != nil {
			return err
		}
		files[strings.TrimPrefix(p, dir+"/")] = data
		return nil
	}); err != nil {
		return nil, err
	}
	return files, nil
}

// decodeFSBindings is the ADL codec of bindings.json: a JSON array of
// uireg.Binding, the file the database store writes.
func decodeFSBindings(r *gojson.Reader, v *[]uireg.Binding) error {
	return gojson.DecodeVector(r, v, uireg.Decode_Binding)
}

// readFSBindings reads bindings.json beside the packages, or derives
// the table from the manifests when the file is absent. A file that
// is there replaces the derived table whole, and every binding in it
// is checked at the open: the store is read-only, so a bad line can
// never be rebound away.
func readFSBindings(fsys fs.FS, packages []fsVersion) ([]uireg.Binding, error) {
	var (
		out  = []uireg.Binding{}
		data []byte
		err  error
	)
	if data, err = fs.ReadFile(fsys, bindingsFile); err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			return bareBindings(packages), nil
		}
		return nil, err
	}
	if err = gojson.Unmarshal(data, &out, decodeFSBindings); err != nil {
		return nil, fmt.Errorf("%s: %w", bindingsFile, err)
	}
	for _, b := range out {
		if err = CheckName(b.Component); err != nil {
			return nil, fmt.Errorf("%s: %w", bindingsFile, err)
		}
		if err = CheckRange(b.VersionRange); err != nil {
			return nil, fmt.Errorf("%s: %w", bindingsFile, err)
		}
	}
	return out, nil
}

// bareBindings is the derived table: one bare key per renders entry,
// with the range `^<major>.0.0`, which is the bind the seed writes.
// A key a package bound already is left as it is, so the first
// package in directory order wins, as the first seeded component
// does.
func bareBindings(packages []fsVersion) []uireg.Binding {
	var (
		out  = []uireg.Binding{}
		held = map[string]bool{}
	)
	for _, p := range packages {
		for _, t := range p.manifest.Renders {
			var key = keys.Bare(t)
			if held[key.String()] {
				continue
			}
			out = append(out, BindingOf(key, p.manifest.Name, bareRange(p.manifest.Version)))
			held[key.String()] = true
		}
	}
	return out
}

// bareRange is the range of a derived binding: `^<major>.0.0`. The
// version went through CheckVersion at the open, so parseVersion
// cannot fail here; one that does still answers a range, and the
// resolve then misses where a test can see it.
func bareRange(text string) string {
	var (
		v   version
		err error
	)
	if v, err = parseVersion(text); err != nil {
		return "^" + text
	}
	return fmt.Sprintf("^%d.0.0", v.major)
}

// Index is every component and its versions, by name. The error is
// always nil; it is in the signature because a store may cross the
// network.
func (s *FSStore) Index() ([]Component, error) {
	var out = []Component{}
	for name, versions := range s.comps {
		var c = Component{
			Name:     name,
			Versions: []string{},
		}
		for v := range versions {
			c.Versions = append(c.Versions, v)
		}
		slices.SortFunc(c.Versions, CompareVersions)
		out = append(out, c)
	}
	slices.SortFunc(out, func(a, b Component) int {
		return strings.Compare(a.Name, b.Name)
	})
	return out, nil
}

// Bindings is every binding: bindings.json in the file's order, or
// the derived table in directory order. The caller gets a copy, so it
// cannot change the table the store holds.
func (s *FSStore) Bindings() ([]uireg.Binding, error) {
	var out = make([]uireg.Binding, len(s.bindings))
	copy(out, s.bindings)
	return out, nil
}

// Manifest reads one version's manifest.
func (s *FSStore) Manifest(name, version string) (uireg.Manifest, error) {
	var (
		v  fsVersion
		ok bool
	)
	if v, ok = s.comps[name][version]; !ok {
		return uireg.Manifest{}, fmt.Errorf("%w: %s %s", ErrNotFound, name, version)
	}
	return v.manifest, nil
}

// Member reads one member of one version, from the fs. The path is
// looked up in the members the manifest names, so a path from a
// request is never joined onto the tree before it is known.
func (s *FSStore) Member(name, version, p string) ([]byte, error) {
	var (
		v  fsVersion
		ok bool
	)
	if v, ok = s.comps[name][version]; !ok {
		return nil, fmt.Errorf("%w: %s %s", ErrNotFound, name, version)
	}
	if !v.members[p] {
		return nil, fmt.Errorf("%w: %s %s holds no member %q", ErrNotFound, name, version, p)
	}
	return fs.ReadFile(s.fsys, path.Join(v.dir, p))
}

// Resolve answers one Ask through [Resolve], the resolution rule
// written once for every store, over this store's bindings and
// versions. The fs does not change after the open, so the error is
// always nil.
func (s *FSStore) Resolve(ask uireg.Ask) (uireg.Answer, error) {
	return Resolve(ask, s.bindings, s.versionsOf), nil
}

// versionsOf is the [VersionsOf] of this store: one component's
// manifests, by version.
func (s *FSStore) versionsOf(name string) map[string]uireg.Manifest {
	var out = make(map[string]uireg.Manifest, len(s.comps[name]))
	for text, v := range s.comps[name] {
		out[text] = v.manifest
	}
	return out
}
