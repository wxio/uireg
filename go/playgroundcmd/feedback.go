package playgroundcmd

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

const (
	// maxFeedbackBytes caps the JSON body of POST /api/feedback.
	maxFeedbackBytes = 8 << 20
	// maxFeedbackPartBytes caps one part upload on POST /api/feedback/part.
	maxFeedbackPartBytes = 16 << 20
	// maxFeedbackParts caps the number of parts per report folder.
	maxFeedbackParts = 64
	// maxFeedbackList caps the number of reports GET /api/feedback returns.
	maxFeedbackList = 200
	// maxFeedbackSlugLen caps the slug portion of a report folder name.
	maxFeedbackSlugLen = 40
	// feedbackReportFile is the Markdown report name in every report folder.
	feedbackReportFile = "report.md"
	// feedbackDirMode and feedbackFileMode are permissions for saved reports.
	feedbackDirMode  = 0o755
	feedbackFileMode = 0o644
)

var (
	// pngMagic is the 8-byte signature required at the start of every PNG part.
	pngMagic = []byte{0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'}
	// feedbackPartNameRE allows only safe flat part filenames. Audio
	// formats such as .wav are excluded by design (015 prd section 6).
	feedbackPartNameRE = regexp.MustCompile(`^[a-z0-9][a-z0-9.-]*\.(json|txt|md|png)$`)
	// feedbackReportNameRE matches server-generated report folder names.
	feedbackReportNameRE = regexp.MustCompile(`^[0-9]{8}-[0-9]{4}__[a-z0-9-]+$`)
)

// feedbackRequest is the JSON body accepted by POST /api/feedback.
type feedbackRequest struct {
	Title     string   `json:"title"`
	Kind      string   `json:"kind,omitempty"`
	Markdown  string   `json:"markdown"`
	PartNames []string `json:"partNames,omitempty"`
}

// feedbackSaved is the 201 JSON response from POST /api/feedback.
type feedbackSaved struct {
	Name  string `json:"name"`
	Path  string `json:"path"`
	Parts string `json:"parts"`
}

// feedbackPartSaved is the 201 JSON response from POST /api/feedback/part.
type feedbackPartSaved struct {
	Path string `json:"path"`
}

// feedbackSummary is one report entry in GET /api/feedback.
type feedbackSummary struct {
	Name string `json:"name"`
	Path string `json:"path"`
}

// feedbackList is the 200 JSON response from GET /api/feedback.
type feedbackList struct {
	Reports []feedbackSummary `json:"reports"`
}

// registerFeedback attaches the four feedback routes when FeedbackDir is set.
func (s *site) registerFeedback(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/feedback", s.feedbackSave)
	mux.HandleFunc("POST /api/feedback/part", s.feedbackPartSave)
	mux.HandleFunc("GET /api/feedback", s.feedbackIndex)
	mux.HandleFunc("GET /api/feedback/{name}/{file}", s.feedbackMember)
}

// feedbackSave creates a new report folder and writes report.md.
func (s *site) feedbackSave(w http.ResponseWriter, r *http.Request) {
	var (
		data     []byte
		req      feedbackRequest
		seen     = map[string]struct{}{}
		dup      bool
		name     string
		dir      string
		shownDir string
		err      error
	)
	if data, err = s.readCappedBody(w, r, maxFeedbackBytes); err != nil {
		s.failBody(w, r, err)
		return
	}
	if err = json.Unmarshal(data, &req); err != nil {
		s.fail(w, r, http.StatusBadRequest, fmt.Errorf("invalid feedback JSON: %w", err))
		return
	}
	if strings.TrimSpace(req.Markdown) == "" {
		s.fail(w, r, http.StatusBadRequest, errors.New("feedback markdown must not be empty"))
		return
	}
	if len(req.PartNames) > maxFeedbackParts {
		s.fail(w, r, http.StatusBadRequest, fmt.Errorf("too many part names (max %d)", maxFeedbackParts))
		return
	}
	for _, pn := range req.PartNames {
		if !okFeedbackPartName(pn) {
			s.fail(w, r, http.StatusBadRequest, fmt.Errorf("invalid part name %q", pn))
			return
		}
		if _, dup = seen[pn]; dup {
			s.fail(w, r, http.StatusBadRequest, fmt.Errorf("duplicate part name %q", pn))
			return
		}
		seen[pn] = struct{}{}
	}
	s.feedbackMu.Lock()
	defer s.feedbackMu.Unlock()
	if err = os.MkdirAll(s.feedbackDir, feedbackDirMode); err != nil {
		s.fail(w, r, http.StatusInternalServerError, fmt.Errorf("creating feedback directory: %w", err))
		return
	}
	name = s.chooseFeedbackName(req.Title)
	dir = filepath.Join(s.feedbackDir, name)
	if err = os.Mkdir(dir, feedbackDirMode); err != nil {
		s.fail(w, r, http.StatusInternalServerError, fmt.Errorf("creating report directory: %w", err))
		return
	}
	if err = writeNewFile(filepath.Join(dir, feedbackReportFile), []byte(req.Markdown)); err != nil {
		s.fail(w, r, http.StatusInternalServerError, err)
		return
	}
	shownDir = shownFeedbackPath(dir)
	s.writeFeedbackJSON(w, http.StatusCreated, feedbackSaved{
		Name:  name,
		Path:  shownDir + "/" + feedbackReportFile,
		Parts: shownDir,
	})
}

// feedbackPartSave writes one validated part file into an existing report folder.
func (s *site) feedbackPartSave(w http.ResponseWriter, r *http.Request) {
	var (
		query   = r.URL.Query()
		report  = query.Get("report")
		name    = query.Get("name")
		dir     string
		ok      bool
		body    []byte
		entries []os.DirEntry
		parts   int
		hasRep  bool
		err     error
	)
	if !feedbackReportNameRE.MatchString(report) {
		s.fail(w, r, http.StatusNotFound, fmt.Errorf("unknown report %q", report))
		return
	}
	if dir, ok = s.findFeedbackDir(report); !ok {
		s.fail(w, r, http.StatusNotFound, fmt.Errorf("unknown report %q", report))
		return
	}
	if !okFeedbackPartName(name) {
		s.fail(w, r, http.StatusBadRequest, fmt.Errorf("invalid part name %q", name))
		return
	}
	if body, err = s.readCappedBody(w, r, maxFeedbackPartBytes); err != nil {
		s.failBody(w, r, err)
		return
	}
	if strings.HasSuffix(name, ".png") && !bytes.HasPrefix(body, pngMagic) {
		s.fail(w, r, http.StatusBadRequest, errors.New("PNG part lacks valid PNG signature"))
		return
	}
	if strings.HasSuffix(name, ".json") && !json.Valid(body) {
		s.fail(w, r, http.StatusBadRequest, errors.New("JSON part is not valid JSON"))
		return
	}
	s.feedbackMu.Lock()
	defer s.feedbackMu.Unlock()
	if entries, err = os.ReadDir(dir); err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			s.fail(w, r, http.StatusNotFound, fmt.Errorf("unknown report %q", report))
			return
		}
		s.fail(w, r, http.StatusInternalServerError, fmt.Errorf("reading report directory: %w", err))
		return
	}
	for _, e := range entries {
		if e.Name() == feedbackReportFile && !e.IsDir() {
			hasRep = true
			continue
		}
		parts++
	}
	if !hasRep {
		s.fail(w, r, http.StatusNotFound, fmt.Errorf("unknown report %q", report))
		return
	}
	if parts >= maxFeedbackParts {
		s.fail(w, r, http.StatusBadRequest, fmt.Errorf("report already holds %d parts", maxFeedbackParts))
		return
	}
	if err = writeNewFile(filepath.Join(dir, name), body); err != nil {
		if errors.Is(err, fs.ErrExist) {
			s.fail(w, r, http.StatusConflict, fmt.Errorf("part %q already exists", name))
			return
		}
		s.fail(w, r, http.StatusInternalServerError, err)
		return
	}
	s.writeFeedbackJSON(w, http.StatusCreated, feedbackPartSaved{
		Path: shownFeedbackPath(dir) + "/" + name,
	})
}

// feedbackIndex lists saved report directories newest first.
func (s *site) feedbackIndex(w http.ResponseWriter, r *http.Request) {
	var (
		reports = []feedbackSummary{}
		entries []os.DirEntry
		dir     string
		info    os.FileInfo
		err     error
	)
	if entries, err = os.ReadDir(s.feedbackDir); err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			s.writeFeedbackJSON(w, http.StatusOK, feedbackList{
				Reports: reports,
			})
			return
		}
		s.fail(w, r, http.StatusInternalServerError, fmt.Errorf("reading feedback directory: %w", err))
		return
	}
	for i := len(entries) - 1; i >= 0; i-- {
		if len(reports) >= maxFeedbackList {
			break
		}
		if !entries[i].IsDir() {
			continue
		}
		dir = filepath.Join(s.feedbackDir, entries[i].Name())
		if info, err = os.Stat(filepath.Join(dir, feedbackReportFile)); err != nil || info.IsDir() {
			continue
		}
		reports = append(reports, feedbackSummary{
			Name: entries[i].Name(),
			Path: shownFeedbackPath(dir) + "/" + feedbackReportFile,
		})
	}
	s.writeFeedbackJSON(w, http.StatusOK, feedbackList{
		Reports: reports,
	})
}

// feedbackMember serves report.md or one validated part file from a listed
// report folder. Directory entries are matched by name so no client string
// reaches the file system.
func (s *site) feedbackMember(w http.ResponseWriter, r *http.Request) {
	var (
		name        = r.PathValue("name")
		file        = r.PathValue("file")
		dir         string
		ok          bool
		fileEntries []os.DirEntry
		matchedFile string
		data        []byte
		err         error
	)
	if file != feedbackReportFile && !okFeedbackPartName(file) {
		s.fail(w, r, http.StatusNotFound, fmt.Errorf("unknown feedback member %q", file))
		return
	}
	if dir, ok = s.findFeedbackDir(name); !ok {
		s.fail(w, r, http.StatusNotFound, fmt.Errorf("unknown report %q", name))
		return
	}
	if fileEntries, err = os.ReadDir(dir); err != nil {
		s.fail(w, r, http.StatusNotFound, fmt.Errorf("%s holds no %s", name, file))
		return
	}
	for _, fe := range fileEntries {
		if fe.IsDir() || fe.Name() != file {
			continue
		}
		matchedFile = fe.Name()
		break
	}
	if matchedFile == "" {
		s.fail(w, r, http.StatusNotFound, fmt.Errorf("%s holds no %s", name, file))
		return
	}
	if data, err = os.ReadFile(filepath.Join(dir, matchedFile)); err != nil {
		s.fail(w, r, http.StatusNotFound, fmt.Errorf("%s holds no %s", name, file))
		return
	}
	w.Header().Set("Content-Type", feedbackContentType(matchedFile))
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}

// chooseFeedbackName picks an unused <YYYYMMDD-HHMM>__<slug> folder name,
// adding -2, -3 on same-minute collisions. Caller holds s.feedbackMu.
func (s *site) chooseFeedbackName(title string) string {
	var (
		clock = s.now
		base  string
		cand  string
	)
	if clock == nil {
		clock = time.Now
	}
	base = clock().Format("20060102-1504") + "__" + feedbackSlug(title)
	if !s.feedbackTaken(base) {
		return base
	}
	for n := 2; ; n++ {
		cand = fmt.Sprintf("%s-%d", base, n)
		if !s.feedbackTaken(cand) {
			return cand
		}
	}
}

// feedbackTaken reports whether name already exists inside s.feedbackDir.
func (s *site) feedbackTaken(name string) bool {
	var err error
	if _, err = os.Lstat(filepath.Join(s.feedbackDir, name)); err == nil {
		return true
	}
	return !errors.Is(err, fs.ErrNotExist)
}

// findFeedbackDir locates name among the directory entries of s.feedbackDir
// and confirms it contains report.md.
func (s *site) findFeedbackDir(name string) (string, bool) {
	var (
		entries []os.DirEntry
		dir     string
		info    os.FileInfo
		err     error
	)
	if name == "" {
		return "", false
	}
	if entries, err = os.ReadDir(s.feedbackDir); err != nil {
		return "", false
	}
	for _, e := range entries {
		if !e.IsDir() || e.Name() != name {
			continue
		}
		dir = filepath.Join(s.feedbackDir, e.Name())
		if info, err = os.Stat(filepath.Join(dir, feedbackReportFile)); err != nil || info.IsDir() {
			return "", false
		}
		return dir, true
	}
	return "", false
}

// readCappedBody reads at most limit bytes from r.Body.
func (s *site) readCappedBody(w http.ResponseWriter, r *http.Request, limit int64) ([]byte, error) {
	var (
		body = http.MaxBytesReader(w, r.Body, limit)
		data []byte
		err  error
	)
	if data, err = io.ReadAll(body); err != nil {
		return nil, err
	}
	return data, nil
}

// failBody answers 413 for an oversized body and 400 for other read errors.
func (s *site) failBody(w http.ResponseWriter, r *http.Request, err error) {
	var big *http.MaxBytesError
	if errors.As(err, &big) {
		s.fail(w, r, http.StatusRequestEntityTooLarge, fmt.Errorf(
			"request body exceeds the %d-byte limit", big.Limit,
		))
		return
	}
	s.fail(w, r, http.StatusBadRequest, err)
}

// writeFeedbackJSON writes one JSON response with Cache-Control: no-store.
func (s *site) writeFeedbackJSON(w http.ResponseWriter, status int, v any) {
	var (
		body []byte
		err  error
	)
	if body, err = json.Marshal(v); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_, _ = w.Write(body)
}

// writeNewFile creates path with O_EXCL and writes data.
func writeNewFile(path string, data []byte) error {
	var (
		f   *os.File
		err error
	)
	if f, err = os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, feedbackFileMode); err != nil {
		return fmt.Errorf("writing %s: %w", filepath.Base(path), err)
	}
	if _, err = f.Write(data); err != nil {
		_ = f.Close()
		return fmt.Errorf("writing %s: %w", filepath.Base(path), err)
	}
	if err = f.Close(); err != nil {
		return fmt.Errorf("writing %s: %w", filepath.Base(path), err)
	}
	return nil
}

// okFeedbackPartName checks whether name is a permitted non-report part file.
func okFeedbackPartName(name string) bool {
	if name == feedbackReportFile {
		return false
	}
	if strings.Contains(name, "..") {
		return false
	}
	return feedbackPartNameRE.MatchString(name)
}

// feedbackSlug converts title into a lowercase [a-z0-9-] slug capped at
// maxFeedbackSlugLen characters, falling back to "feedback".
func feedbackSlug(title string) string {
	var (
		lower = strings.ToLower(title)
		buf   strings.Builder
		dash  bool
		slug  string
	)
	for _, r := range lower {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			if dash && buf.Len() > 0 {
				buf.WriteByte('-')
			}
			dash = false
			buf.WriteRune(r)
			continue
		}
		dash = true
	}
	slug = buf.String()
	if len(slug) > maxFeedbackSlugLen {
		slug = strings.TrimRight(slug[:maxFeedbackSlugLen], "-")
	}
	if slug == "" {
		return "feedback"
	}
	return slug
}

// feedbackContentType returns the MIME type for a served feedback file.
func feedbackContentType(file string) string {
	switch {
	case strings.HasSuffix(file, ".md"):
		return "text/markdown; charset=utf-8"
	case strings.HasSuffix(file, ".json"):
		return "application/json"
	case strings.HasSuffix(file, ".png"):
		return "image/png"
	default:
		return "text/plain; charset=utf-8"
	}
}

// shownFeedbackPath returns target relative to the nearest .git root when
// inside a repository, or absolute otherwise, always with forward slashes.
func shownFeedbackPath(target string) string {
	var (
		abs    string
		cur    string
		parent string
		rel    string
		err    error
	)
	if abs, err = filepath.Abs(target); err != nil {
		return filepath.ToSlash(target)
	}
	cur = abs
	for {
		if _, err = os.Stat(filepath.Join(cur, ".git")); err == nil {
			if rel, err = filepath.Rel(cur, abs); err == nil && rel != "" && !strings.HasPrefix(rel, "..") {
				return filepath.ToSlash(rel)
			}
			break
		}
		parent = filepath.Dir(cur)
		if parent == cur {
			break
		}
		cur = parent
	}
	return filepath.ToSlash(abs)
}

// isLoopbackAddr reports whether addr is a loopback host:port (localhost,
// 127.0.0.0/8, or ::1).
func isLoopbackAddr(addr string) bool {
	var (
		host string
		ip   net.IP
		err  error
	)
	if host, _, err = net.SplitHostPort(addr); err != nil {
		return false
	}
	if strings.EqualFold(host, "localhost") {
		return true
	}
	if ip = net.ParseIP(host); ip != nil && ip.IsLoopback() {
		return true
	}
	return false
}
