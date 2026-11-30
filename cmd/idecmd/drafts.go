// The draft store of 010 prd section 2, under `--root`: one directory
// per draft — the virtual file set of 001 section 5 as plain files,
// plus the last build's result under dist/. The layout is a component
// directory, the same one `uireg new` writes and `uireg pack` reads,
// so a person inspects a draft with ls and go/pack packs it unchanged:
//
//	<root>/<id>/
//	  draft.json    the change counter; this file alone is the store's
//	  uireg.json    the manifest, a member of the file set
//	  src/…         the sources, members of the file set
//	  adl/…         the ADL, members of the file set
//	  dist/         the last build: component.js, component.css,
//	                and build.json (the hashes, or the errors)
//
// Everything except draft.json and dist/ is the file set. The routes
// are CRUD over that, plus the build and its artifacts:
//
//	GET    /v1/drafts.json                 every draft: id, counter, built
//	POST   /v1/drafts.json                 create one; 201, or 409
//	GET    /v1/drafts/{id}/files.json      the set, with its counter
//	PUT    /v1/drafts/{id}/files           replace the set; the counter rule
//	DELETE /v1/drafts/{id}                 remove the draft; 204
//	POST   /v1/drafts/{id}/build           build and persist the result
//	GET    /v1/drafts/{id}/build.json      the last build's record
//	GET    /v1/drafts/{id}/build/{member}  component.js or component.css
//	POST   /v1/drafts/{id}/publish         publish.go holds it
//
// **Concurrency is last-write-wins with a change counter**, prd
// section 2: a write carries the counter it last read and always
// wins, and the answer says `stale: true` where another write landed
// in between. The counter makes the race visible; a merge story waits
// for evidence it is needed. The resolve path never sees a draft, 002
// section 4: no route here resolves, and the registry never reads
// this directory.
package idecmd

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"sort"
	"strings"
	"sync"

	"github.com/wxio/uireg/registry/pack"
	"github.com/wxio/uireg/registry"
)

// draftsPath is the collection route: the list, and the create.
const draftsPath = "/v1/drafts.json"

// draftMetaFile is the one file in a draft that is the store's own:
// the change counter. It is not a member of the file set, and a write
// that names it is refused.
const draftMetaFile = "draft.json"

// buildRecordFile is the last build's record, inside dist/: the
// hashes of a success, or the error list of a failure.
const buildRecordFile = "build.json"

// draftMaxBytes bounds one draft request's body, as buildMaxBytes
// bounds a build's: a draft is a component's editable sources.
const draftMaxBytes = buildMaxBytes

// draftStore is the drafts directory. The mutex serializes every
// write, so two callers cannot interleave a replace.
type draftStore struct {
	root string
	mu   sync.Mutex
}

// openDrafts is the store over one root, or nil where the root is
// empty — the routes then answer 503 and name the flag. The directory
// is made by the first write, not here, so a service that is never
// asked for a draft leaves no directory behind.
func openDrafts(root string) *draftStore {
	if root == "" {
		return nil
	}
	return &draftStore{
		root: root,
	}
}

// draftMeta is draft.json: the change counter, and nothing else. The
// file set and the build live as plain files beside it.
type draftMeta struct {
	Counter uint64 `json:"counter"`
}

// draftInfo is one line of the list: the id, the counter the page
// polls, and whether a build's module is there to publish.
type draftInfo struct {
	ID      string `json:"id"`
	Counter uint64 `json:"counter"`
	Built   bool   `json:"built"`
}

// buildRecord is dist/build.json: what the last build came to. A
// success carries the hashes; a failure carries the errors and no
// hash. The bytes themselves are beside it, as component.js and
// component.css.
type buildRecord struct {
	JSHash  string       `json:"jsHash,omitempty"`
	CSSHash string       `json:"cssHash,omitempty"`
	Errors  []buildError `json:"errors,omitempty"`
}

// errNoDraft says a draft id is not in the store.
var errNoDraft = errors.New("the draft is not here")

// errDraftExists says a create named an id that is taken.
var errDraftExists = errors.New("the draft is already here")

// checkDraftID refuses an id that is not a component name's form. The
// id is a directory under the root, and the name rule is the one the
// registry holds, so an id cannot climb out and a draft named after
// its component needs no second rule.
func checkDraftID(id string) error {
	var err error
	if err = registry.CheckName(id); err != nil {
		return fmt.Errorf("a draft id is a component name: %w", err)
	}
	return nil
}

// checkDraftFiles refuses a file set the store must not write: a path
// the registry's own rule refuses, the store's meta file, or anything
// under dist/, which belongs to the build.
func checkDraftFiles(files map[string]string) error {
	var err error
	if len(files) == 0 {
		return fmt.Errorf("the file set is empty")
	}
	for name := range files {
		if err = registry.CheckPath(name); err != nil {
			return err
		}
		if name == draftMetaFile {
			return fmt.Errorf("%q is the store's own file, not a member of the set", name)
		}
		if name == pack.DistDir || strings.HasPrefix(name, pack.DistDir+"/") {
			return fmt.Errorf("%q is under %s/, which belongs to the build", name, pack.DistDir)
		}
	}
	return nil
}

// dir is one draft's directory. The id went through checkDraftID, so
// the join cannot climb out of the root.
func (d *draftStore) dir(id string) string {
	return filepath.Join(d.root, id)
}

// readMeta reads one draft's counter. A draft with no draft.json is
// not a draft, whatever else its directory holds.
func (d *draftStore) readMeta(id string) (draftMeta, error) {
	var (
		meta draftMeta
		data []byte
		err  error
	)
	if data, err = os.ReadFile(filepath.Join(d.dir(id), draftMetaFile)); err != nil {
		if os.IsNotExist(err) {
			return meta, errNoDraft
		}
		return meta, err
	}
	if err = json.Unmarshal(data, &meta); err != nil {
		return meta, fmt.Errorf("%s of %q: %w", draftMetaFile, id, err)
	}
	return meta, nil
}

// writeMeta writes one draft's counter.
func (d *draftStore) writeMeta(id string, meta draftMeta) error {
	var (
		data []byte
		err  error
	)
	if data, err = json.MarshalIndent(meta, "", "  "); err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(d.dir(id), draftMetaFile), append(data, '\n'), 0o644)
}

// list is every draft, by id. A root that is not there yet is an
// empty store, not an error: the first write makes it.
func (d *draftStore) list() ([]draftInfo, error) {
	var (
		out     = []draftInfo{}
		entries []os.DirEntry
		err     error
	)
	if entries, err = os.ReadDir(d.root); err != nil {
		if os.IsNotExist(err) {
			return out, nil
		}
		return nil, err
	}
	for _, e := range entries {
		var (
			meta    draftMeta
			metaErr error
		)
		if !e.IsDir() {
			continue
		}
		// A directory with no draft.json is not a draft; step over it
		// rather than fail the list on a stray directory.
		if meta, metaErr = d.readMeta(e.Name()); metaErr != nil {
			continue
		}
		out = append(out, draftInfo{
			ID:      e.Name(),
			Counter: meta.Counter,
			Built:   d.built(e.Name()),
		})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out, nil
}

// built says the last build's module is there to publish.
func (d *draftStore) built(id string) bool {
	var _, err = os.Stat(filepath.Join(d.dir(id), pack.DistDir, pack.ModuleMember))
	return err == nil
}

// create makes one draft: the directory, the file set, and a counter
// at 1. An id that is taken is errDraftExists.
func (d *draftStore) create(id string, files map[string]string) (uint64, error) {
	var err error
	d.mu.Lock()
	defer d.mu.Unlock()
	if _, err = d.readMeta(id); err == nil {
		return 0, errDraftExists
	} else if !errors.Is(err, errNoDraft) {
		return 0, err
	}
	if err = os.MkdirAll(d.dir(id), 0o755); err != nil {
		return 0, err
	}
	if err = d.writeSet(id, files); err != nil {
		return 0, err
	}
	if err = d.writeMeta(id, draftMeta{
		Counter: 1,
	}); err != nil {
		return 0, err
	}
	return 1, nil
}

// replace writes the whole set over the old one — last write wins —
// and moves the counter. It answers the new counter, and whether the
// write was stale: the caller's counter was not the stored one, so
// another write landed since the caller last read.
func (d *draftStore) replace(id string, carried uint64, files map[string]string) (uint64, bool, error) {
	var (
		meta  draftMeta
		stale bool
		err   error
	)
	d.mu.Lock()
	defer d.mu.Unlock()
	if meta, err = d.readMeta(id); err != nil {
		return 0, false, err
	}
	stale = carried != meta.Counter
	if err = d.clearSet(id); err != nil {
		return 0, false, err
	}
	if err = d.writeSet(id, files); err != nil {
		return 0, false, err
	}
	meta.Counter++
	if err = d.writeMeta(id, meta); err != nil {
		return 0, false, err
	}
	return meta.Counter, stale, nil
}

// writeSet writes each member of the set as a plain file. The paths
// went through checkDraftFiles.
func (d *draftStore) writeSet(id string, files map[string]string) error {
	var (
		dir = d.dir(id)
		err error
	)
	for name, text := range files {
		var full = filepath.Join(dir, filepath.FromSlash(name))
		if err = os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
			return err
		}
		if err = os.WriteFile(full, []byte(text), 0o644); err != nil {
			return err
		}
	}
	return nil
}

// clearSet removes every member of the file set: everything in the
// draft's directory except the store's meta file and the build's
// dist/.
func (d *draftStore) clearSet(id string) error {
	var (
		dir     = d.dir(id)
		entries []os.DirEntry
		err     error
	)
	if entries, err = os.ReadDir(dir); err != nil {
		return err
	}
	for _, e := range entries {
		if e.Name() == draftMetaFile || e.Name() == pack.DistDir {
			continue
		}
		if err = os.RemoveAll(filepath.Join(dir, e.Name())); err != nil {
			return err
		}
	}
	return nil
}

// readSet reads the file set back: every plain file except the meta
// file and dist/.
func (d *draftStore) readSet(id string) (map[string]string, error) {
	var (
		dir   = d.dir(id)
		files = map[string]string{}
		err   error
	)
	if _, err = d.readMeta(id); err != nil {
		return nil, err
	}
	if err = filepath.WalkDir(dir, func(name string, entry fs.DirEntry, walkErr error) error {
		var (
			rel  string
			data []byte
			err2 error
		)
		if walkErr != nil {
			return walkErr
		}
		if rel, err2 = filepath.Rel(dir, name); err2 != nil {
			return err2
		}
		rel = filepath.ToSlash(rel)
		if entry.IsDir() {
			if rel == pack.DistDir {
				return fs.SkipDir
			}
			return nil
		}
		if rel == draftMetaFile {
			return nil
		}
		if data, err2 = os.ReadFile(name); err2 != nil {
			return err2
		}
		files[rel] = string(data)
		return nil
	}); err != nil {
		return nil, err
	}
	return files, nil
}

// remove deletes one draft whole: the set, the build, the meta file.
func (d *draftStore) remove(id string) error {
	var err error
	d.mu.Lock()
	defer d.mu.Unlock()
	if _, err = d.readMeta(id); err != nil {
		return err
	}
	return os.RemoveAll(d.dir(id))
}

// saveBuild persists one build's result under dist/: the members and
// the record of a success, or the record of a failure with the stale
// members removed — dist/ always says what the last build said, and
// publish refuses a draft whose last build failed because the module
// is not there.
func (d *draftStore) saveBuild(id string, res buildResponse) error {
	var (
		dist = filepath.Join(d.dir(id), pack.DistDir)
		rec  = buildRecord{
			JSHash:  res.JSHash,
			CSSHash: res.CSSHash,
			Errors:  res.Errors,
		}
		data []byte
		err  error
	)
	d.mu.Lock()
	defer d.mu.Unlock()
	if _, err = d.readMeta(id); err != nil {
		return err
	}
	if err = os.MkdirAll(dist, 0o755); err != nil {
		return err
	}
	if len(res.Errors) > 0 {
		if err = os.RemoveAll(filepath.Join(dist, pack.ModuleMember)); err != nil {
			return err
		}
		if err = os.RemoveAll(filepath.Join(dist, pack.StylesMember)); err != nil {
			return err
		}
	} else {
		if err = os.WriteFile(filepath.Join(dist, pack.ModuleMember), []byte(res.JS), 0o644); err != nil {
			return err
		}
		if res.CSS == "" {
			if err = os.RemoveAll(filepath.Join(dist, pack.StylesMember)); err != nil {
				return err
			}
		} else if err = os.WriteFile(filepath.Join(dist, pack.StylesMember), []byte(res.CSS), 0o644); err != nil {
			return err
		}
	}
	if data, err = json.MarshalIndent(rec, "", "  "); err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(dist, buildRecordFile), append(data, '\n'), 0o644)
}

// readBuild reads the last build's record. A draft that was never
// built has none, which the handler answers as a 404.
func (d *draftStore) readBuild(id string) (buildRecord, error) {
	var (
		rec  buildRecord
		data []byte
		err  error
	)
	if _, err = d.readMeta(id); err != nil {
		return rec, err
	}
	if data, err = os.ReadFile(filepath.Join(d.dir(id), pack.DistDir, buildRecordFile)); err != nil {
		return rec, err
	}
	if err = json.Unmarshal(data, &rec); err != nil {
		return rec, fmt.Errorf("%s of %q: %w", buildRecordFile, id, err)
	}
	return rec, nil
}

// artifact reads one built member's bytes. The member is one of the
// two names the build writes; anything else is refused before the
// disk is asked.
func (d *draftStore) artifact(id, member string) ([]byte, error) {
	var err error
	if member != pack.ModuleMember && member != pack.StylesMember {
		return nil, fmt.Errorf(
			"%q is not a build artifact; the build writes %s and %s",
			member, pack.ModuleMember, pack.StylesMember,
		)
	}
	if _, err = d.readMeta(id); err != nil {
		return nil, err
	}
	return os.ReadFile(filepath.Join(d.dir(id), pack.DistDir, member))
}

// --- the handlers ---------------------------------------------------

// withDrafts refuses a draft route where the service has no root. The
// default `--root` is ./drafts, so this answers only where the flag
// was emptied on purpose.
func (s *site) withDrafts(h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if s.drafts == nil {
			s.fail(w, r, http.StatusServiceUnavailable,
				fmt.Errorf("the service was started with no --root; the draft store needs one (010 prd section 2)"))
			return
		}
		h(w, r)
	}
}

// draftID reads and checks the route's {id}. The error, when there is
// one, was already answered.
func (s *site) draftID(w http.ResponseWriter, r *http.Request) (string, bool) {
	var (
		id  = r.PathValue("id")
		err error
	)
	// The mux keeps a path value escaped as the request wrote it.
	if unescaped, unErr := url.PathUnescape(id); unErr == nil {
		id = unescaped
	}
	if err = checkDraftID(id); err != nil {
		s.fail(w, r, http.StatusBadRequest, err)
		return "", false
	}
	return id, true
}

// draftErr answers one store error with its status: a missing draft
// is a 404 that names the id, the rest a 500.
func (s *site) draftErr(w http.ResponseWriter, r *http.Request, id string, err error) {
	if errors.Is(err, errNoDraft) {
		s.fail(w, r, http.StatusNotFound, fmt.Errorf("the draft %q is not here", id))
		return
	}
	s.fail(w, r, http.StatusInternalServerError, err)
}

// serveDraftList answers GET /v1/drafts.json: every draft, sorted by
// id. The body is an object, as the index is, so the route can take a
// second field without changing its readers.
func (s *site) serveDraftList(w http.ResponseWriter, r *http.Request) {
	var (
		drafts []draftInfo
		err    error
	)
	if drafts, err = s.drafts.list(); err != nil {
		s.fail(w, r, http.StatusInternalServerError, err)
		return
	}
	s.writeDraftJSON(w, r, http.StatusOK, struct {
		Drafts []draftInfo `json:"drafts"`
	}{
		Drafts: drafts,
	})
}

// draftCreateRequest is POST /v1/drafts.json's body: the id, and the
// first file set.
type draftCreateRequest struct {
	ID    string            `json:"id"`
	Files map[string]string `json:"files"`
}

// serveDraftCreate answers POST /v1/drafts.json: 201 with the first
// counter, or 409 where the id is taken.
func (s *site) serveDraftCreate(w http.ResponseWriter, r *http.Request) {
	var (
		req     draftCreateRequest
		counter uint64
		err     error
	)
	if err = s.readDraftBody(w, r, &req); err != nil {
		return
	}
	if err = checkDraftID(req.ID); err != nil {
		s.fail(w, r, http.StatusBadRequest, err)
		return
	}
	if err = checkDraftFiles(req.Files); err != nil {
		s.fail(w, r, http.StatusBadRequest, err)
		return
	}
	if counter, err = s.drafts.create(req.ID, req.Files); err != nil {
		if errors.Is(err, errDraftExists) {
			s.fail(w, r, http.StatusConflict, fmt.Errorf("the draft %q is already here; PUT its files instead", req.ID))
			return
		}
		s.fail(w, r, http.StatusInternalServerError, err)
		return
	}
	s.writeDraftJSON(w, r, http.StatusCreated, struct {
		ID      string `json:"id"`
		Counter uint64 `json:"counter"`
	}{
		ID:      req.ID,
		Counter: counter,
	})
}

// serveDraftFiles answers GET /v1/drafts/{id}/files.json: the set and
// the counter the next write carries.
func (s *site) serveDraftFiles(w http.ResponseWriter, r *http.Request) {
	var (
		id    string
		ok    bool
		meta  draftMeta
		files map[string]string
		err   error
	)
	if id, ok = s.draftID(w, r); !ok {
		return
	}
	if meta, err = s.drafts.readMeta(id); err != nil {
		s.draftErr(w, r, id, err)
		return
	}
	if files, err = s.drafts.readSet(id); err != nil {
		s.draftErr(w, r, id, err)
		return
	}
	s.writeDraftJSON(w, r, http.StatusOK, struct {
		ID      string            `json:"id"`
		Counter uint64            `json:"counter"`
		Files   map[string]string `json:"files"`
	}{
		ID:      id,
		Counter: meta.Counter,
		Files:   files,
	})
}

// draftWriteRequest is PUT /v1/drafts/{id}/files' body: the counter
// the caller last read, and the whole set.
type draftWriteRequest struct {
	Counter *uint64           `json:"counter"`
	Files   map[string]string `json:"files"`
}

// serveDraftWrite answers PUT /v1/drafts/{id}/files. The write always
// wins — last write wins, prd section 2 — and the answer carries the
// new counter, with `stale: true` where another write landed since
// the caller last read. A body with no counter is refused: the
// counter is what makes the race visible, so a write cannot opt out.
func (s *site) serveDraftWrite(w http.ResponseWriter, r *http.Request) {
	var (
		id      string
		ok      bool
		req     draftWriteRequest
		counter uint64
		stale   bool
		err     error
	)
	if id, ok = s.draftID(w, r); !ok {
		return
	}
	if err = s.readDraftBody(w, r, &req); err != nil {
		return
	}
	if req.Counter == nil {
		s.fail(w, r, http.StatusBadRequest,
			fmt.Errorf("the write carries no counter; read the draft first (010 prd section 2)"))
		return
	}
	if err = checkDraftFiles(req.Files); err != nil {
		s.fail(w, r, http.StatusBadRequest, err)
		return
	}
	if counter, stale, err = s.drafts.replace(id, *req.Counter, req.Files); err != nil {
		s.draftErr(w, r, id, err)
		return
	}
	s.writeDraftJSON(w, r, http.StatusOK, struct {
		Counter uint64 `json:"counter"`
		Stale   bool   `json:"stale"`
	}{
		Counter: counter,
		Stale:   stale,
	})
}

// serveDraftDelete answers DELETE /v1/drafts/{id}: 204, or a 404 that
// names the id — a delete of a draft that is not here is a caller's
// mistake worth naming.
func (s *site) serveDraftDelete(w http.ResponseWriter, r *http.Request) {
	var (
		id  string
		ok  bool
		err error
	)
	if id, ok = s.draftID(w, r); !ok {
		return
	}
	if err = s.drafts.remove(id); err != nil {
		s.draftErr(w, r, id, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// serveDraftBuild answers POST /v1/drafts/{id}/build: the build
// route's work, persisted. The body is the build request — the
// transformed set, because the Solid transform runs in the page (001
// section 3.2) — and the caller sends the transform of what it last
// wrote; the stored set stays the source of truth. The answer is the
// build's, and dist/ now holds the result either way.
func (s *site) serveDraftBuild(w http.ResponseWriter, r *http.Request) {
	var (
		id  string
		ok  bool
		req buildRequest
		res buildResponse
		err error
	)
	if id, ok = s.draftID(w, r); !ok {
		return
	}
	if _, err = s.drafts.readMeta(id); err != nil {
		s.draftErr(w, r, id, err)
		return
	}
	if ok = s.readBuildRequest(w, r, &req); !ok {
		return
	}
	res = buildFileSet(req)
	if err = s.drafts.saveBuild(id, res); err != nil {
		s.draftErr(w, r, id, err)
		return
	}
	s.writeDraftJSON(w, r, http.StatusOK, res)
}

// serveDraftBuildRecord answers GET /v1/drafts/{id}/build.json: the
// last build's record, or a 404 for a draft never built.
func (s *site) serveDraftBuildRecord(w http.ResponseWriter, r *http.Request) {
	var (
		id  string
		ok  bool
		rec buildRecord
		err error
	)
	if id, ok = s.draftID(w, r); !ok {
		return
	}
	if rec, err = s.drafts.readBuild(id); err != nil {
		if os.IsNotExist(err) {
			s.fail(w, r, http.StatusNotFound, fmt.Errorf("the draft %q was never built", id))
			return
		}
		s.draftErr(w, r, id, err)
		return
	}
	s.writeDraftJSON(w, r, http.StatusOK, rec)
}

// serveDraftArtifact answers GET /v1/drafts/{id}/build/{member}: the
// built bytes. A draft is mutable, so nothing here is cached.
func (s *site) serveDraftArtifact(w http.ResponseWriter, r *http.Request) {
	var (
		id     string
		ok     bool
		member = path.Base(r.PathValue("member"))
		data   []byte
		err    error
	)
	if id, ok = s.draftID(w, r); !ok {
		return
	}
	if data, err = s.drafts.artifact(id, member); err != nil {
		if os.IsNotExist(err) {
			s.fail(w, r, http.StatusNotFound,
				fmt.Errorf("the draft %q has no built %s; build it first", id, member))
			return
		}
		if errors.Is(err, errNoDraft) {
			s.draftErr(w, r, id, err)
			return
		}
		s.fail(w, r, http.StatusBadRequest, err)
		return
	}
	if member == pack.StylesMember {
		w.Header().Set("Content-Type", "text/css; charset=utf-8")
	} else {
		w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
	}
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(data)
}

// readDraftBody reads one JSON body into v. A body that does not
// decode is a 400 the caller already answered.
func (s *site) readDraftBody(w http.ResponseWriter, r *http.Request, v any) error {
	var (
		body []byte
		err  error
	)
	r.Body = http.MaxBytesReader(w, r.Body, draftMaxBytes)
	if body, err = io.ReadAll(r.Body); err != nil {
		s.fail(w, r, http.StatusBadRequest, fmt.Errorf("reading the body: %w", err))
		return err
	}
	if err = json.Unmarshal(body, v); err != nil {
		s.fail(w, r, http.StatusBadRequest, fmt.Errorf("the body is not the request's shape: %w", err))
		return err
	}
	return nil
}

// writeDraftJSON answers one value as JSON, never cached: a draft is
// mutable, so a cached copy would lie.
func (s *site) writeDraftJSON(w http.ResponseWriter, r *http.Request, status int, v any) {
	var (
		data []byte
		err  error
	)
	if data, err = json.Marshal(v); err != nil {
		s.fail(w, r, http.StatusInternalServerError, err)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_, _ = w.Write(data)
}
