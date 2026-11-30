package servecmd

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/wxio/uireg/registry"
)

// TestCheckAddr is prd section 13.1: the address must be loopback
// unless the flag says otherwise.
func TestCheckAddr(t *testing.T) {
	for _, c := range []struct {
		name     string
		addr     string
		insecure bool
		ok       bool
	}{
		{name: "the default", addr: "127.0.0.1:8099", ok: true},
		{name: "another loopback address", addr: "127.0.0.2:8099", ok: true},
		{name: "the name localhost", addr: "localhost:8099", ok: true},
		{name: "IPv6 loopback", addr: "[::1]:8099", ok: true},
		{name: "every interface", addr: "0.0.0.0:8099", ok: false},
		{name: "every interface, IPv6", addr: "[::]:8099", ok: false},
		{name: "no host at all", addr: ":8099", ok: false},
		{name: "one address of this host", addr: "192.168.1.10:8099", ok: false},
		{name: "a name that is not localhost", addr: "uireg.example:8099", ok: false},
		{name: "not host:port", addr: "8099", ok: false},
		{name: "every interface, with the flag", addr: "0.0.0.0:8099", insecure: true, ok: true},
		{name: "a name, with the flag", addr: "uireg.example:8099", insecure: true, ok: true},
	} {
		t.Run(c.name, func(t *testing.T) {
			var err = checkAddr("uireg serve", c.addr, c.insecure)
			if c.ok && err != nil {
				t.Fatalf("checkAddr(%q, %v) refused it: %v", c.addr, c.insecure, err)
			}
			if !c.ok && err == nil {
				t.Fatalf("checkAddr(%q, %v) took it", c.addr, c.insecure)
			}
			if !c.ok && !strings.Contains(err.Error(), "--insecure-anyone-may-publish") &&
				!strings.Contains(err.Error(), "host:port") {
				t.Errorf("the refusal does not name the flag: %v", err)
			}
		})
	}
}

// TestRunRefusesANonLoopbackAddress checks the refusal through Run, so
// the flag is read where the person set it. The store is not opened and
// no port is taken.
func TestRunRefusesANonLoopbackAddress(t *testing.T) {
	var (
		c = &ServeCmd{
			Flags: Flags{
				Addr: "0.0.0.0:0",
				Root: t.TempDir(),
			},
		}
		err = c.Run()
	)
	if err == nil {
		t.Fatal("Run took a non-loopback address")
	}
	if !strings.Contains(err.Error(), "--insecure-anyone-may-publish") {
		t.Errorf("the refusal does not name the flag: %v", err)
	}
}

// startServe runs one serve on a free port and answers its address.
// The server stops with the test, and a stop error fails it.
func startServe(t *testing.T, c *ServeCmd) string {
	t.Helper()
	var (
		ctx, cancel = context.WithCancel(context.Background())
		ready       = make(chan string, 1)
		done        = make(chan error, 1)
		addr        string
		err         error
	)
	c.Addr = "127.0.0.1:0"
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
	t.Cleanup(func() {
		cancel()
		select {
		case err := <-done:
			if err != nil {
				t.Errorf("run ended with %v", err)
			}
		case <-time.After(10 * time.Second):
			t.Error("run did not stop")
		}
	})
	return addr
}

// getBody reads one route of a serve under test.
func getBody(t *testing.T, addr, path string) (int, []byte) {
	t.Helper()
	var (
		res  *http.Response
		data []byte
		err  error
	)
	if res, err = http.Get("http://" + addr + path); err != nil {
		t.Fatalf("GET %s: %v", path, err)
	}
	defer res.Body.Close()
	if data, err = io.ReadAll(res.Body); err != nil {
		t.Fatalf("reading GET %s: %v", path, err)
	}
	return res.StatusCode, data
}

// TestRunComposesAnUpstream is phase 6's assembly, 005 prd section 6:
// a second registry as the upstream of the first. The downstream's
// index names the upstream's version to the "upstream" store, and the
// member route serves the upstream's bytes, digest-checked.
func TestRunComposesAnUpstream(t *testing.T) {
	var (
		one  = NewServeCmd()
		two  = NewServeCmd()
		body struct {
			Components []registry.Component `json:"components"`
		}
		addr1  string
		addr2  string
		status int
		data   []byte
		want   []byte
		err    error
	)
	// The upstream: seeded with the registry package's fixture,
	// fixture.widget 1.2.0.
	one.Root = t.TempDir()
	one.Components = filepath.Join("..", "..", "registry", "testdata", "components")
	addr1 = startServe(t, one)
	// The downstream: an empty root, no bundle, the upstream composed.
	two.Root = t.TempDir()
	two.Components = filepath.Join(t.TempDir(), "none")
	two.Upstream = "http://" + addr1
	addr2 = startServe(t, two)
	status, data = getBody(t, addr2, "/v1/index.json")
	if status != http.StatusOK {
		t.Fatalf("GET /v1/index.json answered %d: %s", status, data)
	}
	if err = json.Unmarshal(data, &body); err != nil {
		t.Fatalf("the answer is not an index: %v: %s", err, data)
	}
	if len(body.Components) != 1 || body.Components[0].Name != "fixture.widget" {
		t.Fatalf("the index is %s, want the upstream's fixture.widget", data)
	}
	if len(body.Components[0].Stores) != 1 || body.Components[0].Stores[0] != "upstream" {
		t.Errorf("the stores are %v, want [upstream]", body.Components[0].Stores)
	}
	// The member route walks to the upstream, and the bytes are the
	// fixture's own.
	status, data = getBody(t, addr2, "/v1/c/fixture.widget/1.2.0/component.js")
	if status != http.StatusOK {
		t.Fatalf("GET the member answered %d: %s", status, data)
	}
	if want, err = os.ReadFile(filepath.Join(
		"..", "..", "registry", "testdata", "components", "widget", "component.js",
	)); err != nil {
		t.Fatalf("the fixture member: %v", err)
	}
	if !bytes.Equal(data, want) {
		t.Error("the member is not the upstream's bytes")
	}
}

// TestRunServesAFreshRoot is the phase's Done when, without the task:
// serve on a free port, read GET /v1/index.json, and stop.
func TestRunServesAFreshRoot(t *testing.T) {
	var (
		ctx, cancel = context.WithCancel(context.Background())
		c           = NewServeCmd()
		ready       = make(chan string, 1)
		done        = make(chan error, 1)
		addr        string
		res         *http.Response
		data        []byte
		err         error
	)
	defer cancel()
	c.Addr = "127.0.0.1:0"
	c.Root = t.TempDir()
	go func() {
		done <- c.run(ctx, log.New(io.Discard, "", 0), ready)
	}()
	select {
	case addr = <-ready:
	case err = <-done:
		t.Fatalf("run ended before it listened: %v", err)
	case <-time.After(10 * time.Second):
		t.Fatal("run did not listen")
	}
	if res, err = http.Get("http://" + addr + "/v1/index.json"); err != nil {
		t.Fatalf("GET /v1/index.json: %v", err)
	}
	if data, err = io.ReadAll(res.Body); err != nil {
		t.Fatalf("reading the answer: %v", err)
	}
	_ = res.Body.Close()
	if res.StatusCode != http.StatusOK {
		t.Errorf("GET /v1/index.json answered %d", res.StatusCode)
	}
	if strings.TrimSpace(string(data)) != `{"components":[]}` {
		t.Errorf("a fresh root answers %q", string(data))
	}
	cancel()
	select {
	case err = <-done:
		if err != nil {
			t.Errorf("run ended with %v", err)
		}
	case <-time.After(10 * time.Second):
		t.Fatal("run did not stop")
	}
}
