package servecmd

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"fmt"
	"log"
	"math/big"
	"net"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// pairValidity is how long a generated certificate holds: two years.
// The pair is self-signed and trusted by `--ca`, not by a browser's
// store, so the 398-day cap on publicly trusted certificates does not
// apply. Delete the pair to regenerate it.
const pairValidity = 2 * 365 * 24 * time.Hour

// The generated pair's place under the root, 007 prd section 2.
const (
	tlsDir      = "tls"
	tlsCertFile = "cert.pem"
	tlsKeyFile  = "key.pem"
)

// TLSFlags is the three flags of 007 prd section 2, `uireg-registry`'s
// own: a deployed registry crosses machines, so HTTPS is the default,
// from a pair the service generates under its root at first start.
// `uireg serve` is the dev loop's local process and stays plain HTTP.
type TLSFlags struct {
	Cert string `opts:"name=cert,short=-,env=UIREG_CERT" help:"The certificate of a real TLS pair, as a PEM file, given together with --key. The generated pair under the root is then neither written nor read. TLS is privacy on the wire, not auth: anyone who reaches the port may still publish a component and bind a key."`
	Key  string `opts:"name=key,short=-,env=UIREG_KEY" help:"The private key of the pair --cert names, as a PEM file. Give the two together, or neither."`
	HTTP bool   `opts:"name=http,short=-" help:"Serve plain HTTP, for a deploy whose proxy ends the TLS. The member base then follows X-Forwarded-Proto, and --public-url overrides it where the proxy says nothing."`
}

// check refuses the flag mixes that name no one setup: half a pair, and
// a pair beside --http. 007 plan phase 2.
func (t TLSFlags) check() error {
	if t.HTTP && (t.Cert != "" || t.Key != "") {
		return fmt.Errorf("--http serves plain HTTP, and --cert/--key name a TLS pair; give one or the other")
	}
	if t.Cert != "" && t.Key == "" {
		return fmt.Errorf("--cert is given without --key; the two go together")
	}
	if t.Key != "" && t.Cert == "" {
		return fmt.Errorf("--key is given without --cert; the two go together")
	}
	return nil
}

// setup answers the listener's TLS configuration: the pair of
// --cert/--key, or the generated pair under the root, written at the
// first start and reused after it. It logs the certificate's SHA-256
// fingerprint, which the reader of the CLI's --ca compares.
func (t TLSFlags) setup(root, host string, logger *log.Logger) (*tls.Config, error) {
	var (
		certPath = t.Cert
		keyPath  = t.Key
		cert     tls.Certificate
		err      error
	)
	if certPath == "" {
		certPath = filepath.Join(root, tlsDir, tlsCertFile)
		keyPath = filepath.Join(root, tlsDir, tlsKeyFile)
		if err = ensurePair(certPath, keyPath, host, logger); err != nil {
			return nil, err
		}
	}
	if cert, err = tls.LoadX509KeyPair(certPath, keyPath); err != nil {
		return nil, fmt.Errorf("reading the TLS pair: %w", err)
	}
	logger.Printf("the certificate:    %s", certPath)
	logger.Printf("its SHA-256 fingerprint: %s", fingerprint(cert.Certificate[0]))
	return &tls.Config{
		Certificates: []tls.Certificate{cert},
		MinVersion:   tls.VersionTLS12,
	}, nil
}

// ensurePair writes the self-signed pair where neither file is there.
// Both files there is the restart, which reuses the pair. One file
// there is half a pair, and is refused: a generate over the other half
// would silently break every --ca that trusts the old certificate.
func ensurePair(certPath, keyPath, host string, logger *log.Logger) error {
	var (
		haveCert = fileExists(certPath)
		haveKey  = fileExists(keyPath)
		err      error
	)
	if haveCert && haveKey {
		return nil
	}
	if haveCert != haveKey {
		return fmt.Errorf(
			"the TLS pair under %s is half there; delete %s and %s to regenerate it",
			filepath.Dir(certPath), certPath, keyPath,
		)
	}
	if err = generatePair(certPath, keyPath, host); err != nil {
		return fmt.Errorf("writing the TLS pair: %w", err)
	}
	logger.Printf("wrote a self-signed TLS pair under %s; delete it to regenerate", filepath.Dir(certPath))
	logger.Printf("the CLI trusts it with --ca %s, or UIREG_CA", certPath)
	return nil
}

// generatePair writes one self-signed pair: an ECDSA P-256 key, and a
// certificate over [sans] of the listen host, valid for [pairValidity].
func generatePair(certPath, keyPath, host string) error {
	var (
		dns, ips = sans(host)
		key      *ecdsa.PrivateKey
		serial   *big.Int
		tmpl     x509.Certificate
		der      []byte
		keyDER   []byte
		err      error
	)
	if key, err = ecdsa.GenerateKey(elliptic.P256(), rand.Reader); err != nil {
		return err
	}
	if serial, err = rand.Int(rand.Reader, new(big.Int).Lsh(big.NewInt(1), 128)); err != nil {
		return err
	}
	tmpl = x509.Certificate{
		SerialNumber: serial,
		Subject: pkix.Name{
			CommonName: "uireg-registry",
		},
		NotBefore:             time.Now().Add(-time.Hour),
		NotAfter:              time.Now().Add(pairValidity),
		KeyUsage:              x509.KeyUsageDigitalSignature,
		ExtKeyUsage:           []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
		BasicConstraintsValid: true,
		DNSNames:              dns,
		IPAddresses:           ips,
	}
	if der, err = x509.CreateCertificate(rand.Reader, &tmpl, &tmpl, &key.PublicKey, key); err != nil {
		return err
	}
	if keyDER, err = x509.MarshalECPrivateKey(key); err != nil {
		return err
	}
	if err = os.MkdirAll(filepath.Dir(certPath), 0o700); err != nil {
		return err
	}
	if err = os.WriteFile(certPath, pem.EncodeToMemory(&pem.Block{
		Type:  "CERTIFICATE",
		Bytes: der,
	}), 0o644); err != nil {
		return err
	}
	return os.WriteFile(keyPath, pem.EncodeToMemory(&pem.Block{
		Type:  "EC PRIVATE KEY",
		Bytes: keyDER,
	}), 0o600)
}

// sans is the names the certificate answers for. The loopback names are
// always there, because the registry is loopback by default. The listen
// host rides where it is a real address or name, and an unspecified
// host — 0.0.0.0, with the insecure flag — takes the machine's own
// hostname, which is what a caller on the network reaches it as.
func sans(host string) ([]string, []net.IP) {
	var (
		dns = []string{"localhost"}
		ips = []net.IP{net.IPv4(127, 0, 0, 1), net.IPv6loopback}
		ip  = net.ParseIP(host)
	)
	if ip != nil {
		if !ip.IsLoopback() && !ip.IsUnspecified() {
			ips = append(ips, ip)
		}
		if ip.IsUnspecified() {
			if name, err := os.Hostname(); err == nil && name != "" {
				dns = append(dns, name)
			}
		}
		return dns, ips
	}
	if host != "" && host != "localhost" {
		dns = append(dns, host)
	}
	return dns, ips
}

// fingerprint is the SHA-256 of the certificate's DER bytes, written as
// openssl writes it, so the two compare by eye.
func fingerprint(der []byte) string {
	var (
		sum   = sha256.Sum256(der)
		parts = make([]string, 0, len(sum))
	)
	for _, b := range sum {
		parts = append(parts, fmt.Sprintf("%02X", b))
	}
	return strings.Join(parts, ":")
}

// fileExists answers whether the path names a file that is there.
func fileExists(path string) bool {
	var _, err = os.Stat(path)
	return err == nil
}
