package server

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/adl-lang/adl-go/adl/sys/types"

	adlfb "github.com/wxio/uireg/registry/adl/feedback"
	"github.com/wxio/uireg/registry/feedback"
	"github.com/wxio/uireg/cmd/feedbackcmd"
)

// theTitle is the title every case in this file sends. Its slug is
// `a-key-is-unbound`, which is the report of prd section 10.
const theTitle = "A key is unbound"

// newFeedbackServer serves the routes with a feedback directory that
// is **not** there yet. The directory is made by the first write, prd
// section 8.1, so every case starts from a registry that has taken no
// feedback.
func newFeedbackServer(t *testing.T) (http.Handler, string) {
	t.Helper()
	var dir = filepath.Join(t.TempDir(), "feedback")
	var h, _, _ = newServer(t, Config{
		FeedbackDir: dir,
	})
	return h, dir
}

// aFeedback is one recording, with no step. The routes of this phase
// read the title, the kind, the words and the format, and carry the
// rest to the two files; go/feedback holds the cases over the value
// itself.
func aFeedback(title string) adlfb.Feedback {
	return adlfb.MakeAll_Feedback(
		feedback.Format,
		title,
		adlfb.Make_Kind_bug(),
		"2026-11-27T09:31:00Z",
		"the key was unbound, and the resolve then missed",
		adlfb.MakeAll_Where(
			"registry",
			"http://127.0.0.1:8099/registry/",
			"http://127.0.0.1:8099/",
			"a test",
			1600,
			900,
		),
		adlfb.Make_Registry(),
		[]adlfb.Step{},
		types.Make_Maybe_nothing[adlfb.Registry](),
		[]string{},
	)
}

// bodyOf writes one recording as the bytes a page posts.
func bodyOf(t *testing.T, f adlfb.Feedback) []byte {
	t.Helper()
	var (
		buf bytes.Buffer
		err error
	)
	if err = feedback.Encode(&buf, f); err != nil {
		t.Fatalf("feedback.Encode: %v", err)
	}
	return buf.Bytes()
}

// post sends one body to POST /v1/feedback.
func post(h http.Handler, body []byte) *httptest.ResponseRecorder {
	var (
		rec = httptest.NewRecorder()
		req = httptest.NewRequest(http.MethodPost, "/v1/feedback", bytes.NewReader(body))
	)
	h.ServeHTTP(rec, req)
	return rec
}

// save posts one recording and answers the 201's body. It fails the
// test on any other status.
func save(t *testing.T, h http.Handler, title string) feedbackSaved {
	t.Helper()
	var (
		rec  = post(h, bodyOf(t, aFeedback(title)))
		out  feedbackSaved
		err  error
		body = rec.Body.Bytes()
	)
	if rec.Code != http.StatusCreated {
		t.Fatalf("POST /v1/feedback = %d, and 201 is wanted: %s", rec.Code, rec.Body.String())
	}
	if err = json.Unmarshal(body, &out); err != nil {
		t.Fatalf("the 201's body is not the answer this route writes: %v: %s", err, body)
	}
	return out
}

// getPath reads one GET route.
func getPath(h http.Handler, path string) *httptest.ResponseRecorder {
	var (
		rec = httptest.NewRecorder()
		req = httptest.NewRequest(http.MethodGet, path, nil)
	)
	h.ServeHTTP(rec, req)
	return rec
}

// TestFeedbackWrite is the write of prd section 7.1: one directory
// under the feedback directory, holding feedback.json and report.md,
// and a 201 that names all three.
func TestFeedbackWrite(t *testing.T) {
	var (
		h, dir = newFeedbackServer(t)
		got    = save(t, h, theTitle)
		report []byte
		value  []byte
		err    error
	)
	if !strings.HasSuffix(got.Name, "__a-key-is-unbound") {
		t.Errorf("the directory is %q, and the slug of the title is wanted in it", got.Name)
	}
	if got.Report != got.Name+"/"+feedbackcmd.ReportName {
		t.Errorf("the 201 names the report as %q", got.Report)
	}
	if got.Feedback != got.Name+"/feedback.json" {
		t.Errorf("the 201 names the recording as %q", got.Feedback)
	}
	if report, err = os.ReadFile(filepath.Join(dir, got.Name, feedbackcmd.ReportName)); err != nil {
		t.Fatalf("the report was not written: %v", err)
	}
	if !strings.Contains(string(report), theTitle) {
		t.Errorf("the report does not hold the title:\n%s", report)
	}
	if value, err = os.ReadFile(filepath.Join(dir, got.Name, "feedback.json")); err != nil {
		t.Fatalf("the recording was not written: %v", err)
	}
	if _, err = feedback.Decode(value); err != nil {
		t.Errorf("the recording that was written does not read back: %v", err)
	}
}

// TestFeedbackSameMinute is the second half of prd section 7.1: two
// reports in one minute with one title are two directories, and the
// second takes the "-2".
//
// The clock is the server's own, so the two writes can straddle a
// minute. The case then reads the minutes apart, and the two names
// differ by that, which is the same claim.
func TestFeedbackSameMinute(t *testing.T) {
	var (
		h, dir = newFeedbackServer(t)
		first  = save(t, h, theTitle)
		second = save(t, h, theTitle)
		names  []os.DirEntry
		err    error
	)
	if first.Name == second.Name {
		t.Fatalf("both reports took the name %q", first.Name)
	}
	if minuteOf(first.Name) == minuteOf(second.Name) && !strings.HasSuffix(second.Name, "-2") {
		t.Errorf("the second report of one minute is %q, and a -2 is wanted", second.Name)
	}
	if names, err = os.ReadDir(dir); err != nil {
		t.Fatalf("os.ReadDir: %v", err)
	}
	if len(names) != 2 {
		t.Errorf("the feedback directory holds %d entries, and two are wanted", len(names))
	}
}

// minuteOf is the first part of a report's directory name: the minute
// it was written.
func minuteOf(name string) string {
	var at = strings.Index(name, "__")
	if at < 0 {
		return name
	}
	return name[:at]
}

// TestFeedbackRefusals is prd section 8.3: every refusal, with its
// status. The directory is given here, so a 404 would mean the route
// is absent and not that the body was refused.
func TestFeedbackRefusals(t *testing.T) {
	var (
		h, _    = newFeedbackServer(t)
		later   = aFeedback(theTitle)
		nothing = aFeedback("")
	)
	later.Format = feedback.Format + 1
	nothing.Said = ""
	var cases = []struct {
		name string
		body []byte
		want int
	}{{
		// The cap is read before the parse, prd section 11, so the
		// body is not JSON at all.
		name: "a body over the cap",
		body: bytes.Repeat([]byte("x"), FeedbackCap+1),
		want: http.StatusRequestEntityTooLarge,
	}, {
		name: "a body that is not a Feedback",
		body: []byte(`{"title": 7}`),
		want: http.StatusBadRequest,
	}, {
		name: "a format that is not 1",
		body: bodyOf(t, later),
		want: http.StatusBadRequest,
	}, {
		name: "an empty title and empty words",
		body: bodyOf(t, nothing),
		want: http.StatusBadRequest,
	}}
	for _, c := range cases {
		var rec = post(h, c.body)
		if rec.Code != c.want {
			t.Errorf("%s = %d, and %d is wanted: %s", c.name, rec.Code, c.want, rec.Body.String())
		}
	}
}

// TestFeedbackRefusalNamesTheCap and the two below check the refusal
// says what was wrong, which is what a page shows the person.
func TestFeedbackRefusalNamesTheCap(t *testing.T) {
	var (
		h, _ = newFeedbackServer(t)
		rec  = post(h, bytes.Repeat([]byte("x"), FeedbackCap+1))
	)
	if !strings.Contains(rec.Body.String(), "8388608") {
		t.Errorf("the 413 does not name the cap: %s", rec.Body.String())
	}
}

func TestFeedbackRefusalNamesTheFormat(t *testing.T) {
	var (
		h, _  = newFeedbackServer(t)
		later = aFeedback(theTitle)
	)
	later.Format = 2
	var rec = post(h, bodyOf(t, later))
	if !strings.Contains(rec.Body.String(), "2") {
		t.Errorf("the 400 does not name the format it found: %s", rec.Body.String())
	}
}

func TestFeedbackRefusalNamesTheField(t *testing.T) {
	var (
		h, _ = newFeedbackServer(t)
		// An object with no field at all: the decoder names the first
		// field a Feedback must have, which is the title.
		rec = post(h, []byte(`{}`))
	)
	if !strings.Contains(rec.Body.String(), "title") {
		t.Errorf("the 400 does not name the field: %s", rec.Body.String())
	}
}

// TestFeedbackList is GET /v1/feedback: the reports, newest first,
// with the title and the kind read from each feedback.json.
func TestFeedbackList(t *testing.T) {
	var (
		h, dir = newFeedbackServer(t)
		empty  = getPath(h, "/v1/feedback")
		out    feedbackList
		err    error
	)
	// A registry that has taken no feedback lists none, and the
	// directory is not there yet.
	if empty.Code != http.StatusOK {
		t.Fatalf("GET /v1/feedback = %d with no report, and 200 is wanted", empty.Code)
	}
	if err = json.Unmarshal(empty.Body.Bytes(), &out); err != nil {
		t.Fatalf("the listing is not the shape this route writes: %v", err)
	}
	if len(out.Reports) != 0 {
		t.Errorf("a registry with no report listed %d", len(out.Reports))
	}
	save(t, h, "the first one")
	save(t, h, "the second one")
	var rec = getPath(h, "/v1/feedback")
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /v1/feedback = %d, and 200 is wanted", rec.Code)
	}
	if err = json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatalf("the listing is not the shape this route writes: %v", err)
	}
	if len(out.Reports) != 2 {
		t.Fatalf("the listing holds %d reports, and two are wanted: %s", len(out.Reports), rec.Body)
	}
	// Newest first: the second write is the first line.
	if out.Reports[0].Title != "the second one" {
		t.Errorf("the listing is not newest first: %s", rec.Body)
	}
	if out.Reports[0].Kind != "bug" {
		t.Errorf("the kind is %q, and bug is wanted", out.Reports[0].Kind)
	}
	if out.Reports[0].Recorded != "2026-11-27T09:31:00Z" {
		t.Errorf("the time is %q", out.Reports[0].Recorded)
	}
	// A directory that is not a report is left out, and is not an
	// error: a half-written report must not take the listing away.
	if err = os.Mkdir(filepath.Join(dir, "20261127-0931__by-hand"), 0o755); err != nil {
		t.Fatalf("os.Mkdir: %v", err)
	}
	rec = getPath(h, "/v1/feedback")
	if err = json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatalf("the listing is not the shape this route writes: %v", err)
	}
	if rec.Code != http.StatusOK || len(out.Reports) != 2 {
		t.Errorf("a directory that is not a report changed the listing: %d %s", rec.Code, rec.Body)
	}
}

// TestFeedbackMember is GET /v1/feedback/{name}/{file}: the two names
// of prd section 7.1, and nothing else.
func TestFeedbackMember(t *testing.T) {
	var (
		h, _ = newFeedbackServer(t)
		got  = save(t, h, theTitle)
		rec  *httptest.ResponseRecorder
	)
	rec = getPath(h, "/v1/feedback/"+got.Name+"/"+feedbackcmd.ReportName)
	if rec.Code != http.StatusOK {
		t.Fatalf("the report = %d, and 200 is wanted", rec.Code)
	}
	if !strings.Contains(rec.Body.String(), theTitle) {
		t.Errorf("the report does not hold the title:\n%s", rec.Body)
	}
	rec = getPath(h, "/v1/feedback/"+got.Name+"/feedback.json")
	if rec.Code != http.StatusOK {
		t.Fatalf("the recording = %d, and 200 is wanted", rec.Code)
	}
	if _, err := feedback.Decode(rec.Body.Bytes()); err != nil {
		t.Errorf("the recording this route served does not read back: %v", err)
	}
	// A third name is a 404, whether or not a file of that name is
	// there: the route serves two names and no other.
	rec = getPath(h, "/v1/feedback/"+got.Name+"/notes.txt")
	if rec.Code != http.StatusNotFound {
		t.Errorf("a third name = %d, and 404 is wanted", rec.Code)
	}
	// A report that is not there is a 404 too.
	rec = getPath(h, "/v1/feedback/20261127-0931__nothing/report.md")
	if rec.Code != http.StatusNotFound {
		t.Errorf("a report that is not there = %d, and 404 is wanted", rec.Code)
	}
}

// TestFeedbackTraversal is prd section 11: nothing from a request is a
// path. The name is matched against the directory's own entries, so a
// name that climbs is a name no entry has.
func TestFeedbackTraversal(t *testing.T) {
	var (
		h, dir = newFeedbackServer(t)
		got    = save(t, h, theTitle)
		err    error
	)
	// A file beside the feedback directory, which a climb would reach.
	if err = os.WriteFile(filepath.Join(dir, "..", "report.md"), []byte("secret"), 0o644); err != nil {
		t.Fatalf("os.WriteFile: %v", err)
	}
	var cases = []string{
		"/v1/feedback/..%2f..%2fetc/report.md",
		"/v1/feedback/..%2F/report.md",
		"/v1/feedback/" + got.Name + "/..%2f..%2freport.md",
		"/v1/feedback/a/b/report.md",
	}
	for _, path := range cases {
		var rec = getPath(h, path)
		if rec.Code != http.StatusNotFound {
			t.Errorf("GET %s = %d, and 404 is wanted: %s", path, rec.Code, rec.Body)
		}
		if strings.Contains(rec.Body.String(), "secret") {
			t.Errorf("GET %s served a file outside a report", path)
		}
	}
}

// TestFeedbackNoFlag is prd section 8.1: with no directory there is no
// route at all, so each of the three paths is a 404 from the mux
// itself.
func TestFeedbackNoFlag(t *testing.T) {
	var h, _, _ = newServer(t, Config{})
	if rec := post(h, bodyOf(t, aFeedback(theTitle))); rec.Code != http.StatusNotFound {
		t.Errorf("POST /v1/feedback with no flag = %d, and 404 is wanted", rec.Code)
	}
	if rec := getPath(h, "/v1/feedback"); rec.Code != http.StatusNotFound {
		t.Errorf("GET /v1/feedback with no flag = %d, and 404 is wanted", rec.Code)
	}
	if rec := getPath(h, "/v1/feedback/20261127-0931__a/report.md"); rec.Code != http.StatusNotFound {
		t.Errorf("the member route with no flag = %d, and 404 is wanted", rec.Code)
	}
}
