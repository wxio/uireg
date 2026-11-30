package server

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	adlfb "github.com/wxio/uireg/registry/adl/feedback"
	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/feedback"
)

// TestFeedbackRecorderServed: GET /feedback/recorder.js answers the
// module, as JavaScript, 004 prd section 8.2. The route is registered
// with the pages and **not** with --feedback-dir: a page that records
// and downloads the recording is useful with no directory to write
// into.
func TestFeedbackRecorderServed(t *testing.T) {
	var (
		h, _, _ = newServer(t, Config{
			Pages: true,
		})
		w    = httptest.NewRecorder()
		r    = httptest.NewRequest(http.MethodGet, "/feedback/recorder.js", nil)
		body string
	)
	h.ServeHTTP(w, r)
	if w.Code != http.StatusOK {
		t.Fatalf("GET /feedback/recorder.js: %d, want 200: %s", w.Code, w.Body.String())
	}
	if got := w.Header().Get("Content-Type"); !strings.HasPrefix(got, "text/javascript") {
		t.Errorf("GET /feedback/recorder.js: Content-Type %q, want text/javascript", got)
	}
	body = w.Body.String()
	// The default export and the three marks of prd section 6.3 are the
	// contract the admin page of phase 5 calls.
	for _, want := range []string{
		"export default function recorder(",
		"resolved(ask, answer)",
		"checked(ref, url, wanted, got)",
		"mounted(typeName, component, version, error)",
	} {
		if !strings.Contains(body, want) {
			t.Errorf("the recorder does not hold %q", want)
		}
	}
	// prd section 6.6: a header and a cookie are never read. The module
	// says so, and nothing in it names one.
	for _, never := range []string{".cookie", "res.headers.get", "headers.get("} {
		if strings.Contains(body, never) {
			t.Errorf("the recorder reads %q, which prd section 6.6 refuses", never)
		}
	}
}

// TestFeedbackAssetWithoutFlag: the asset route answers where no
// --feedback-dir was given, and the three write and read routes do not.
// prd section 8.2 splits them on purpose.
func TestFeedbackAssetWithoutFlag(t *testing.T) {
	var (
		h, _, _ = newServer(t, Config{
			Pages: true,
		})
		w *httptest.ResponseRecorder
	)
	w = httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/feedback/recorder.js", nil))
	if w.Code != http.StatusOK {
		t.Errorf("GET /feedback/recorder.js with no --feedback-dir: %d, want 200", w.Code)
	}
	w = httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/v1/feedback", nil))
	if w.Code != http.StatusNotFound {
		t.Errorf("GET /v1/feedback with no --feedback-dir: %d, want 404", w.Code)
	}
}

// TestFeedbackAssetRefuses: a name with a slash and a name the
// directory does not hold are each a 404. Nothing a request sends is
// joined onto a directory.
func TestFeedbackAssetRefuses(t *testing.T) {
	var (
		h, _, _ = newServer(t, Config{
			Pages: true,
		})
		w *httptest.ResponseRecorder
	)
	for _, path := range []string{
		"/feedback/nothing.js",
		"/feedback/..%2f..%2fserver.go",
		"/feedback/a/b.js",
	} {
		w = httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, path, nil))
		if w.Code != http.StatusNotFound {
			t.Errorf("GET %s: %d, want 404: %s", path, w.Code, w.Body.String())
		}
	}
}

// TestFeedbackAssetNoPages: --no-pages takes the module away, as it
// takes the three pages away. The registry's own routes stay.
func TestFeedbackAssetNoPages(t *testing.T) {
	var (
		h, _, _ = newServer(t, Config{
			Pages: false,
		})
		w = httptest.NewRecorder()
	)
	h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/feedback/recorder.js", nil))
	if w.Code != http.StatusNotFound {
		t.Errorf("GET /feedback/recorder.js with --no-pages: %d, want 404", w.Code)
	}
	w = httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/v1/index.json", nil))
	if w.Code != http.StatusOK {
		t.Errorf("GET /v1/index.json with --no-pages: %d, want 200", w.Code)
	}
}

// TestRecorderExampleDecodes is the one guard that the recorder and the
// ADL agree, prd section 14.3: there is no TypeScript from the module,
// so the page hand-writes the JSON and nothing else checks it.
//
// testdata/recorder-example.json is written by reading recorder.js: the
// shape sending() returns, with one step of every branch of What, of
// Sent, of Got and of Outcome. A branch the module writes and the ADL
// does not know fails here, and so does a field the module forgets: the
// generated decoder refuses an unknown key and a missing one alike.
func TestRecorderExampleDecodes(t *testing.T) {
	var (
		data []byte
		f    adlfb.Feedback
		err  error
	)
	if data, err = os.ReadFile(filepath.Join("testdata", "recorder-example.json")); err != nil {
		t.Fatalf("the example: %v", err)
	}
	if f, err = feedback.Decode(data); err != nil {
		t.Fatalf("the example does not decode as a Feedback: %v", err)
	}
	if f.Format != feedback.Format {
		t.Errorf("format %d, want %d", f.Format, feedback.Format)
	}
	// Every branch of What, as the recorder writes it.
	var seen = map[string]bool{}
	for _, s := range f.Steps {
		adlfb.Handle_What(
			s.What,
			func(adlfb.Call) bool { seen["call"] = true; return true },
			func(adlfb.Stage) bool { seen["stage"] = true; return true },
			func(adlfb.Gesture) bool { seen["gesture"] = true; return true },
			func(string) bool { seen["status"] = true; return true },
			func(adlfb.Fault) bool { seen["fault"] = true; return true },
			nil,
		)
	}
	for _, want := range []string{"call", "stage", "gesture", "status", "fault"} {
		if !seen[want] {
			t.Errorf("the example holds no %s step; one step of every branch is the point of it", want)
		}
	}
	// Every branch of Sent and of Got, which is what an agent copies
	// into a test (prd section 3).
	var sent = map[string]bool{}
	var got = map[string]bool{}
	for _, s := range f.Steps {
		var call, ok = s.What.Cast_call()
		if !ok {
			continue
		}
		adlfb.Handle_Sent(
			call.Sent,
			func(struct{}) bool { sent["nothing"] = true; return true },
			func(uireg.Ask) bool { sent["ask"] = true; return true },
			func(uireg.Binding) bool { sent["bind"] = true; return true },
			func(adlfb.Blob) bool { sent["publish"] = true; return true },
			nil,
		)
		adlfb.Handle_Got(
			call.Got,
			func(struct{}) bool { got["nothing"] = true; return true },
			func(uireg.Answer) bool { got["answer"] = true; return true },
			func(uireg.Manifest) bool { got["manifest"] = true; return true },
			func([]uireg.Binding) bool { got["bindings"] = true; return true },
			func([]adlfb.IndexEntry) bool { got["index"] = true; return true },
			func(string) bool { got["refused"] = true; return true },
			func(string) bool { got["failed"] = true; return true },
			func(adlfb.Blob) bool { got["other"] = true; return true },
			nil,
		)
	}
	for _, want := range []string{"nothing", "ask", "bind", "publish"} {
		if !sent[want] {
			t.Errorf("the example sends no %s", want)
		}
	}
	for _, want := range []string{
		"nothing", "answer", "manifest", "bindings", "index", "refused", "failed", "other",
	} {
		if !got[want] {
			t.Errorf("the example gets no %s", want)
		}
	}
	// Every branch of Outcome, and every branch of Which the three
	// marks write.
	var outcome = map[string]bool{}
	var which = map[string]bool{}
	for _, s := range f.Steps {
		var st, ok = s.What.Cast_stage()
		if !ok {
			continue
		}
		adlfb.Handle_Outcome(
			st.Outcome,
			func(struct{}) bool { outcome["ok"] = true; return true },
			func(string) bool { outcome["failed"] = true; return true },
			func(adlfb.Mismatch) bool { outcome["mismatch"] = true; return true },
			nil,
		)
		adlfb.Handle_Which(
			st.Which,
			func(struct{}) bool { which["resolve"] = true; return true },
			func(struct{}) bool { which["fetch"] = true; return true },
			func(struct{}) bool { which["digest"] = true; return true },
			func(struct{}) bool { which["blob"] = true; return true },
			func(struct{}) bool { which["jsImport"] = true; return true },
			func(struct{}) bool { which["render"] = true; return true },
			nil,
		)
	}
	for _, want := range []string{"ok", "failed", "mismatch"} {
		if !outcome[want] {
			t.Errorf("the example has no %s outcome", want)
		}
	}
	for _, want := range []string{"resolve", "fetch", "digest", "blob", "jsImport", "render"} {
		if !which[want] {
			t.Errorf("the example marks no %s stage", want)
		}
	}
	// The two Maybe fields, written both ways: prd section 5 asks for a
	// recording with a hole to say where the hole is.
	if _, ok := f.Ending.Cast_just(); !ok {
		t.Errorf("the example has no ending; the finish read the state again")
	}
	if len(f.Gaps) == 0 {
		t.Errorf("the example has no gap line, and its manifest reads failed")
	}
	var holds, misses bool
	for _, c := range f.Opening.Components {
		for _, v := range c.Versions {
			if _, ok := v.Manifest.Cast_just(); ok {
				holds = true
			} else {
				misses = true
			}
		}
	}
	if !holds || !misses {
		t.Errorf("the example wants a manifest that was read and one that was not")
	}
}

// TestRecorderExampleRoundTrips: the example the page writes, decoded
// and encoded again, decodes to an equal value. It is the second half
// of the guard above: a field the module writes that the codec drops
// would pass the decode and fail here.
func TestRecorderExampleRoundTrips(t *testing.T) {
	var (
		data []byte
		out  strings.Builder
		a, b adlfb.Feedback
		err  error
	)
	if data, err = os.ReadFile(filepath.Join("testdata", "recorder-example.json")); err != nil {
		t.Fatalf("the example: %v", err)
	}
	if a, err = feedback.Decode(data); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if err = feedback.Encode(&out, a); err != nil {
		t.Fatalf("encode: %v", err)
	}
	if b, err = feedback.Decode([]byte(out.String())); err != nil {
		t.Fatalf("decode again: %v", err)
	}
	if !adlfb.Equal_Feedback(&a, &b) {
		t.Errorf("the example does not round trip")
	}
}
