package servecmd

import (
	"bytes"
	"context"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/wxio/uireg/cmd/bindcmd"
	"github.com/wxio/uireg/cmd/listcmd"
	"github.com/wxio/uireg/cmd/newcmd"
	"github.com/wxio/uireg/cmd/publishcmd"
)

// theBundle stands in for a built dist/component.js. A Go test runs no
// bundler: the registry stores bytes and never reads the JavaScript.
const theBundle = `export default {
  api: '1',
  renders: [{ moduleName: 'colour', name: 'Colour' }],
  keys: ['colour'],
  veditor() { return null; },
};
`

// TestRegistryRunRefusesANonLoopbackAddress: the loopback refusal is
// `serve`'s, unchanged, and the refusal names this binary.
func TestRegistryRunRefusesANonLoopbackAddress(t *testing.T) {
	var (
		c = &RegistryCmd{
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
	if !strings.Contains(err.Error(), "uireg-registry") {
		t.Errorf("the refusal does not name uireg-registry: %v", err)
	}
}

// TestRegistryWalkthrough is phase 2's Done when: the tutorial's
// publish walkthrough, against `uireg-registry` over HTTPS with the
// generated pair, the CLI trusting it by --ca. 007 plan phase 2.
//
// The steps are the tutorial's TL;DR, with a fixture for each build:
// scaffold two components, publish the first with the bare key, publish
// the second with --no-bind, bind a flag key to it, resolve both ways,
// and read a member's bytes back over HTTPS.
func TestRegistryWalkthrough(t *testing.T) {
	var (
		work   = t.TempDir()
		base   = filepath.Join(work, "familiar")
		guided = filepath.Join(work, "guided")
		c      = NewRegistryCmd()
		ca     string
		reg    string
		out    string
		status int
		data   []byte
	)
	// The shell's UIREG_CA must not stand in for the test's own --ca.
	t.Setenv("UIREG_CA", "")
	c.Root = t.TempDir()
	c.Components = filepath.Join(work, "none")
	ca = filepath.Join(c.Root, tlsDir, tlsCertFile)
	reg = "https://" + startRegistry(t, c)

	// The two directories: the type's own component, and a variant that
	// renders the same type.
	walkthroughRun(t, &newcmd.NewCmd{
		Name: "colour.Colour",
		Dir:  base,
		API:  "1",
	})
	walkthroughRun(t, &newcmd.NewCmd{
		Name:    "colour.Colour.guided",
		Dir:     guided,
		Renders: "colour.Colour",
		API:     "1",
	})
	writeBundle(t, base)
	writeBundle(t, guided)

	// Publish, trusting the generated pair by --ca. The first takes the
	// bare key; the second reaches nobody until a flag is bound to it.
	out = walkthroughRun(t, &publishcmd.PublishCmd{
		Dir:      base,
		Registry: reg,
		CA:       ca,
	})
	if !strings.Contains(out, "bound") || !strings.Contains(out, "^1.0.0") {
		t.Fatalf("the publish bound no bare key with ^1.0.0:\n%s", out)
	}
	walkthroughRun(t, &publishcmd.PublishCmd{
		Dir:      guided,
		Registry: reg,
		CA:       ca,
		NoBind:   true,
	})
	walkthroughRun(t, &bindcmd.BindCmd{
		Registry: reg,
		CA:       ca,
		Args: []string{
			"flag:colour-guided/colour.Colour",
			"colour.Colour.guided@^1.0.0",
		},
	})

	// Resolve, both ways: the bare key, and the flag.
	out = walkthroughRun(t, &listcmd.ResolveCmd{
		Registry: reg,
		CA:       ca,
		Types:    []string{"colour.Colour"},
	})
	if !strings.Contains(out, "matched colour.Colour") ||
		!strings.Contains(out, "/v1/c/colour.Colour/1.0.0/component.js") {
		t.Fatalf("the bare resolve did not answer colour.Colour 1.0.0:\n%s", out)
	}
	out = walkthroughRun(t, &listcmd.ResolveCmd{
		Registry: reg,
		CA:       ca,
		Types:    []string{"colour.Colour"},
		Flag:     []string{"colour-guided"},
	})
	if !strings.Contains(out, "colour.Colour.guided/1.0.0") {
		t.Fatalf("the flag resolve did not answer the guided variant:\n%s", out)
	}

	// A member's bytes, as the page fetches them, over the same trust.
	status, data = getBodyCA(t, ca, reg+"/v1/c/colour.Colour/1.0.0/component.js")
	if status != http.StatusOK {
		t.Fatalf("GET the member answered %d: %s", status, data)
	}
	if string(data) != theBundle {
		t.Errorf("the member is not the published bytes:\n%s", data)
	}

	// Without the CA, the self-signed pair is refused: the trust is
	// --ca's and nothing else's.
	if err := (&listcmd.ListCmd{
		Registry: reg,
		Stdout:   io.Discard,
	}).Run(); err == nil {
		t.Error("a list with no --ca trusted the self-signed pair")
	}
}

// TestRegistryServesNoTutorial: the landing page and the admin page
// answer, /tutorial/ is a 404, and the landing page does not link it.
// 007 plan phases 1 and 3: the tutorial is not served, and the landing
// page is trimmed to the pages this binary has.
//
// It runs under --http, the terminating-proxy form, which also covers
// that flag: the routes answer plain, with no pair written.
func TestRegistryServesNoTutorial(t *testing.T) {
	var (
		c      = NewRegistryCmd()
		addr   string
		status int
		data   []byte
	)
	c.Root = t.TempDir()
	c.Components = filepath.Join(t.TempDir(), "none")
	c.HTTP = true
	addr = startRegistry(t, c)
	if _, err := os.Stat(filepath.Join(c.Root, tlsDir)); !os.IsNotExist(err) {
		t.Errorf("--http still touched the tls directory: %v", err)
	}
	for _, page := range []string{"/", "/registry/"} {
		if status, data = getBody(t, addr, page); status != http.StatusOK {
			t.Errorf("GET %s answered %d: %s", page, status, data)
		}
	}
	if status, data = getBody(t, addr, "/"); status != http.StatusOK {
		t.Fatalf("GET / answered %d: %s", status, data)
	}
	if strings.Contains(string(data), "/tutorial/") {
		t.Errorf("the registry's landing page still links /tutorial/")
	}
	if status, _ = getBody(t, addr, "/tutorial/"); status != http.StatusNotFound {
		t.Errorf("GET /tutorial/ answered %d, want 404", status)
	}
}

// startRegistry runs one uireg-registry on a free port and answers its
// address. The server stops with the test, and a stop error fails it.
func startRegistry(t *testing.T, c *RegistryCmd) string {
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

// walkthroughRun runs one CLI command into a buffer and answers what it
// printed. A failure fails the test: every step of the walkthrough must
// work.
func walkthroughRun(t *testing.T, cmd interface{ Run() error }) string {
	t.Helper()
	var (
		buf bytes.Buffer
		err error
	)
	switch c := cmd.(type) {
	case *newcmd.NewCmd:
		c.Stdout = &buf
	case *publishcmd.PublishCmd:
		c.Stdout = &buf
	case *bindcmd.BindCmd:
		c.Stdout = &buf
	case *listcmd.ResolveCmd:
		c.Stdout = &buf
	default:
		t.Fatalf("%T has no Stdout this test knows", cmd)
	}
	if err = cmd.Run(); err != nil {
		t.Fatalf("%T: %v\n%s", cmd, err, buf.String())
	}
	return buf.String()
}

// writeBundle writes the dist fixture a publish reads, in place of a
// build.
func writeBundle(t *testing.T, dir string) {
	t.Helper()
	var (
		path = filepath.Join(dir, "dist", "component.js")
		err  error
	)
	if err = os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatalf("MkdirAll %s: %v", filepath.Dir(path), err)
	}
	if err = os.WriteFile(path, []byte(theBundle), 0o644); err != nil {
		t.Fatalf("WriteFile %s: %v", path, err)
	}
}
