package servecmd

import (
	"bytes"
	"crypto/tls"
	"crypto/x509"
	"encoding/pem"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// TestTLSFlagsCheck is the flag refusals of 007 plan phase 2: half a
// pair, and a pair beside --http.
func TestTLSFlagsCheck(t *testing.T) {
	for _, c := range []struct {
		name  string
		flags TLSFlags
		ok    bool
		names string
	}{
		{name: "no flag at all", flags: TLSFlags{}, ok: true},
		{name: "a whole pair", flags: TLSFlags{Cert: "c.pem", Key: "k.pem"}, ok: true},
		{name: "http alone", flags: TLSFlags{HTTP: true}, ok: true},
		{name: "cert without key", flags: TLSFlags{Cert: "c.pem"}, names: "--key"},
		{name: "key without cert", flags: TLSFlags{Key: "k.pem"}, names: "--cert"},
		{name: "http beside a cert", flags: TLSFlags{HTTP: true, Cert: "c.pem"}, names: "--http"},
		{name: "http beside a key", flags: TLSFlags{HTTP: true, Key: "k.pem"}, names: "--http"},
	} {
		t.Run(c.name, func(t *testing.T) {
			var err = c.flags.check()
			if c.ok && err != nil {
				t.Fatalf("check() refused it: %v", err)
			}
			if !c.ok && err == nil {
				t.Fatal("check() took the mix")
			}
			if !c.ok && !strings.Contains(err.Error(), c.names) {
				t.Errorf("the refusal does not name %s: %v", c.names, err)
			}
		})
	}
}

// TestRegistryRunRefusesHalfAPair: the refusal reaches Run, before the
// store is opened and before a port is taken.
func TestRegistryRunRefusesHalfAPair(t *testing.T) {
	var err = (&RegistryCmd{
		Flags: Flags{
			Addr: "127.0.0.1:0",
			Root: t.TempDir(),
		},
		TLSFlags: TLSFlags{
			Cert: "cert.pem",
		},
	}).Run()
	if err == nil {
		t.Fatal("Run took --cert without --key")
	}
	if !strings.Contains(err.Error(), "--key") {
		t.Errorf("the refusal does not name --key: %v", err)
	}
}

// TestTLSSetupGeneratesAndReuses: the first setup writes the pair under
// the root and logs the fingerprint; the second reads the same pair
// back. 007 prd section 2.
func TestTLSSetupGeneratesAndReuses(t *testing.T) {
	var (
		root     = t.TempDir()
		buf      bytes.Buffer
		logger   = log.New(&buf, "", 0)
		certPath = filepath.Join(root, tlsDir, tlsCertFile)
		keyPath  = filepath.Join(root, tlsDir, tlsKeyFile)
		first    []byte
		second   []byte
		cert     *x509.Certificate
		block    *pem.Block
		err      error
	)
	if _, err = (TLSFlags{}).setup(root, "127.0.0.1", logger); err != nil {
		t.Fatalf("the first setup: %v", err)
	}
	if first, err = os.ReadFile(certPath); err != nil {
		t.Fatalf("the generated certificate: %v", err)
	}
	if _, err = os.ReadFile(keyPath); err != nil {
		t.Fatalf("the generated key: %v", err)
	}
	if !strings.Contains(buf.String(), "SHA-256 fingerprint") {
		t.Errorf("the log carries no fingerprint:\n%s", buf.String())
	}
	if !strings.Contains(buf.String(), "wrote a self-signed TLS pair") {
		t.Errorf("the log does not say the pair was written:\n%s", buf.String())
	}
	// The restart: the same pair, not a second one.
	buf.Reset()
	if _, err = (TLSFlags{}).setup(root, "127.0.0.1", logger); err != nil {
		t.Fatalf("the second setup: %v", err)
	}
	if second, err = os.ReadFile(certPath); err != nil {
		t.Fatalf("the reused certificate: %v", err)
	}
	if !bytes.Equal(first, second) {
		t.Error("the restart wrote a second pair")
	}
	if strings.Contains(buf.String(), "wrote a self-signed TLS pair") {
		t.Errorf("the restart says it wrote the pair:\n%s", buf.String())
	}
	// The certificate answers for the loopback names, so --ca works on
	// the address the registry listens on by default.
	if block, _ = pem.Decode(first); block == nil {
		t.Fatal("cert.pem holds no PEM block")
	}
	if cert, err = x509.ParseCertificate(block.Bytes); err != nil {
		t.Fatalf("parsing the certificate: %v", err)
	}
	if err = cert.VerifyHostname("127.0.0.1"); err != nil {
		t.Errorf("the certificate does not answer for 127.0.0.1: %v", err)
	}
	if err = cert.VerifyHostname("localhost"); err != nil {
		t.Errorf("the certificate does not answer for localhost: %v", err)
	}
}

// TestTLSSetupRefusesHalfAPairOnDisk: one file of the pair there is a
// refusal, not a silent regenerate over the other half.
func TestTLSSetupRefusesHalfAPairOnDisk(t *testing.T) {
	var (
		root   = t.TempDir()
		logger = log.New(io.Discard, "", 0)
		err    error
	)
	if _, err = (TLSFlags{}).setup(root, "127.0.0.1", logger); err != nil {
		t.Fatalf("the first setup: %v", err)
	}
	if err = os.Remove(filepath.Join(root, tlsDir, tlsKeyFile)); err != nil {
		t.Fatalf("removing the key: %v", err)
	}
	if _, err = (TLSFlags{}).setup(root, "127.0.0.1", logger); err == nil {
		t.Fatal("the setup regenerated over half a pair")
	}
	if !strings.Contains(err.Error(), "half there") {
		t.Errorf("the refusal does not say the pair is half there: %v", err)
	}
}

// TestRegistryServesWithAGivenPair: --cert/--key take a real pair, and
// the generated pair is neither written nor read. 007 prd section 2.
func TestRegistryServesWithAGivenPair(t *testing.T) {
	var (
		dir      = t.TempDir()
		certPath = filepath.Join(dir, "cert.pem")
		keyPath  = filepath.Join(dir, "key.pem")
		c        = NewRegistryCmd()
		addr     string
		status   int
		data     []byte
		err      error
	)
	if err = generatePair(certPath, keyPath, "127.0.0.1"); err != nil {
		t.Fatalf("generatePair: %v", err)
	}
	c.Root = t.TempDir()
	c.Components = filepath.Join(t.TempDir(), "none")
	c.Cert = certPath
	c.Key = keyPath
	addr = startRegistry(t, c)
	status, data = getBodyCA(t, certPath, "https://"+addr+"/v1/index.json")
	if status != http.StatusOK {
		t.Fatalf("GET /v1/index.json answered %d: %s", status, data)
	}
	if _, err = os.Stat(filepath.Join(c.Root, tlsDir)); !os.IsNotExist(err) {
		t.Errorf("a given pair still touched the tls directory: %v", err)
	}
}

// getBodyCA reads one route over HTTPS, trusting the PEM file alone, as
// the CLI's --ca does.
func getBodyCA(t *testing.T, caFile, url string) (int, []byte) {
	t.Helper()
	var (
		pool = x509.NewCertPool()
		ca   []byte
		cl   *http.Client
		res  *http.Response
		data []byte
		err  error
	)
	if ca, err = os.ReadFile(caFile); err != nil {
		t.Fatalf("reading the CA file: %v", err)
	}
	if !pool.AppendCertsFromPEM(ca) {
		t.Fatalf("the CA file %s holds no certificate", caFile)
	}
	cl = &http.Client{
		Transport: &http.Transport{
			TLSClientConfig: &tls.Config{
				RootCAs: pool,
			},
		},
	}
	if res, err = cl.Get(url); err != nil {
		t.Fatalf("GET %s: %v", url, err)
	}
	defer res.Body.Close()
	if data, err = io.ReadAll(res.Body); err != nil {
		t.Fatalf("reading GET %s: %v", url, err)
	}
	return res.StatusCode, data
}
