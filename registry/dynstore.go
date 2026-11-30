package registry

import (
	"bytes"
	"fmt"
	"slices"
	"strings"
	"sync"

	"github.com/adl-lang/adl-go/adl/gojson"

	"github.com/wxio/uireg/registry/adl/uireg"
)

// dynFloor is the smallest upload cap [DynStore.Add] derives its
// [Limits] from. The caps guard the ratio of a decompression bomb, not
// the size of a real package, so a small archive still gets room to
// decompress: one MiB in gives eight MiB out, which no real package
// nears.
const dynFloor = 1 << 20

// DynStore is the dynamic store of
// docs/features/005-embeddable-library prd section 2: a [Store] the
// host application feeds at run time, from its own model or rules.
//
// [DynStore.Add] takes one packed component — the gzipped tar `uireg
// pack` writes and the publish route reads — with the bindings it
// answers. [DynStore.Remove] takes the name and the version back. The
// store holds bytes in memory and nothing on disk: a restart empties
// it, and that is its contract — the host's model is the durable copy,
// and the host re-hands what it wants served.
//
// The store takes bytes. A boundary that carries text wraps them in
// base64, and unwraps them before the Add: that wrapper is the
// caller's (feature 009, the wasm host).
//
// Every method is safe to call from more than one goroutine: a read
// takes the read lock, and Add and Remove hold the write lock.
type DynStore struct {
	mu sync.RWMutex
	// comps maps a component's name to its versions, by version.
	comps map[string]map[string]dynVersion
	// bindings is the table, in the order the adds built it. A key has
	// one binding: an Add that names a held key replaces the entry, and
	// the key then belongs to the new version.
	bindings []dynBinding
}

// DynStore is a [Store]. It is not a [Writer]: Add and Remove are the
// host's own surface, and no publish route writes into it.
var _ Store = (*DynStore)(nil)

// dynVersion is one added package: its manifest, and its members'
// bytes, manifest.json taken out.
type dynVersion struct {
	manifest uireg.Manifest
	files    map[string][]byte
}

// dynBinding is one line of the table, with the version whose Add put
// it there, so a Remove takes back what that Add bound and no more.
type dynBinding struct {
	binding uireg.Binding
	name    string
	version string
}

// NewDynStore is an empty dynamic store.
func NewDynStore() *DynStore {
	return &DynStore{
		comps: map[string]map[string]dynVersion{},
	}
}

// Add puts one packed component in the store, with the bindings it
// answers.
//
// archive is the gzipped tar of `uireg pack`: `manifest.json`, and the
// members it names. The digests are checked whole before a byte is
// served — [CheckMembers], the one verifier of every store — and a
// mismatch refuses the archive whole, with the member named. Nothing
// of a refused archive is kept.
//
// Each binding must name the added component: the bindings travel with
// the package, and a binding that points elsewhere is a defect of the
// hand-over. A key a former Add bound is rebound to this one. A name
// and a version the store holds already is a [DuplicateError], as it
// is at every store: a version is immutable, in memory too.
//
// It answers the manifest it kept, so the caller holds the name and
// the version a Remove takes.
func (s *DynStore) Add(archive []byte, bindings []uireg.Binding) (uireg.Manifest, error) {
	var (
		v = dynVersion{
			files: map[string][]byte{},
		}
		files map[string][]byte
		data  []byte
		held  dynVersion
		ok    bool
		err   error
	)
	if files, err = Unpack(bytes.NewReader(archive), dynLimits(len(archive))); err != nil {
		return uireg.Manifest{}, fmt.Errorf("the dynamic store: %w", err)
	}
	if data, ok = files[manifestMember]; !ok {
		return uireg.Manifest{}, fmt.Errorf(
			"the dynamic store: the package holds no %s", manifestMember,
		)
	}
	if err = gojson.Unmarshal(data, &v.manifest, uireg.Decode_Manifest); err != nil {
		return uireg.Manifest{}, fmt.Errorf(
			"the dynamic store: %s is not a Manifest: %w", manifestMember, err,
		)
	}
	if err = CheckName(v.manifest.Name); err != nil {
		return uireg.Manifest{}, fmt.Errorf("the dynamic store: %w", err)
	}
	if err = CheckVersion(v.manifest.Version); err != nil {
		return uireg.Manifest{}, fmt.Errorf("the dynamic store: %w", err)
	}
	if err = CheckMembers(v.manifest, files); err != nil {
		return uireg.Manifest{}, fmt.Errorf(
			"the dynamic store: %s %s: %w", v.manifest.Name, v.manifest.Version, err,
		)
	}
	for _, b := range bindings {
		if b.Component != v.manifest.Name {
			return uireg.Manifest{}, fmt.Errorf(
				"the dynamic store: a binding names %s, and the add holds %s",
				b.Component, v.manifest.Name,
			)
		}
		if err = CheckRange(b.VersionRange); err != nil {
			return uireg.Manifest{}, fmt.Errorf("the dynamic store: %w", err)
		}
	}
	delete(files, manifestMember)
	v.files = files

	s.mu.Lock()
	defer s.mu.Unlock()

	if held, ok = s.comps[v.manifest.Name][v.manifest.Version]; ok {
		return uireg.Manifest{}, &DuplicateError{
			Name:    v.manifest.Name,
			Version: v.manifest.Version,
			Sha256:  held.manifest.JsModule.Sha256,
		}
	}
	if s.comps[v.manifest.Name] == nil {
		s.comps[v.manifest.Name] = map[string]dynVersion{}
	}
	s.comps[v.manifest.Name][v.manifest.Version] = v
	for _, b := range bindings {
		s.bindLocked(dynBinding{
			binding: b,
			name:    v.manifest.Name,
			version: v.manifest.Version,
		})
	}
	return v.manifest, nil
}

// bindLocked puts one line in the table: a held key's entry is
// replaced, a new key's is appended. The caller holds the write lock.
func (s *DynStore) bindLocked(d dynBinding) {
	var key = KeyOf(d.binding)
	for i, held := range s.bindings {
		if KeyOf(held.binding) == key {
			s.bindings[i] = d
			return
		}
	}
	s.bindings = append(s.bindings, d)
}

// Remove takes one version out of the store, with the bindings its Add
// put in the table and still owns. It answers whether the store held
// the version. A removed version misses on the next resolve; the bytes
// are gone with it.
func (s *DynStore) Remove(name, version string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	var (
		kept = s.bindings[:0]
		ok   bool
	)
	if _, ok = s.comps[name][version]; !ok {
		return false
	}
	delete(s.comps[name], version)
	if len(s.comps[name]) == 0 {
		delete(s.comps, name)
	}
	for _, d := range s.bindings {
		if d.name == name && d.version == version {
			continue
		}
		kept = append(kept, d)
	}
	s.bindings = kept
	return true
}

// dynLimits is the caps an Add reads its archive with: [LimitsFor]
// over the archive's own length, floored at [dynFloor]. The host
// handed the bytes, so the compressed size is the known quantity, and
// the caps guard the decompression ratio alone.
func dynLimits(size int) Limits {
	if size < dynFloor {
		size = dynFloor
	}
	return LimitsFor(int64(size))
}

// Index is every component and its versions, by name.
func (s *DynStore) Index() ([]Component, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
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

// Bindings is the table, in the order the adds built it. The caller
// gets a copy, so it cannot change the table the store holds.
func (s *DynStore) Bindings() ([]uireg.Binding, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.bindingsLocked(), nil
}

// bindingsLocked is the table as a plain list. The caller holds a
// lock.
func (s *DynStore) bindingsLocked() []uireg.Binding {
	var out = make([]uireg.Binding, 0, len(s.bindings))
	for _, d := range s.bindings {
		out = append(out, d.binding)
	}
	return out
}

// Manifest reads one version's manifest.
func (s *DynStore) Manifest(name, version string) (uireg.Manifest, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	var (
		v  dynVersion
		ok bool
	)
	if v, ok = s.comps[name][version]; !ok {
		return uireg.Manifest{}, fmt.Errorf("%w: %s %s", ErrNotFound, name, version)
	}
	return v.manifest, nil
}

// Member reads one member of one version. The path is looked up in the
// members the Add verified, so the bytes are the digests' already.
func (s *DynStore) Member(name, version, path string) ([]byte, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	var (
		v    dynVersion
		data []byte
		ok   bool
	)
	if v, ok = s.comps[name][version]; !ok {
		return nil, fmt.Errorf("%w: %s %s", ErrNotFound, name, version)
	}
	if data, ok = v.files[path]; !ok {
		return nil, fmt.Errorf("%w: %s %s holds no member %q", ErrNotFound, name, version, path)
	}
	return data, nil
}

// Resolve answers one Ask through [Resolve], the resolution rule
// written once for every store, over this store's bindings and
// versions.
func (s *DynStore) Resolve(ask uireg.Ask) (uireg.Answer, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return Resolve(ask, s.bindingsLocked(), s.versionsOfLocked), nil
}

// versionsOfLocked is the [VersionsOf] of this store: one component's
// manifests, by version. The caller holds the read lock.
func (s *DynStore) versionsOfLocked(name string) map[string]uireg.Manifest {
	var out = make(map[string]uireg.Manifest, len(s.comps[name]))
	for text, v := range s.comps[name] {
		out[text] = v.manifest
	}
	return out
}
