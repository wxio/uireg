package servecmd

import (
	"context"
	"io"
	"log"
	"net/http"
	"strings"
	"testing"
	"time"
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
			var err = checkAddr(c.addr, c.insecure)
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
			Addr: "0.0.0.0:0",
			Root: t.TempDir(),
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
