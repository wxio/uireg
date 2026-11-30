package playgroundcmd

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// newFeedbackSite creates a site whose feedback directory does not exist yet
// and whose clock is fixed for deterministic folder naming.
func newFeedbackSite(t *testing.T, at time.Time) (*site, string) {
	t.Helper()
	var (
		dir = filepath.Join(t.TempDir(), "bugreports")
		s   = siteOver(builtSite(), "http://127.0.0.1:8099", dir, log.New(io.Discard, "", 0))
	)
	s.now = func() time.Time {
		return at
	}
	return s, dir
}

// postFeedback posts a JSON body to POST /api/feedback.
func postFeedback(s *site, body []byte) *httptest.ResponseRecorder {
	var (
		rec = httptest.NewRecorder()
		req = httptest.NewRequest(http.MethodPost, "/api/feedback", bytes.NewReader(body))
	)
	s.mux().ServeHTTP(rec, req)
	return rec
}

// postFeedbackPart posts raw bytes to POST /api/feedback/part.
func postFeedbackPart(s *site, report, name string, body []byte) *httptest.ResponseRecorder {
	var (
		q   = url.Values{}
		rec = httptest.NewRecorder()
		req *http.Request
	)
	q.Set("report", report)
	q.Set("name", name)
	req = httptest.NewRequest(http.MethodPost, "/api/feedback/part?"+q.Encode(), bytes.NewReader(body))
	s.mux().ServeHTTP(rec, req)
	return rec
}

// mustSaveFeedback posts one valid report and returns its decoded 201 payload.
func mustSaveFeedback(t *testing.T, s *site, req feedbackRequest) feedbackSaved {
	t.Helper()
	var (
		payload []byte
		rec     *httptest.ResponseRecorder
		cc      string
		out     feedbackSaved
		err     error
	)
	if payload, err = json.Marshal(req); err != nil {
		t.Fatalf("marshal feedbackRequest: %v", err)
	}
	rec = postFeedback(s, payload)
	if rec.Code != http.StatusCreated {
		t.Fatalf("POST /api/feedback = %d, want 201: %s", rec.Code, rec.Body.String())
	}
	if cc = rec.Header().Get("Cache-Control"); cc != "no-store" {
		t.Errorf("Cache-Control = %q, want no-store", cc)
	}
	if err = json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatalf("decode feedbackSaved: %v: %s", err, rec.Body.String())
	}
	return out
}

func TestFeedbackSaveCreatesFolderAndHandlesCollisions(t *testing.T) {
	var (
		fixed  = time.Date(2026, 11, 29, 14, 5, 0, 0, time.Local)
		s, dir = newFeedbackSite(t, fixed)
		first  feedbackSaved
		second feedbackSaved
		third  feedbackSaved
		empty  feedbackSaved
		sym    feedbackSaved
		long   feedbackSaved
		raw    []byte
		err    error
	)
	if _, err = os.Stat(dir); !os.IsNotExist(err) {
		t.Fatalf("feedback dir should not exist before first write, stat err = %v", err)
	}
	first = mustSaveFeedback(t, s, feedbackRequest{
		Title:    "Order form crashes!",
		Kind:     "bug",
		Markdown: "# Order form crashes\n\nDetails here.\n",
		PartNames: []string{
			"recording.json",
			"shot-1.png",
		},
	})
	if first.Name != "20261129-1405__order-form-crashes" {
		t.Errorf("first.Name = %q, want 20261129-1405__order-form-crashes", first.Name)
	}
	if first.Path != first.Parts+"/report.md" {
		t.Errorf("first.Path = %q, want %q", first.Path, first.Parts+"/report.md")
	}
	if raw, err = os.ReadFile(filepath.Join(dir, first.Name, "report.md")); err != nil {
		t.Fatalf("read report.md: %v", err)
	}
	if string(raw) != "# Order form crashes\n\nDetails here.\n" {
		t.Errorf("report.md content = %q", string(raw))
	}

	second = mustSaveFeedback(t, s, feedbackRequest{
		Title:    "Order form crashes!",
		Markdown: "Second report",
	})
	if second.Name != "20261129-1405__order-form-crashes-2" {
		t.Errorf("second.Name = %q, want -2 suffix", second.Name)
	}

	third = mustSaveFeedback(t, s, feedbackRequest{
		Title:    "Order form crashes!",
		Markdown: "Third report",
	})
	if third.Name != "20261129-1405__order-form-crashes-3" {
		t.Errorf("third.Name = %q, want -3 suffix", third.Name)
	}

	empty = mustSaveFeedback(t, s, feedbackRequest{
		Title:    "",
		Markdown: "Untitled report",
	})
	if empty.Name != "20261129-1405__feedback" {
		t.Errorf("empty title Name = %q, want fallback slug", empty.Name)
	}

	sym = mustSaveFeedback(t, s, feedbackRequest{
		Title:    "   !!! ??? ---   ",
		Markdown: "Symbol title report",
	})
	if sym.Name != "20261129-1405__feedback-2" {
		t.Errorf("symbol title Name = %q, want fallback slug -2", sym.Name)
	}

	long = mustSaveFeedback(t, s, feedbackRequest{
		Title:    strings.Repeat("a", 39) + " bb cc dd",
		Markdown: "Long title report",
	})
	if long.Name != "20261129-1405__"+strings.Repeat("a", 39) {
		t.Errorf("long title Name = %q, want trimmed 39-char slug", long.Name)
	}
}

func TestFeedbackSaveReportsRepoRelativePath(t *testing.T) {
	var (
		repo  = t.TempDir()
		dir   = filepath.Join(repo, ".bugreports")
		fixed = time.Date(2026, 11, 29, 14, 10, 0, 0, time.Local)
		s     = siteOver(builtSite(), "http://127.0.0.1:8099", dir, log.New(io.Discard, "", 0))
		saved feedbackSaved
		err   error
	)
	if err = os.Mkdir(filepath.Join(repo, ".git"), 0o755); err != nil {
		t.Fatalf("mkdir .git: %v", err)
	}
	s.now = func() time.Time {
		return fixed
	}
	saved = mustSaveFeedback(t, s, feedbackRequest{
		Title:    "Repo path check",
		Markdown: "# Check",
	})
	if saved.Parts != ".bugreports/20261129-1410__repo-path-check" {
		t.Errorf("saved.Parts = %q, want repo-relative path", saved.Parts)
	}
	if saved.Path != ".bugreports/20261129-1410__repo-path-check/report.md" {
		t.Errorf("saved.Path = %q, want repo-relative report.md path", saved.Path)
	}
}

func TestFeedbackPartUploadsPNGAndJSON(t *testing.T) {
	var (
		fixed  = time.Date(2026, 11, 29, 14, 20, 0, 0, time.Local)
		s, dir = newFeedbackSite(t, fixed)
		saved  = mustSaveFeedback(t, s, feedbackRequest{
			Title:    "Screenshot test",
			Markdown: "# Shots",
		})
		pngData  = append(append([]byte{}, pngMagic...), []byte("fake-png-chunks")...)
		jsonData = []byte(`{"events":[{"at":12}]}`)
		rec      *httptest.ResponseRecorder
		cc       string
		partResp feedbackPartSaved
		disk     []byte
		err      error
	)
	rec = postFeedbackPart(s, saved.Name, "shot-1.png", pngData)
	if rec.Code != http.StatusCreated {
		t.Fatalf("POST PNG part = %d, want 201: %s", rec.Code, rec.Body.String())
	}
	if cc = rec.Header().Get("Cache-Control"); cc != "no-store" {
		t.Errorf("PNG Cache-Control = %q, want no-store", cc)
	}
	if err = json.Unmarshal(rec.Body.Bytes(), &partResp); err != nil {
		t.Fatalf("decode partResp: %v", err)
	}
	if partResp.Path != saved.Parts+"/shot-1.png" {
		t.Errorf("partResp.Path = %q, want %q", partResp.Path, saved.Parts+"/shot-1.png")
	}
	if disk, err = os.ReadFile(filepath.Join(dir, saved.Name, "shot-1.png")); err != nil {
		t.Fatalf("read shot-1.png: %v", err)
	}
	if !bytes.Equal(disk, pngData) {
		t.Errorf("shot-1.png bytes mismatch")
	}

	rec = postFeedbackPart(s, saved.Name, "recording.json", jsonData)
	if rec.Code != http.StatusCreated {
		t.Fatalf("POST JSON part = %d, want 201: %s", rec.Code, rec.Body.String())
	}
	if disk, err = os.ReadFile(filepath.Join(dir, saved.Name, "recording.json")); err != nil {
		t.Fatalf("read recording.json: %v", err)
	}
	if !bytes.Equal(disk, jsonData) {
		t.Errorf("recording.json bytes mismatch")
	}
}

func TestFeedbackSaveRejections(t *testing.T) {
	var (
		fixed = time.Date(2026, 11, 29, 14, 30, 0, 0, time.Local)
		s, _  = newFeedbackSite(t, fixed)
		cases = []struct {
			name string
			body []byte
			want int
		}{
			{
				name: "empty markdown",
				body: []byte(`{"title":"x","markdown":"   \n\t "}`),
				want: http.StatusBadRequest,
			},
			{
				name: "malformed json",
				body: []byte(`{"title":"x"`),
				want: http.StatusBadRequest,
			},
			{
				name: "traversal part name",
				body: []byte(`{"title":"x","markdown":"hi","partNames":["../evil.png"]}`),
				want: http.StatusBadRequest,
			},
			{
				name: "report.md in partNames",
				body: []byte(`{"title":"x","markdown":"hi","partNames":["report.md"]}`),
				want: http.StatusBadRequest,
			},
			{
				name: "wav rejected",
				body: []byte(`{"title":"x","markdown":"hi","partNames":["narration.wav"]}`),
				want: http.StatusBadRequest,
			},
			{
				name: "double dot in partNames",
				body: []byte(`{"title":"x","markdown":"hi","partNames":["a..b.png"]}`),
				want: http.StatusBadRequest,
			},
			{
				name: "duplicate partNames",
				body: []byte(`{"title":"x","markdown":"hi","partNames":["shot-1.png","shot-1.png"]}`),
				want: http.StatusBadRequest,
			},
		}
		tooMany  []string
		raw      []byte
		oversize []byte
		rec      *httptest.ResponseRecorder
		err      error
	)
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			var r = postFeedback(s, tc.body)
			if r.Code != tc.want {
				t.Errorf("POST /api/feedback (%s) = %d, want %d: %s", tc.name, r.Code, tc.want, r.Body.String())
			}
		})
	}

	tooMany = make([]string, maxFeedbackParts+1)
	for i := range tooMany {
		tooMany[i] = fmt.Sprintf("part-%d.txt", i)
	}
	if raw, err = json.Marshal(feedbackRequest{
		Title:     "many parts",
		Markdown:  "body",
		PartNames: tooMany,
	}); err != nil {
		t.Fatalf("marshal tooMany: %v", err)
	}
	if rec = postFeedback(s, raw); rec.Code != http.StatusBadRequest {
		t.Errorf("65 partNames = %d, want 400", rec.Code)
	}

	oversize = bytes.Repeat([]byte("a"), maxFeedbackBytes+1)
	if rec = postFeedback(s, oversize); rec.Code != http.StatusRequestEntityTooLarge {
		t.Errorf("oversized report = %d, want 413: %s", rec.Code, rec.Body.String())
	}
}

func TestFeedbackPartRejectionsAndCaps(t *testing.T) {
	var (
		fixed  = time.Date(2026, 11, 29, 14, 40, 0, 0, time.Local)
		s, dir = newFeedbackSite(t, fixed)
		saved  = mustSaveFeedback(t, s, feedbackRequest{
			Title:    "Part errors",
			Markdown: "# Body",
		})
		validPNG = append(append([]byte{}, pngMagic...), []byte("ok")...)
		rec      *httptest.ResponseRecorder
		err      error
	)
	// Nonexistent report -> 404.
	if rec = postFeedbackPart(s, "20261129-1440__missing", "notes.txt", []byte("x")); rec.Code != http.StatusNotFound {
		t.Errorf("nonexistent report = %d, want 404", rec.Code)
	}
	// Traversal report -> 404.
	if rec = postFeedbackPart(s, "../etc", "notes.txt", []byte("x")); rec.Code != http.StatusNotFound {
		t.Errorf("traversal report = %d, want 404", rec.Code)
	}
	// Folder without report.md -> 404.
	if err = os.Mkdir(filepath.Join(dir, "20261129-1440__orphan"), 0o755); err != nil {
		t.Fatalf("mkdir orphan: %v", err)
	}
	if rec = postFeedbackPart(s, "20261129-1440__orphan", "notes.txt", []byte("x")); rec.Code != http.StatusNotFound {
		t.Errorf("orphan folder without report.md = %d, want 404", rec.Code)
	}
	// Bad part names -> 400.
	for _, bad := range []string{"../evil.png", "report.md", "narration.wav", "a..b.png", "UPPER.txt"} {
		if rec = postFeedbackPart(s, saved.Name, bad, []byte("x")); rec.Code != http.StatusBadRequest {
			t.Errorf("bad part name %q = %d, want 400", bad, rec.Code)
		}
	}
	// Bad PNG magic -> 400.
	if rec = postFeedbackPart(s, saved.Name, "shot-1.png", []byte("not-a-png")); rec.Code != http.StatusBadRequest {
		t.Errorf("bad PNG magic = %d, want 400", rec.Code)
	}
	// Invalid JSON -> 400.
	if rec = postFeedbackPart(s, saved.Name, "recording.json", []byte("{bad")); rec.Code != http.StatusBadRequest {
		t.Errorf("invalid JSON part = %d, want 400", rec.Code)
	}
	// Oversized part -> 413.
	if rec = postFeedbackPart(s, saved.Name, "huge.txt", bytes.Repeat([]byte("z"), maxFeedbackPartBytes+1)); rec.Code != http.StatusRequestEntityTooLarge {
		t.Errorf("oversized part = %d, want 413", rec.Code)
	}
	// Duplicate part -> 409.
	if rec = postFeedbackPart(s, saved.Name, "shot-1.png", validPNG); rec.Code != http.StatusCreated {
		t.Fatalf("first shot-1.png = %d, want 201", rec.Code)
	}
	if rec = postFeedbackPart(s, saved.Name, "shot-1.png", validPNG); rec.Code != http.StatusConflict {
		t.Errorf("duplicate shot-1.png = %d, want 409", rec.Code)
	}
	// Cap at 64 parts: shot-1.png is #1, write 63 more, then #65 must return 400.
	for i := 2; i <= maxFeedbackParts; i++ {
		if rec = postFeedbackPart(s, saved.Name, fmt.Sprintf("part-%d.txt", i), []byte("ok")); rec.Code != http.StatusCreated {
			t.Fatalf("part %d = %d, want 201: %s", i, rec.Code, rec.Body.String())
		}
	}
	if rec = postFeedbackPart(s, saved.Name, "part-65.txt", []byte("too many")); rec.Code != http.StatusBadRequest {
		t.Errorf("65th part = %d, want 400: %s", rec.Code, rec.Body.String())
	}
}

func TestFeedbackIndexListsNewestFirstAndHandlesAbsentDir(t *testing.T) {
	var (
		t1     = time.Date(2026, 11, 29, 14, 1, 0, 0, time.Local)
		t2     = time.Date(2026, 11, 29, 14, 2, 0, 0, time.Local)
		s, dir = newFeedbackSite(t, t1)
		rec    *httptest.ResponseRecorder
		cc     string
		list   feedbackList
		first  feedbackSaved
		second feedbackSaved
		err    error
	)
	// Before first write: empty list, 200 OK.
	rec = get(s, "/api/feedback")
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/feedback before writes = %d, want 200: %s", rec.Code, rec.Body.String())
	}
	if cc = rec.Header().Get("Cache-Control"); cc != "no-store" {
		t.Errorf("Cache-Control = %q, want no-store", cc)
	}
	if rec.Body.String() != `{"reports":[]}` {
		t.Errorf("empty list body = %s, want {\"reports\":[]}", rec.Body.String())
	}

	first = mustSaveFeedback(t, s, feedbackRequest{
		Title:    "Earlier",
		Markdown: "# Earlier",
	})
	s.now = func() time.Time {
		return t2
	}
	second = mustSaveFeedback(t, s, feedbackRequest{
		Title:    "Later",
		Markdown: "# Later",
	})
	// Add a non-report file and an empty subdir; both must be skipped.
	if err = os.WriteFile(filepath.Join(dir, "stray.txt"), []byte("ignore"), 0o644); err != nil {
		t.Fatalf("write stray.txt: %v", err)
	}
	if err = os.Mkdir(filepath.Join(dir, "20261129-1403__incomplete"), 0o755); err != nil {
		t.Fatalf("mkdir incomplete: %v", err)
	}

	rec = get(s, "/api/feedback")
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/feedback = %d, want 200: %s", rec.Code, rec.Body.String())
	}
	if err = json.Unmarshal(rec.Body.Bytes(), &list); err != nil {
		t.Fatalf("decode feedbackList: %v", err)
	}
	if len(list.Reports) != 2 {
		t.Fatalf("len(list.Reports) = %d, want 2: %+v", len(list.Reports), list.Reports)
	}
	if list.Reports[0].Name != second.Name || list.Reports[1].Name != first.Name {
		t.Errorf("order = [%s, %s], want [%s, %s]", list.Reports[0].Name, list.Reports[1].Name, second.Name, first.Name)
	}
	if list.Reports[0].Path != second.Path {
		t.Errorf("list.Reports[0].Path = %q, want %q", list.Reports[0].Path, second.Path)
	}
}

func TestFeedbackMemberServesAndRejects(t *testing.T) {
	var (
		fixed  = time.Date(2026, 11, 29, 14, 50, 0, 0, time.Local)
		s, dir = newFeedbackSite(t, fixed)
		saved  = mustSaveFeedback(t, s, feedbackRequest{
			Title:    "Member reads",
			Markdown: "# Hello\n",
		})
		pngData = append(append([]byte{}, pngMagic...), []byte("img")...)
		wantOK  = []struct {
			file string
			ct   string
			body []byte
		}{
			{
				file: "report.md",
				ct:   "text/markdown; charset=utf-8",
				body: []byte("# Hello\n"),
			},
			{
				file: "recording.json",
				ct:   "application/json",
				body: []byte(`{"ok":true}`),
			},
			{
				file: "shot-1.png",
				ct:   "image/png",
				body: pngData,
			},
			{
				file: "notes.txt",
				ct:   "text/plain; charset=utf-8",
				body: []byte("plain"),
			},
		}
		want404 = []string{
			"/api/feedback/20261129-1450__missing/report.md",
			"/api/feedback/" + saved.Name + "/missing.txt",
			"/api/feedback/" + saved.Name + "/narration.wav",
			"/api/feedback/%2e%2e/report.md",
			"/api/feedback/" + saved.Name + "/%2e%2e%2freport.md",
		}
		rec *httptest.ResponseRecorder
		ct  string
		cc  string
		err error
	)
	if rec = postFeedbackPart(s, saved.Name, "recording.json", []byte(`{"ok":true}`)); rec.Code != http.StatusCreated {
		t.Fatalf("upload recording.json = %d", rec.Code)
	}
	if rec = postFeedbackPart(s, saved.Name, "shot-1.png", pngData); rec.Code != http.StatusCreated {
		t.Fatalf("upload shot-1.png = %d", rec.Code)
	}
	if rec = postFeedbackPart(s, saved.Name, "notes.txt", []byte("plain")); rec.Code != http.StatusCreated {
		t.Fatalf("upload notes.txt = %d", rec.Code)
	}
	// Plant a .wav file directly on disk; member route must still reject it.
	if err = os.WriteFile(filepath.Join(dir, saved.Name, "narration.wav"), []byte("RIFF"), 0o644); err != nil {
		t.Fatalf("plant narration.wav: %v", err)
	}

	for _, tc := range wantOK {
		rec = get(s, "/api/feedback/"+saved.Name+"/"+tc.file)
		if rec.Code != http.StatusOK {
			t.Errorf("GET %s = %d, want 200: %s", tc.file, rec.Code, rec.Body.String())
			continue
		}
		if ct = rec.Header().Get("Content-Type"); ct != tc.ct {
			t.Errorf("GET %s Content-Type = %q, want %q", tc.file, ct, tc.ct)
		}
		if cc = rec.Header().Get("Cache-Control"); cc != "no-store" {
			t.Errorf("GET %s Cache-Control = %q, want no-store", tc.file, cc)
		}
		if !bytes.Equal(rec.Body.Bytes(), tc.body) {
			t.Errorf("GET %s body mismatch", tc.file)
		}
	}

	for _, p := range want404 {
		rec = get(s, p)
		if rec.Code != http.StatusNotFound {
			t.Errorf("GET %s = %d, want 404", p, rec.Code)
		}
	}
}

func TestFeedbackDisabledMode(t *testing.T) {
	var (
		s   = siteOver(builtSite(), "http://127.0.0.1:8099", "", log.New(io.Discard, "", 0))
		rec *httptest.ResponseRecorder
		cfg struct {
			Registry string `json:"registry"`
			Feedback bool   `json:"feedback"`
		}
		err error
	)
	rec = get(s, "/config.json")
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /config.json = %d, want 200", rec.Code)
	}
	if err = json.Unmarshal(rec.Body.Bytes(), &cfg); err != nil {
		t.Fatalf("decode config.json: %v", err)
	}
	if cfg.Feedback {
		t.Errorf("config.json feedback = true, want false when FeedbackDir is empty")
	}
	rec = postFeedback(s, []byte(`{"title":"x","markdown":"hi"}`))
	if rec.Code != http.StatusMethodNotAllowed && rec.Code != http.StatusNotFound {
		t.Errorf("POST /api/feedback when disabled = %d, want 405 or 404", rec.Code)
	}
	rec = get(s, "/api/feedback")
	if rec.Code != http.StatusNotFound {
		t.Errorf("GET /api/feedback when disabled = %d, want 404", rec.Code)
	}
	rec = get(s, "/api/feedback/20261129-1450__x/report.md")
	if rec.Code != http.StatusNotFound {
		t.Errorf("GET /api/feedback/{name}/{file} when disabled = %d, want 404", rec.Code)
	}
}

func TestIsLoopbackAddr(t *testing.T) {
	var (
		cases = []struct {
			addr string
			want bool
		}{
			{
				addr: "127.0.0.1:8100",
				want: true,
			},
			{
				addr: "127.0.0.2:8100",
				want: true,
			},
			{
				addr: "[::1]:8100",
				want: true,
			},
			{
				addr: "localhost:8100",
				want: true,
			},
			{
				addr: "LOCALHOST:8100",
				want: true,
			},
			{
				addr: "0.0.0.0:8100",
				want: false,
			},
			{
				addr: ":8100",
				want: false,
			},
			{
				addr: "10.0.0.5:8100",
				want: false,
			},
			{
				addr: "[::]:8100",
				want: false,
			},
			{
				addr: "not-a-hostport",
				want: false,
			},
		}
		got bool
	)
	for _, tc := range cases {
		if got = isLoopbackAddr(tc.addr); got != tc.want {
			t.Errorf("isLoopbackAddr(%q) = %v, want %v", tc.addr, got, tc.want)
		}
	}
}

func TestRunWarnsOnNonLoopbackWithFeedback(t *testing.T) {
	var runOnce = func(t *testing.T, addr, feedbackDir string) string {
		t.Helper()
		var (
			ctx, cancel = context.WithCancel(context.Background())
			c           = New()
			logs        bytes.Buffer
			ready       = make(chan string, 1)
			done        = make(chan error, 1)
			err         error
		)
		c.Addr = addr
		c.FeedbackDir = feedbackDir
		go func() {
			done <- c.run(ctx, log.New(&logs, "", 0), ready)
		}()
		select {
		case <-ready:
		case err = <-done:
			cancel()
			t.Fatalf("run(%q) failed before listen: %v", addr, err)
		case <-time.After(10 * time.Second):
			cancel()
			t.Fatalf("run(%q) did not listen", addr)
		}
		cancel()
		select {
		case err = <-done:
			if err != nil {
				t.Errorf("run(%q) ended with %v", addr, err)
			}
		case <-time.After(10 * time.Second):
			t.Errorf("run(%q) did not stop", addr)
		}
		return logs.String()
	}

	var (
		nonLoopbackWarn = runOnce(t, "0.0.0.0:0", filepath.Join(t.TempDir(), "fb"))
		nonLoopbackOff  = runOnce(t, "0.0.0.0:0", "")
		loopbackOn      = runOnce(t, "127.0.0.1:0", filepath.Join(t.TempDir(), "fb"))
	)
	if !strings.Contains(nonLoopbackWarn, "non-loopback") || !strings.Contains(nonLoopbackWarn, `--feedback-dir=""`) {
		t.Errorf("expected non-loopback warning with disable hint, got:\n%s", nonLoopbackWarn)
	}
	if strings.Contains(nonLoopbackOff, "WARNING:") {
		t.Errorf("did not expect warning when FeedbackDir is empty, got:\n%s", nonLoopbackOff)
	}
	if strings.Contains(loopbackOn, "WARNING:") {
		t.Errorf("did not expect warning on loopback address, got:\n%s", loopbackOn)
	}
}
