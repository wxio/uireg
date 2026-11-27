// Package store holds one registry: the directory tree of
// docs/features/071-spike-uireg prd section 6, and the resolution
// rule of its section 4.
//
// The store speaks no HTTP and knows no URL. It holds versions, which
// never change, and bindings, which do. [Store.Resolve] is the whole
// of the fallback: a key class order, most specific first, and the
// first binding wins.
//
// The tree:
//
//	<root>/
//	  blobs/sha256/<hh>/<hash>            the bytes, once each
//	  c/<name>/<version>/manifest.json    the manifest
//	  c/<name>/<version>/files.json       path -> hash
//	  bindings.json                       every binding, one list
//	  index.json                          built from the tree
//
// A version's directory holds no bytes: it names them. So a second
// version that did not change its `component.js` costs one line in
// files.json and no new blob.
package store

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"sync"

	"github.com/adl-lang/adl-go/adl/gojson"

	"uireg/adl/uireg"
)

// ErrNotFound is the error of a component, a version or a member the
// store does not hold. Phase 3's server answers it with 404.
var ErrNotFound = errors.New("the registry does not hold it")

// namePattern is prd section 3.2. A component's name is the directory
// under c/, so it holds no path separator and starts with a
// lower-case letter or an underscore.
var namePattern = regexp.MustCompile(`^[a-z_][a-z0-9_]*(\.[A-Za-z0-9_]+)*$`)

// CheckName refuses a name that is not prd section 3.2's form. Every
// path the store builds from a name goes through it first, so a name
// from a request cannot climb out of the root, prd section 13.7.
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

// Version is one published version of a component, as the store holds
// it.
type Version struct {
	// Manifest is the manifest the publish gave, read back.
	Manifest uireg.Manifest
	// Files maps a member's path, as "component.js", to the SHA-256 of
	// its bytes. A path from a request is looked up here, and never
	// joined onto a directory, prd section 13.7.
	Files map[string]string
}

// DuplicateError says that the name and the version are published
// already. prd section 3.2: a version is published once, and the
// refusal names the hash the registry holds, so the publisher can see
// whether they are republishing the same bytes. Phase 3's server
// answers it with 409.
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

// Store is one registry: the directory tree, and the index of it in
// memory. [Open] reads the tree once. Every method is safe to call
// from more than one goroutine: a read takes the read lock, and a
// publish or a bind holds the write lock over the files and the
// memory both, which is the one mutex prd section 6 asks for.
type Store struct {
	root string
	mu   sync.RWMutex
	// comps maps a component's name to its versions, by version.
	comps map[string]map[string]Version
	// bindings is bindings.json, in the file's order.
	bindings []uireg.Binding
}

// Component is one entry of the index: a name, and its versions,
// lowest first.
type Component struct {
	Name     string   `json:"name"`
	Versions []string `json:"versions"`
}

// index is the shape of index.json, and of GET /v1/index.json. It is
// an object and not a bare list, so the file can take a second field
// later without changing its readers.
type index struct {
	Components []Component `json:"components"`
}

// Open reads a registry's tree and holds the index in memory. It
// makes the root and its two directories when they are absent, so a
// fresh root is a legal empty registry. Nothing is cached that a
// restart would not rebuild.
func Open(root string) (*Store, error) {
	var (
		s = &Store{
			root:  root,
			comps: map[string]map[string]Version{},
		}
		err error
	)
	if root == "" {
		return nil, fmt.Errorf("the registry root is empty")
	}
	for _, d := range []string{filepath.Join("blobs", "sha256"), "c"} {
		if err = os.MkdirAll(filepath.Join(root, d), 0o755); err != nil {
			return nil, err
		}
	}
	if err = s.readTree(); err != nil {
		return nil, err
	}
	if s.bindings, err = readBindings(root); err != nil {
		return nil, err
	}
	if err = s.writeIndex(); err != nil {
		return nil, err
	}
	return s, nil
}

// Root is the directory the store reads and writes.
func (s *Store) Root() string {
	return s.root
}

// readTree reads every version under c/. It refuses a name or a
// version that is not the form the store writes, so a hand-made
// directory is reported at the start and not at the first resolve.
func (s *Store) readTree() error {
	var (
		names    []os.DirEntry
		versions []os.DirEntry
		v        Version
		err      error
	)
	if names, err = os.ReadDir(filepath.Join(s.root, "c")); err != nil {
		return err
	}
	for _, n := range names {
		if !n.IsDir() {
			continue
		}
		if err = CheckName(n.Name()); err != nil {
			return fmt.Errorf("%s/c holds %q: %w", s.root, n.Name(), err)
		}
		if versions, err = os.ReadDir(filepath.Join(s.root, "c", n.Name())); err != nil {
			return err
		}
		s.comps[n.Name()] = map[string]Version{}
		for _, ver := range versions {
			if !ver.IsDir() {
				continue
			}
			if err = CheckVersion(ver.Name()); err != nil {
				return fmt.Errorf("%s/c/%s holds %q: %w", s.root, n.Name(), ver.Name(), err)
			}
			if v, err = s.readVersion(n.Name(), ver.Name()); err != nil {
				return err
			}
			s.comps[n.Name()][ver.Name()] = v
		}
	}
	return nil
}

// readVersion reads one version's manifest.json and files.json.
func (s *Store) readVersion(name, ver string) (Version, error) {
	var (
		out  Version
		dir  = filepath.Join(s.root, "c", name, ver)
		data []byte
		err  error
	)
	if data, err = os.ReadFile(filepath.Join(dir, "manifest.json")); err != nil {
		return out, err
	}
	if err = gojson.Unmarshal(data, &out.Manifest, uireg.Decode_Manifest); err != nil {
		return out, fmt.Errorf("%s/manifest.json: %w", dir, err)
	}
	if data, err = os.ReadFile(filepath.Join(dir, "files.json")); err != nil {
		return out, err
	}
	if err = json.Unmarshal(data, &out.Files); err != nil {
		return out, fmt.Errorf("%s/files.json: %w", dir, err)
	}
	return out, nil
}

// Put writes one version: the blobs, then files.json, then
// manifest.json, then the memory and index.json. It refuses a second
// publish of a name and a version, with the hash it holds.
//
// files maps a member's path to its bytes, and it must hold exactly
// the members the manifest names. A member the manifest does not name
// could never be fetched, and a member it names and files leaves out
// would be a dangling blob, so both are refused.
func (s *Store) Put(m uireg.Manifest, files map[string][]byte) error {
	var (
		refs  []uireg.FileRef
		dir   string
		data  []byte
		known = map[string]bool{}
		paths = map[string]string{}
		held  Version
		ok    bool
		err   error
	)
	if err = CheckName(m.Name); err != nil {
		return err
	}
	if err = CheckVersion(m.Version); err != nil {
		return err
	}
	refs = members(m)
	for _, r := range refs {
		if _, ok = files[r.Path]; !ok {
			return fmt.Errorf("the manifest names %q and the publish holds no such member", r.Path)
		}
		known[r.Path] = true
		if err = checkMember(r, files[r.Path]); err != nil {
			return err
		}
	}
	for p := range files {
		if !known[p] {
			return fmt.Errorf("the publish holds the member %q and the manifest does not name it", p)
		}
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	if held, ok = s.comps[m.Name][m.Version]; ok {
		return &DuplicateError{
			Name:    m.Name,
			Version: m.Version,
			Sha256:  held.Manifest.JsModule.Sha256,
		}
	}
	for _, r := range refs {
		if _, err = writeBlob(s.root, r.Sha256, files[r.Path]); err != nil {
			return err
		}
	}
	dir = filepath.Join(s.root, "c", m.Name, m.Version)
	if err = os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	for _, r := range refs {
		paths[r.Path] = r.Sha256
	}
	if data, err = json.MarshalIndent(paths, "", "  "); err != nil {
		return err
	}
	if err = writeAtomic(filepath.Join(dir, "files.json"), append(data, '\n')); err != nil {
		return err
	}
	if data, err = gojson.Marshal(&m, uireg.Encode_Manifest); err != nil {
		return err
	}
	if data, err = indentJSON(data); err != nil {
		return err
	}
	if err = writeAtomic(filepath.Join(dir, "manifest.json"), data); err != nil {
		return err
	}
	if s.comps[m.Name] == nil {
		s.comps[m.Name] = map[string]Version{}
	}
	s.comps[m.Name][m.Version] = Version{
		Manifest: m,
		Files:    paths,
	}
	return s.writeIndex()
}

// members is every file a manifest names: the module, the styles if
// it has them, and each .adl. The order is the order Put writes the
// blobs in.
func members(m uireg.Manifest) []uireg.FileRef {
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

// checkMember answers whether the bytes are the ones the FileRef
// describes. The publisher writes the hash and the size, so the store
// checks both before it believes either.
func checkMember(r uireg.FileRef, data []byte) error {
	var got = HashBytes(data)
	if r.Path == "" {
		return fmt.Errorf("a member of the manifest has an empty path")
	}
	if got != r.Sha256 {
		return fmt.Errorf("the member %q hashes to %s, and the manifest says %s", r.Path, got, r.Sha256)
	}
	if r.Size != uint64(len(data)) {
		return fmt.Errorf("the member %q is %d bytes, and the manifest says %d", r.Path, len(data), r.Size)
	}
	return nil
}

// Get reads one version by its name and its version.
func (s *Store) Get(name, version string) (Version, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.getLocked(name, version)
}

// getLocked is Get with the lock already held.
func (s *Store) getLocked(name, version string) (Version, error) {
	var (
		v  Version
		ok bool
	)
	if v, ok = s.comps[name][version]; !ok {
		return v, fmt.Errorf("%w: %s %s", ErrNotFound, name, version)
	}
	return v.clone(), nil
}

// Latest reads the highest version of a component that the range
// matches. The four written forms of a range are in semver.go.
func (s *Store) Latest(name, versionRange string) (Version, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	var (
		v   string
		err error
	)
	if v, err = s.latestLocked(name, versionRange); err != nil {
		return Version{}, err
	}
	return s.getLocked(name, v)
}

// latestLocked answers the highest version of a component that the
// range matches, as its written text. Resolve holds the read lock
// already, so the walk has one home and takes the lock in neither
// place.
func (s *Store) latestLocked(name, rng string) (string, error) {
	var (
		r     versionRange
		best  version
		found bool
		v     version
		err   error
	)
	if r, err = parseRange(rng); err != nil {
		return "", err
	}
	for text := range s.comps[name] {
		if v, err = parseVersion(text); err != nil {
			continue
		}
		if !r.matches(v) {
			continue
		}
		if !found || v.compare(best) > 0 {
			best, found = v, true
		}
	}
	if !found {
		return "", fmt.Errorf("%w: %s in %s", ErrNotFound, name, rng)
	}
	return best.String(), nil
}

// File reads one member of one version. The path is looked up in
// files.json and the bytes come from the blob that line names, so no
// path from a request is ever joined onto a directory, prd section
// 13.7.
func (s *Store) File(name, version, path string) ([]byte, error) {
	var (
		v    Version
		hash string
		ok   bool
		err  error
	)
	s.mu.RLock()
	defer s.mu.RUnlock()
	if v, err = s.getLocked(name, version); err != nil {
		return nil, err
	}
	if hash, ok = v.Files[path]; !ok {
		return nil, fmt.Errorf("%w: %s %s holds no member %q", ErrNotFound, name, version, path)
	}
	return readBlob(s.root, hash)
}

// Index is every component and its versions, by name. It is what
// index.json holds and what GET /v1/index.json answers.
func (s *Store) Index() []Component {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.indexLocked()
}

// indexLocked is Index with the lock already held.
func (s *Store) indexLocked() []Component {
	var out = []Component{}
	for name, versions := range s.comps {
		var c = Component{
			Name:     name,
			Versions: []string{},
		}
		for v := range versions {
			c.Versions = append(c.Versions, v)
		}
		slices.SortFunc(c.Versions, compareVersionText)
		out = append(out, c)
	}
	slices.SortFunc(out, func(a, b Component) int {
		return cmpString(a.Name, b.Name)
	})
	return out
}

// writeIndex writes index.json from the memory. The file is derived,
// so Open rebuilds it and never reads it: it is there for the person
// who reads a registry by hand. The caller holds the write lock, or
// holds the store alone, as Open does.
func (s *Store) writeIndex() error {
	var (
		data []byte
		err  error
	)
	if data, err = json.MarshalIndent(index{
		Components: s.indexLocked(),
	}, "", "  "); err != nil {
		return err
	}
	return writeAtomic(filepath.Join(s.root, "index.json"), append(data, '\n'))
}

// clone copies a version's map, so a caller cannot change the index
// the store holds.
func (v Version) clone() Version {
	var out = Version{
		Manifest: v.Manifest,
		Files:    make(map[string]string, len(v.Files)),
	}
	for k, h := range v.Files {
		out.Files[k] = h
	}
	return out
}

// compareVersionText orders two versions by their numbers, and falls
// back to the text for a version the store cannot parse.
func compareVersionText(a, b string) int {
	var (
		va  version
		vb  version
		err error
	)
	if va, err = parseVersion(a); err != nil {
		return cmpString(a, b)
	}
	if vb, err = parseVersion(b); err != nil {
		return cmpString(a, b)
	}
	return va.compare(vb)
}

// cmpString is strings.Compare, as a name this package's sorts read
// the same way.
func cmpString(a, b string) int {
	switch {
	case a < b:
		return -1
	case a > b:
		return 1
	}
	return 0
}

// indentJSON lays out the bytes the ADL encoder wrote, and ends them
// with a newline. The encoder writes one line, and a person reads a
// registry by hand, so every JSON file the store writes is indented.
// The value is the same either way: the layout is not the content.
func indentJSON(data []byte) ([]byte, error) {
	var (
		out bytes.Buffer
		err error
	)
	if err = json.Indent(&out, data, "", "  "); err != nil {
		return nil, err
	}
	out.WriteByte('\n')
	return out.Bytes(), nil
}

// writeAtomic writes a file through a temporary file in the same
// directory and a rename. Every file the store writes goes through
// it: a half-written manifest, files.json or binding table is worse
// than a lost one, prd section 6.
func writeAtomic(path string, data []byte) error {
	var (
		f   *os.File
		err error
	)
	if f, err = os.CreateTemp(filepath.Dir(path), "."+filepath.Base(path)+".tmp"); err != nil {
		return err
	}
	defer os.Remove(f.Name())
	if _, err = f.Write(data); err != nil {
		f.Close()
		return err
	}
	if err = f.Sync(); err != nil {
		f.Close()
		return err
	}
	if err = f.Close(); err != nil {
		return err
	}
	if err = os.Chmod(f.Name(), 0o644); err != nil {
		return err
	}
	return os.Rename(f.Name(), path)
}
