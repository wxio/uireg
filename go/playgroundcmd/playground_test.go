package playgroundcmd

import (
	"context"
	"encoding/json"
	"io"
	"log"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
	"time"
)

// builtSite is a built page: the placeholder beside it, as the embed
// holds them. The tests drive siteOver directly, so they do not
// depend on whether `task playground:site` has run in this tree.
func builtSite() fstest.MapFS {
	return fstest.MapFS{
		"placeholder.html": &fstest.MapFile{
			Data: []byte("<h1>the page was not built</h1>task playground:site"),
		},
		"page/index.html": &fstest.MapFile{
			Data: []byte("<div id=\"app\"></div>"),
		},
		"page/assets/index-abc.js": &fstest.MapFile{
			Data: []byte("console.log('the page')"),
		},
	}
}

// get drives one request through the site's mux and answers the
// recorder.
func get(s *site, path string) *httptest.ResponseRecorder {
	var (
		rec = httptest.NewRecorder()
		req = httptest.NewRequest(http.MethodGet, path, nil)
	)
	s.mux().ServeHTTP(rec, req)
	return rec
}

// TestServesTheBuiltPage: the root answers index.html, an asset
// answers its bytes, and a member that is not there is a 404.
func TestServesTheBuiltPage(t *testing.T) {
	var (
		s   = siteOver(builtSite(), "http://127.0.0.1:8099", "", nil)
		rec *httptest.ResponseRecorder
	)
	if rec = get(s, "/"); rec.Code != http.StatusOK {
		t.Fatalf("GET / answered %d: %s", rec.Code, rec.Body)
	}
	if !strings.Contains(rec.Body.String(), `id="app"`) {
		t.Errorf("GET / is not index.html: %s", rec.Body)
	}
	if rec.Header().Get("ETag") == "" {
		t.Error("GET / carries no ETag")
	}
	if rec = get(s, "/assets/index-abc.js"); rec.Code != http.StatusOK {
		t.Errorf("GET the asset answered %d: %s", rec.Code, rec.Body)
	}
	if rec = get(s, "/assets/missing.js"); rec.Code != http.StatusNotFound {
		t.Errorf("GET a missing member answered %d, want 404", rec.Code)
	}
}

// TestAnswersThePlaceholderWhereThePageWasNotBuilt: every page route
// is a 503 with the committed placeholder, 008 prd section 3, as the
// tutorial's absent part answers.
func TestAnswersThePlaceholderWhereThePageWasNotBuilt(t *testing.T) {
	var (
		fsys = fstest.MapFS{
			"placeholder.html": builtSite()["placeholder.html"],
		}
		s   = siteOver(fsys, "http://127.0.0.1:8099", "", log.New(io.Discard, "", 0))
		rec *httptest.ResponseRecorder
	)
	for _, path := range []string{"/", "/assets/index-abc.js"} {
		if rec = get(s, path); rec.Code != http.StatusServiceUnavailable {
			t.Errorf("GET %s answered %d, want 503", path, rec.Code)
		}
		if !strings.Contains(rec.Body.String(), "task playground:site") {
			t.Errorf("GET %s does not name the task to run: %s", path, rec.Body)
		}
	}
}

// TestConfigCarriesTheRegistry: /config.json answers the flag's base
// and feedback state, built or not — the body is the flag's, not the
// build's.
func TestConfigCarriesTheRegistry(t *testing.T) {
	var (
		s   = siteOver(fstest.MapFS{}, "https://reg.example:8448", ".bugreports", nil)
		rec = get(s, "/config.json")
		got struct {
			Registry string `json:"registry"`
			Feedback bool   `json:"feedback"`
		}
		err error
	)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /config.json answered %d: %s", rec.Code, rec.Body)
	}
	if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
		t.Errorf("Content-Type is %q", ct)
	}
	if err = json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatalf("the body is not JSON: %v: %s", err, rec.Body)
	}
	if got.Registry != "https://reg.example:8448" {
		t.Errorf("the registry is %q", got.Registry)
	}
	if !got.Feedback {
		t.Errorf("feedback is false, want true when feedbackDir is set")
	}
}

// TestRunServes: the whole assembly, over the real embed — listen on a
// free port, answer /config.json, and stop with the context. The page
// route answers 200 or 503 by whether this tree has run
// `task playground:site`, so the test takes either and asks only that
// the route answers.
func TestRunServes(t *testing.T) {
	var (
		ctx, cancel = context.WithCancel(context.Background())
		c           = New()
		ready       = make(chan string, 1)
		done        = make(chan error, 1)
		addr        string
		resp        *http.Response
		body        []byte
		err         error
	)
	c.Addr = "127.0.0.1:0"
	c.Registry = "http://127.0.0.1:12345"
	go func() {
		done <- c.run(ctx, log.New(io.Discard, "", 0), ready)
	}()
	select {
	case addr = <-ready:
	case err = <-done:
		cancel()
		t.Fatalf("run ended before it listened: %v", err)
	case <-time.After(10 * time.Second):
		cancel()
		t.Fatal("run did not listen")
	}
	defer func() {
		cancel()
		select {
		case err := <-done:
			if err != nil {
				t.Errorf("run ended with %v", err)
			}
		case <-time.After(10 * time.Second):
			t.Error("run did not stop")
		}
	}()
	if resp, err = http.Get("http://" + addr + "/config.json"); err != nil {
		t.Fatalf("GET /config.json: %v", err)
	}
	body, _ = io.ReadAll(resp.Body)
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("GET /config.json answered %d: %s", resp.StatusCode, body)
	}
	if !strings.Contains(string(body), "http://127.0.0.1:12345") {
		t.Errorf("the config does not carry --registry: %s", body)
	}
	if resp, err = http.Get("http://" + addr + "/"); err != nil {
		t.Fatalf("GET /: %v", err)
	}
	_, _ = io.Copy(io.Discard, resp.Body)
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusServiceUnavailable {
		t.Errorf("GET / answered %d, want 200 or 503", resp.StatusCode)
	}
}
