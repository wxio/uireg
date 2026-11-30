package server

import (
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"time"

	adlfb "github.com/wxio/uireg/registry/adl/feedback"
	"github.com/wxio/uireg/registry/feedback"
	"github.com/wxio/uireg/cmd/feedbackcmd"
)

// FeedbackCap is the bytes POST /v1/feedback reads from a body, prd
// section 6.6. The cap is read before the parse, as the publish route
// caps its upload.
const FeedbackCap = 8 << 20

// feedbackValueName is the recording, as a report's directory holds
// it, prd section 7.1. The report beside it is
// [feedbackcmd.ReportName], which the render command writes too, so
// the two files have one name each in this project.
const feedbackValueName = "feedback.json"

// feedbackListMax is the number of reports GET /v1/feedback answers. A
// person reads the newest few, and a directory of a thousand reports
// would make one answer a megabyte of JSON. The cap is generous for
// one modeller and it bounds the answer.
const feedbackListMax = 200

// feedbackDirMode and feedbackFileMode are what a report is written
// with. A report is read by the person who runs the registry, and by
// an agent on the same machine.
const (
	feedbackDirMode  = 0o755
	feedbackFileMode = 0o644
)

// feedbackEntry is one line of GET /v1/feedback: enough to list a
// report, and no step. A reader opens the two member routes for the
// rest.
type feedbackEntry struct {
	// Name is the report's directory, which is the member routes' own
	// path element.
	Name string `json:"name"`
	// Title and Kind are the recording's own, read from feedback.json.
	Title string `json:"title"`
	Kind  string `json:"kind"`
	// Recorded is when the recording started, RFC 3339, as the page
	// wrote it.
	Recorded string `json:"recorded"`
}

// feedbackList is the body of GET /v1/feedback. It is an object and
// not a bare list, so the route can take a second field later without
// changing its readers, as [indexBody] can.
type feedbackList struct {
	Reports []feedbackEntry `json:"reports"`
}

// feedbackSaved is the body of a 201 from POST /v1/feedback: the
// directory the report was written into, and the two files in it. The
// paths are relative to the feedback directory, which is how the
// member route names them too: a reader asks for
// /v1/feedback/<report>.
type feedbackSaved struct {
	Name     string `json:"name"`
	Report   string `json:"report"`
	Feedback string `json:"feedback"`
}

// feedback registers the three routes of prd section 8.2, which [New]
// adds when Config.FeedbackDir is given:
//
//	POST /v1/feedback                 one Feedback in; a directory, two files, 201 out
//	GET  /v1/feedback                 the reports, newest first
//	GET  /v1/feedback/{name}/{file}   one listed report's report.md or feedback.json
//
// **With no flag there is no route**, and the path is a 404 from the
// mux itself, prd section 8.1. This is the first page capability that
// is not already a registry capability, so it is the one the flag
// turns on.
//
// None of the three answers a CORS header, as `publish` and `bind`
// answer none: they are for a page of this origin.
func (s *server) feedback(mux *http.ServeMux) {
	mux.HandleFunc("POST /v1/feedback", s.feedbackSave)
	mux.HandleFunc("GET /v1/feedback", s.feedbackIndex)
	mux.HandleFunc("GET /v1/feedback/{name}/{file}", s.feedbackMember)
}

// feedbackSave writes one recording as a directory of two files.
//
// The body is capped before it is parsed, prd section 11, and every
// refusal of prd section 8.3 is answered here. The directory's name
// comes from [feedback.DirName], which carries the title through
// [feedback.Slug]: nothing a request sends is a path.
//
// **The write is under a mutex.** The name is chosen by asking which
// names are taken, and the directory is made after that answer, so two
// requests in one minute with one title would otherwise race for one
// name. The lock makes the choice and the [os.Mkdir] one act, and the
// O_EXCL on each file is the second line of the defence.
func (s *server) feedbackSave(w http.ResponseWriter, r *http.Request) {
	var (
		data []byte
		f    adlfb.Feedback
		name string
		dir  string
		err  error
	)
	if data, err = s.readBody(w, r, FeedbackCap); err != nil {
		s.failFeedbackBody(w, r, err)
		return
	}
	// Decode reads the format too: a value of a format this binary does
	// not know is refused with the format it holds, prd section 8.3.
	if f, err = feedback.Decode(data); err != nil {
		s.fail(w, r, http.StatusBadRequest, fmt.Errorf("the body is not a Feedback: %w", err))
		return
	}
	if f.Title == "" && f.Said == "" {
		s.fail(w, r, http.StatusBadRequest, fmt.Errorf(
			"the recording has no title and no words; a report with nothing said in it is not a report",
		))
		return
	}
	s.feedbackMu.Lock()
	defer s.feedbackMu.Unlock()
	// The directory is made on the first write, not at start-up, so a
	// read-only checkout serves the pages and fails only the save, prd
	// section 8.1.
	if err = os.MkdirAll(s.cfg.FeedbackDir, feedbackDirMode); err != nil {
		s.fail(w, r, http.StatusInternalServerError, fmt.Errorf(
			"the feedback directory cannot be made: %w", err,
		))
		return
	}
	name = feedback.DirName(f.Title, time.Now(), s.feedbackTaken)
	dir = filepath.Join(s.cfg.FeedbackDir, name)
	if err = os.Mkdir(dir, feedbackDirMode); err != nil {
		s.fail(w, r, http.StatusInternalServerError, fmt.Errorf(
			"the report's directory cannot be made: %w", err,
		))
		return
	}
	if err = writeNew(filepath.Join(dir, feedbackValueName), func(out io.Writer) error {
		return feedback.Encode(out, f)
	}); err != nil {
		s.fail(w, r, http.StatusInternalServerError, err)
		return
	}
	if err = writeNew(filepath.Join(dir, feedbackcmd.ReportName), func(out io.Writer) error {
		return feedback.Report(out, f)
	}); err != nil {
		s.fail(w, r, http.StatusInternalServerError, err)
		return
	}
	s.writeJSON(w, r, http.StatusCreated, feedbackSaved{
		Name:     name,
		Report:   name + "/" + feedbackcmd.ReportName,
		Feedback: name + "/" + feedbackValueName,
	})
}

// feedbackIndex answers the reports, newest first.
//
// A directory that cannot be read is left out, and is not an error: a
// half-written report, or a directory a person put there by hand,
// must not take the whole listing away.
func (s *server) feedbackIndex(w http.ResponseWriter, r *http.Request) {
	var (
		out []feedbackEntry
		err error
	)
	if out, err = s.feedbackReports(feedbackListMax); err != nil {
		s.fail(w, r, http.StatusInternalServerError, err)
		return
	}
	// A report is written while the page is open, so the listing is
	// read again each time.
	w.Header().Set("Cache-Control", "no-store")
	s.writeJSON(w, r, http.StatusOK, feedbackList{
		Reports: out,
	})
}

// feedbackMember answers one file of one report.
//
// Two names are served and no other, and the report's directory is
// matched against the directory's own entries, so no path from a
// request is joined onto a directory, prd section 11. A name the
// listing does not hold is a 404.
func (s *server) feedbackMember(w http.ResponseWriter, r *http.Request) {
	var (
		name = r.PathValue("name")
		file = r.PathValue("file")
		dir  string
		data []byte
		ok   bool
		err  error
	)
	if file != feedbackcmd.ReportName && file != feedbackValueName {
		s.fail(w, r, http.StatusNotFound, fmt.Errorf(
			"a report holds %s and %s, and this route serves no other name",
			feedbackcmd.ReportName, feedbackValueName,
		))
		return
	}
	if dir, ok = s.feedbackFind(name); !ok {
		s.fail(w, r, http.StatusNotFound, fmt.Errorf("there is no report %q", name))
		return
	}
	if data, err = os.ReadFile(filepath.Join(dir, file)); err != nil {
		s.fail(w, r, http.StatusNotFound, fmt.Errorf("%s holds no %s", name, file))
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	s.write(w, http.StatusOK, feedbackMIME(file), data)
}

// feedbackReports reads the feedback directory and answers one entry
// per report it can read, newest first, at most max of them.
//
// **The order comes from the name.** A report's directory begins with
// the minute it was written, prd section 7.1, and [os.ReadDir] sorts
// by name, so reading the entries backwards is newest first.
//
// An absent directory is an empty list and no error: the directory is
// made by the first write, so a registry that has taken no feedback
// yet has none to list.
func (s *server) feedbackReports(max int) ([]feedbackEntry, error) {
	var (
		out     = []feedbackEntry{}
		entries []os.DirEntry
		f       adlfb.Feedback
		ok      bool
		err     error
	)
	if entries, err = os.ReadDir(s.cfg.FeedbackDir); err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			return out, nil
		}
		return nil, fmt.Errorf("the feedback directory cannot be read: %w", err)
	}
	for i := len(entries) - 1; i >= 0; i-- {
		if max > 0 && len(out) >= max {
			break
		}
		if f, ok = s.feedbackRead(entries[i]); !ok {
			continue
		}
		out = append(out, feedbackEntry{
			Name:     entries[i].Name(),
			Title:    f.Title,
			Kind:     feedbackKind(f.Kind),
			Recorded: f.Recorded,
		})
	}
	return out, nil
}

// feedbackFind answers the path of one report's directory, by the name
// a request asked for.
//
// The name is compared with the directory's own entries, and the
// entry's own name is what is joined, so no path from a request
// reaches the file system, prd section 11. The test is the listing's:
// a directory whose feedback.json cannot be read is not listed, and is
// not served either.
func (s *server) feedbackFind(name string) (string, bool) {
	var (
		entries []os.DirEntry
		err     error
	)
	if name == "" {
		return "", false
	}
	if entries, err = os.ReadDir(s.cfg.FeedbackDir); err != nil {
		return "", false
	}
	for _, e := range entries {
		if e.Name() != name {
			continue
		}
		if _, ok := s.feedbackRead(e); !ok {
			return "", false
		}
		return filepath.Join(s.cfg.FeedbackDir, e.Name()), true
	}
	return "", false
}

// feedbackRead reads one directory entry's recording. It answers false
// for an entry that is not a report: a file, a directory with no
// feedback.json, or one this binary cannot decode.
func (s *server) feedbackRead(e os.DirEntry) (adlfb.Feedback, bool) {
	var (
		f    adlfb.Feedback
		data []byte
		err  error
	)
	if !e.IsDir() {
		return f, false
	}
	if data, err = os.ReadFile(filepath.Join(s.cfg.FeedbackDir, e.Name(), feedbackValueName)); err != nil {
		return f, false
	}
	if f, err = feedback.Decode(data); err != nil {
		return f, false
	}
	return f, true
}

// feedbackTaken says whether one report name is taken already.
// [feedback.DirName] asks it, and gives the next name a "-2" when it
// is, prd section 7.1.
func (s *server) feedbackTaken(name string) bool {
	var err error
	if _, err = os.Lstat(filepath.Join(s.cfg.FeedbackDir, name)); err == nil {
		return true
	}
	return !errors.Is(err, fs.ErrNotExist)
}

// failFeedbackBody answers a body the route would not read: 413 for a
// body past the cap, with the cap in the line, and 400 for anything
// else.
func (s *server) failFeedbackBody(w http.ResponseWriter, r *http.Request, err error) {
	var big *http.MaxBytesError
	if errors.As(err, &big) {
		s.fail(w, r, http.StatusRequestEntityTooLarge, fmt.Errorf(
			"the recording is past the %d bytes this route reads", big.Limit,
		))
		return
	}
	s.fail(w, r, http.StatusBadRequest, err)
}

// writeNew writes one new file, and refuses to write over one that is
// there. O_EXCL is the check and the open in one call, so two writes
// of one name cannot both think they made the file.
func writeNew(name string, write func(io.Writer) error) error {
	var (
		f   *os.File
		err error
	)
	if f, err = os.OpenFile(name, os.O_WRONLY|os.O_CREATE|os.O_EXCL, feedbackFileMode); err != nil {
		return fmt.Errorf("writing %s: %w", filepath.Base(name), err)
	}
	if err = write(f); err != nil {
		_ = f.Close()
		return fmt.Errorf("writing %s: %w", filepath.Base(name), err)
	}
	if err = f.Close(); err != nil {
		return fmt.Errorf("writing %s: %w", filepath.Base(name), err)
	}
	return nil
}

// feedbackMIME is the type one of the two member files is served as.
func feedbackMIME(file string) string {
	if file == feedbackValueName {
		return "application/json"
	}
	return "text/markdown; charset=utf-8"
}

// feedbackKind is what the person means by sending the recording, as
// one word. A kind this binary does not know is named as such, so a
// listing of a later format still lists.
func feedbackKind(k adlfb.Kind) string {
	return adlfb.Handle_Kind(k,
		func(struct{}) string { return "bug" },
		func(struct{}) string { return "idea" },
		func(struct{}) string { return "question" },
		func() string { return "unknown" },
	)
}
