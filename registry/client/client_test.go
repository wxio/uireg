package client_test

import (
	"encoding/pem"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"github.com/wxio/uireg/registry/client"
)

// TestCAFileOrder is the order of 007 prd section 2: the flag, then
// UIREG_CA, then nothing.
func TestCAFileOrder(t *testing.T) {
	t.Setenv(client.EnvCA, "/from/env.pem")
	if got := client.CAFile("/from/flag.pem"); got != "/from/flag.pem" {
		t.Errorf("the flag did not win: %q", got)
	}
	if got := client.CAFile(""); got != "/from/env.pem" {
		t.Errorf("the variable was not read: %q", got)
	}
	t.Setenv(client.EnvCA, "")
	if got := client.CAFile(""); got != "" {
		t.Errorf("no source still answered %q", got)
	}
}

// TestNewRefusesABadCAFile: a path that is not there, and a file with
// no certificate in it, each fail before the first call.
func TestNewRefusesABadCAFile(t *testing.T) {
	var (
		noPEM = filepath.Join(t.TempDir(), "not-a-cert.pem")
		err   error
	)
	if _, err = client.New("", filepath.Join(t.TempDir(), "absent.pem")); err == nil {
		t.Error("New took a CA file that is not there")
	}
	if err = os.WriteFile(noPEM, []byte("not a certificate"), 0o644); err != nil {
		t.Fatalf("WriteFile: %v", err)
	}
	if _, err = client.New("", noPEM); err == nil {
		t.Error("New took a CA file with no certificate in it")
	}
}

// TestNewTrustsTheCAFile: with the server's own certificate as the CA
// file, a call over HTTPS answers; without it, the self-signed
// certificate is refused.
func TestNewTrustsTheCAFile(t *testing.T) {
	t.Setenv(client.EnvCA, "")
	var (
		ts = httptest.NewTLSServer(http.HandlerFunc(
			func(w http.ResponseWriter, r *http.Request) {
				_, _ = w.Write([]byte(`{"components":[]}`))
			},
		))
		ca  = filepath.Join(t.TempDir(), "ca.pem")
		cl  *client.Client
		err error
	)
	defer ts.Close()
	if err = os.WriteFile(ca, pem.EncodeToMemory(&pem.Block{
		Type:  "CERTIFICATE",
		Bytes: ts.Certificate().Raw,
	}), 0o644); err != nil {
		t.Fatalf("writing the CA file: %v", err)
	}
	if cl, err = client.New(ts.URL, ca); err != nil {
		t.Fatalf("New with the CA file: %v", err)
	}
	if _, err = cl.Index(); err != nil {
		t.Errorf("the index over HTTPS: %v", err)
	}
	if cl, err = client.New(ts.URL, ""); err != nil {
		t.Fatalf("New with no CA file: %v", err)
	}
	if _, err = cl.Index(); err == nil {
		t.Error("the client trusted a self-signed certificate with no CA file")
	}
}
