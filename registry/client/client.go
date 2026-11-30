// Package client is the one HTTP client of `uireg`: every subcommand
// that speaks to a registry goes through it, over the routes of
// docs/features/071-spike-uireg prd section 5.2.
//
// # The registry's URL has three sources, in one order
//
// `--registry`, then `UIREG_URL`, then `http://127.0.0.1:8099`, prd
// section 7. [URL] is that order, in one place, so every subcommand
// reads the same registry.
//
// # One CA file
//
// A registry of docs/features/007-registry-service serves HTTPS from a
// self-signed pair, which no system store trusts. [CAFile] is the pair's
// trust for the CLI: `--ca` on every subcommand that speaks to a
// registry, then `UIREG_CA`, then nothing, which is the system store
// alone.
//
// # One encoding
//
// A request's body and an answer's body are the ADL JSON of their
// `uireg` type, through the generated codecs of `adl/uireg`. This
// package writes no second encoding of a protocol type. The index is the
// one answer that is not an ADL type: it is the store's own shape, and
// [Client.Index] decodes it as [registry.Component].
package client

import (
	"bytes"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/adl-lang/adl-go/adl/gojson"

	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/keys"
	"github.com/wxio/uireg/registry"
)

const (
	// DefaultURL is the registry a subcommand speaks to when neither
	// --registry nor UIREG_URL names one. 8099 is free: the host
	// repository's own services take the ports below it, prd section 7.
	DefaultURL = "http://127.0.0.1:8099"

	// EnvURL is the variable that names the registry when --registry is
	// absent. The scaffold's flake.nix sets it to DefaultURL.
	EnvURL = "UIREG_URL"

	// EnvCA is the variable that names the CA file when --ca is absent.
	// The file is the registry's own tls/cert.pem where the pair is the
	// generated one, 007 prd section 2.
	EnvCA = "UIREG_CA"

	// timeout caps one call. A publish of a few hundred kilobytes over
	// loopback is milliseconds; a minute is a generous cap for a registry
	// on a tailnet.
	timeout = 60 * time.Second

	// manifestMember is the member of a version that holds the Manifest,
	// prd section 3.1. The registry serves it on the member route, from
	// the value it kept.
	manifestMember = "manifest.json"

	// errorCap is the bytes of a refusal's body the client reads into an
	// error. A refusal is one sentence; the cap keeps a wrong URL that
	// answers a web page from filling the terminal.
	errorCap = 8 << 10
)

// URL is the registry's URL: the flag, then UIREG_URL, then DefaultURL,
// prd section 7. A trailing slash is taken off, so one base joins the
// same way whichever source wrote it.
func URL(flag string) string {
	var out = flag
	if out == "" {
		out = os.Getenv(EnvURL)
	}
	if out == "" {
		out = DefaultURL
	}
	return strings.TrimRight(out, "/")
}

// CAFile is the CA file's path: the flag, then UIREG_CA, then empty,
// which trusts the system store alone.
func CAFile(flag string) string {
	var out = flag
	if out == "" {
		out = os.Getenv(EnvCA)
	}
	return out
}

// Client speaks to one registry.
type Client struct {
	base string
	http *http.Client
}

// New makes the client of one `--registry` value and one `--ca` value:
// an empty registry takes the next source of [URL], and an empty ca the
// next source of [CAFile]. The CA file is read here, once, so a path
// that reads as no certificate fails before the first call.
func New(registry, ca string) (*Client, error) {
	var (
		out = &Client{
			base: URL(registry),
			http: &http.Client{
				Timeout: timeout,
			},
		}
		file = CAFile(ca)
		pool *x509.CertPool
		data []byte
		err  error
	)
	if file == "" {
		return out, nil
	}
	if data, err = os.ReadFile(file); err != nil {
		return nil, fmt.Errorf("reading the CA file: %w", err)
	}
	pool = x509.NewCertPool()
	if !pool.AppendCertsFromPEM(data) {
		return nil, fmt.Errorf("the CA file %s holds no PEM certificate", file)
	}
	out.http.Transport = &http.Transport{
		TLSClientConfig: &tls.Config{
			RootCAs:    pool,
			MinVersion: tls.VersionTLS12,
		},
	}
	return out, nil
}

// URL is the registry this client speaks to. A command prints it, so a
// person sees which registry answered.
func (c *Client) URL() string {
	return c.base
}

// StatusError is a registry's refusal: the status it answered, and the
// reason it wrote. The reason is the registry's own sentence, which
// names the member, the key or the version it refused.
type StatusError struct {
	Method string
	URL    string
	Status int
	Body   string
}

// Error writes the refusal, with the registry's own reason.
func (e *StatusError) Error() string {
	var reason = strings.TrimSpace(e.Body)
	if reason == "" {
		reason = http.StatusText(e.Status)
	}
	return fmt.Sprintf("%s %s: %d: %s", e.Method, e.URL, e.Status, reason)
}

// Index is every component and its versions, prd section 5.2. The shape
// is the store's own, and not a type of the protocol.
func (c *Client) Index() ([]registry.Component, error) {
	var (
		body struct {
			Components []registry.Component `json:"components"`
		}
		data []byte
		err  error
	)
	if data, err = c.get("/v1/index.json"); err != nil {
		return nil, err
	}
	if err = json.Unmarshal(data, &body); err != nil {
		return nil, fmt.Errorf("the index is not an index: %w", err)
	}
	return body.Components, nil
}

// Bindings is the whole binding table, in the file's order.
func (c *Client) Bindings() ([]uireg.Binding, error) {
	var (
		out  = []uireg.Binding{}
		data []byte
		err  error
	)
	if data, err = c.get("/v1/bindings.json"); err != nil {
		return nil, err
	}
	if err = gojson.Unmarshal(data, &out, decodeBindings); err != nil {
		return nil, fmt.Errorf("the binding table is not a Vector<Binding>: %w", err)
	}
	return out, nil
}

// Resolve asks as the page asks: an Ask in, an Answer back, over POST
// /v1/resolve.
func (c *Client) Resolve(ask uireg.Ask) (uireg.Answer, error) {
	var (
		out  uireg.Answer
		body []byte
		data []byte
		err  error
	)
	if body, err = gojson.Marshal(&ask, uireg.Encode_Ask); err != nil {
		return out, err
	}
	if data, err = c.do(http.MethodPost, "/v1/resolve", "application/json", body); err != nil {
		return out, err
	}
	if err = gojson.Unmarshal(data, &out, uireg.Decode_Answer); err != nil {
		return out, fmt.Errorf("the answer is not an Answer: %w", err)
	}
	return out, nil
}

// Publish posts one package and answers the manifest the registry kept.
// A second publish of a name and a version is refused with 409, and the
// refusal names the hash the registry holds.
func (c *Client) Publish(tgz []byte) (uireg.Manifest, error) {
	var (
		out  uireg.Manifest
		data []byte
		err  error
	)
	if data, err = c.do(http.MethodPost, "/v1/publish", "application/gzip", tgz); err != nil {
		return out, err
	}
	if err = gojson.Unmarshal(data, &out, uireg.Decode_Manifest); err != nil {
		return out, fmt.Errorf("the publish answered no Manifest: %w", err)
	}
	return out, nil
}

// Bind points one key at a component and a range. A key has one
// binding: a second bind of the same key replaces the first.
func (c *Client) Bind(b uireg.Binding) error {
	var (
		body []byte
		err  error
	)
	if body, err = gojson.Marshal(&b, uireg.Encode_Binding); err != nil {
		return err
	}
	_, err = c.do(http.MethodPut, "/v1/bind", "application/json", body)
	return err
}

// Unbind removes the binding of one key. The registry answers 204
// whether or not the key was bound, so the call is idempotent and says
// nothing about what it removed; [Client.Bindings] before it is how a
// command reports the binding it took away.
func (c *Client) Unbind(k keys.Key) error {
	var err error
	_, err = c.do(
		http.MethodDelete,
		"/v1/bind?key="+url.QueryEscape(k.String()),
		"",
		nil,
	)
	return err
}

// Manifest is one version's manifest.json, over the member route: the
// value, and the bytes the registry served.
//
// A caller that writes the member writes those bytes, so the file in a
// fetched directory is the file on the wire and not a second encoding of
// it.
func (c *Client) Manifest(name, version string) (uireg.Manifest, []byte, error) {
	var (
		out  uireg.Manifest
		data []byte
		err  error
	)
	if data, err = c.get(memberPath(name, version, manifestMember)); err != nil {
		return out, nil, err
	}
	if err = gojson.Unmarshal(data, &out, uireg.Decode_Manifest); err != nil {
		return out, nil, fmt.Errorf("%s %s: the manifest is not a Manifest: %w", name, version, err)
	}
	return out, data, nil
}

// Member reads one member of one version and checks the bytes against
// the manifest's own line. The registry checks a blob against its hash
// when it reads it; this check is over the transport, so a fetch writes
// nothing a manifest does not describe.
func (c *Client) Member(name, version string, ref uireg.FileRef) ([]byte, error) {
	var (
		data []byte
		got  string
		err  error
	)
	if data, err = c.get(memberPath(name, version, ref.Path)); err != nil {
		return nil, err
	}
	if got = registry.HashBytes(data); got != ref.Sha256 {
		return nil, fmt.Errorf(
			"%s %s: the member %q arrived as %s, and the manifest says %s",
			name, version, ref.Path, got, ref.Sha256,
		)
	}
	if uint64(len(data)) != ref.Size {
		return nil, fmt.Errorf(
			"%s %s: the member %q arrived as %d bytes, and the manifest says %d",
			name, version, ref.Path, len(data), ref.Size,
		)
	}
	return data, nil
}

// Versions is one component's versions, lowest first. It answers an
// error for a component the registry does not hold, so a command says
// the name and not "no versions".
func (c *Client) Versions(name string) ([]string, error) {
	var (
		comps []registry.Component
		err   error
	)
	if comps, err = c.Index(); err != nil {
		return nil, err
	}
	for _, comp := range comps {
		if comp.Name == name {
			return comp.Versions, nil
		}
	}
	return nil, fmt.Errorf("the registry at %s holds no component %q", c.base, name)
}

// Latest is a component's highest version, as the index orders them.
func (c *Client) Latest(name string) (string, error) {
	var (
		versions []string
		err      error
	)
	if versions, err = c.Versions(name); err != nil {
		return "", err
	}
	if len(versions) == 0 {
		return "", fmt.Errorf("the component %q holds no version", name)
	}
	return versions[len(versions)-1], nil
}

// memberPath is the path of one member of one version. The name, the
// version and the member are each escaped, so a value from a person
// cannot add a query or a path part of its own.
func memberPath(name, version, member string) string {
	var parts = []string{}
	for _, p := range strings.Split(member, "/") {
		parts = append(parts, url.PathEscape(p))
	}
	return "/v1/c/" + url.PathEscape(name) + "/" + url.PathEscape(version) +
		"/" + strings.Join(parts, "/")
}

// get reads one route.
func (c *Client) get(path string) ([]byte, error) {
	return c.do(http.MethodGet, path, "", nil)
}

// do makes one call and answers the body. A status outside 2xx is a
// [StatusError], with the registry's own reason in it.
func (c *Client) do(method, path, mime string, body []byte) ([]byte, error) {
	var (
		req  *http.Request
		res  *http.Response
		full = c.base + path
		data []byte
		err  error
	)
	if req, err = http.NewRequest(method, full, bytes.NewReader(body)); err != nil {
		return nil, err
	}
	if mime != "" {
		req.Header.Set("Content-Type", mime)
	}
	if res, err = c.http.Do(req); err != nil {
		return nil, fmt.Errorf("%s %s: %w", method, full, err)
	}
	defer res.Body.Close()
	if res.StatusCode < 200 || res.StatusCode > 299 {
		data, _ = io.ReadAll(io.LimitReader(res.Body, errorCap))
		return nil, &StatusError{
			Method: method,
			URL:    full,
			Status: res.StatusCode,
			Body:   string(data),
		}
	}
	if data, err = io.ReadAll(res.Body); err != nil {
		return nil, fmt.Errorf("%s %s: reading the answer: %w", method, full, err)
	}
	return data, nil
}

// decodeBindings is the codec of the binding table: a JSON array of
// Binding, as bindings.json holds it and GET /v1/bindings.json answers
// it.
func decodeBindings(r *gojson.Reader, v *[]uireg.Binding) error {
	return gojson.DecodeVector(r, v, uireg.Decode_Binding)
}

// PrintADL prints one value of the protocol as its ADL JSON, through
// the generated codec. Every `--json` that answers one protocol value
// calls it, so the CLI's output and the wire are one encoding, prd
// section 5.1.
func PrintADL[T any](out io.Writer, v *T, enc gojson.Encoder[T]) error {
	var (
		data []byte
		err  error
	)
	if data, err = gojson.Marshal(v, enc); err != nil {
		return err
	}
	return WriteJSON(out, data)
}

// WriteJSON prints one JSON document, indented, with a newline. Every
// `--json` of the CLI ends here, so the programmatic reader meets one
// layout, prd section 7.
func WriteJSON(out io.Writer, data []byte) error {
	var (
		buf bytes.Buffer
		err error
	)
	if err = json.Indent(&buf, data, "", "  "); err != nil {
		return err
	}
	buf.WriteByte('\n')
	_, err = out.Write(buf.Bytes())
	return err
}
