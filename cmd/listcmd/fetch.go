package listcmd

import (
	"bytes"
	"fmt"
	"io"
	"os"
	"path/filepath"

	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/client"
	"github.com/wxio/uireg/registry/fetch"
	"github.com/wxio/uireg/registry/pack"
	"github.com/wxio/uireg/registry"
)

// FetchCmd is the flags of `uireg fetch`: one version, unpacked into a
// directory.
//
// It reads a published version from a registry, or, with `--file`, a
// local package. Either way the bytes are written through package fetch,
// which holds no guard of its own: the paths go through
// [registry.CheckPath] and a local package through [registry.Unpack],
// the guards of prd section 13.7 that `uireg serve` reads an upload
// with.
type FetchCmd struct {
	// Component is a slice so that it may be left out: with --file there
	// is nothing to name. opts takes a non-slice argument as required.
	Component []string `opts:"mode=arg,name=component,min=0,max=1" help:"The component, as <name>[@<version>]. A version that is left out is the highest the registry holds. With --file it is not read."`
	Dir       string   `opts:"short=d" help:"Where to unpack. It defaults to <name>-<version> in the working directory. A file that is there already is refused: a fetch writes over nothing."`
	File      string   `opts:"short=f,name=file" help:"Unpack this local package instead of asking a registry, as the .tgz uireg pack wrote. It is the way to read a package before it is published."`
	Registry  string   `opts:"short=r,env=UIREG_URL" help:"The registry's URL. It defaults to UIREG_URL, then to http://127.0.0.1:8099."`
	CA        string   `opts:"name=ca,env=UIREG_CA" help:"A PEM file of certificates to trust, as the tls/cert.pem a registry generates under its root. It defaults to UIREG_CA. An HTTPS registry with a self-signed pair refuses the call without it."`
	MaxUpload int64    `opts:"name=max-upload" help:"The caps a local package is read with, as the registry's --max-upload: the whole package is eight times it, one member four times. It is not read for a fetch from a registry, whose members come one at a time."`
	JSON      bool     `opts:"name=json" help:"Print the manifest of what was written as ADL JSON, and nothing else. It names every member and its hash."`

	// Stdout is where the command prints. A test sets it; a run from the
	// command line leaves it nil, which is standard output. opts skips
	// it: it is not a flag.
	Stdout io.Writer `opts:"-"`
}

// NewFetchCmd carries the defaults. The directory is derived from the
// version, so it has none here.
func NewFetchCmd() *FetchCmd {
	return &FetchCmd{
		MaxUpload: registry.DefaultMaxUpload,
	}
}

// Run writes one version into a directory.
func (c *FetchCmd) Run() error {
	var out io.Writer = os.Stdout
	if c.Stdout != nil {
		out = c.Stdout
	}
	return c.run(out)
}

// run is Run with its output, so a test reads what a person sees.
func (c *FetchCmd) run(out io.Writer) error {
	var (
		files   map[string][]byte
		m       uireg.Manifest
		dir     string
		written []string
		err     error
	)
	if c.File != "" {
		if len(c.Component) > 0 {
			return fmt.Errorf(
				"--file names a package and %q names a version; a fetch reads one of the two",
				c.Component[0],
			)
		}
		if files, m, err = c.readFile(); err != nil {
			return err
		}
	} else if files, m, err = c.readRegistry(); err != nil {
		return err
	}
	if dir = c.Dir; dir == "" {
		dir = m.Name + "-" + m.Version
	}
	if written, err = fetch.Write(dir, files); err != nil {
		return err
	}
	if c.JSON {
		return client.PrintADL(out, &m, uireg.Encode_Manifest)
	}
	fmt.Fprintf(out, "uireg fetch wrote %s %s into %s\n", m.Name, m.Version, filepath.ToSlash(dir))
	for _, member := range written {
		fmt.Fprintf(out, "  %-24s %d bytes\n", member, len(files[member]))
	}
	return nil
}

// readFile reads a local package: [registry.Unpack], with the
// registry's own caps for the upload cap given.
func (c *FetchCmd) readFile() (map[string][]byte, uireg.Manifest, error) {
	var (
		files map[string][]byte
		m     uireg.Manifest
		data  []byte
		err   error
	)
	if data, err = os.ReadFile(c.File); err != nil {
		return nil, m, err
	}
	if files, err = registry.Unpack(bytes.NewReader(data), fetch.Limits(c.MaxUpload)); err != nil {
		return nil, m, fmt.Errorf("%s: %w", c.File, err)
	}
	if m, err = pack.ManifestOf(files); err != nil {
		return nil, m, fmt.Errorf("%s: %w", c.File, err)
	}
	return files, m, nil
}

// readRegistry reads one published version: the manifest, then each
// member it names. The client checks every member against the manifest's
// own hash and size, so nothing the manifest does not describe is
// written.
//
// The members are read one at a time, so the registry's package caps do
// not apply. The manifest's own sizes are the cap here: a fetch reads
// what one manifest names and no more.
func (c *FetchCmd) readRegistry() (map[string][]byte, uireg.Manifest, error) {
	var (
		cl      *client.Client
		files   = map[string][]byte{}
		m       uireg.Manifest
		text    string
		name    string
		version string
		data    []byte
		err     error
	)
	if cl, err = client.New(c.Registry, c.CA); err != nil {
		return nil, m, err
	}
	if len(c.Component) == 1 {
		text = c.Component[0]
	}
	if name, version, err = parseTarget(cl, text); err != nil {
		return nil, m, err
	}
	if m, data, err = cl.Manifest(name, version); err != nil {
		return nil, m, err
	}
	// The manifest goes in the directory too, so a fetched directory is
	// the package: `uireg fetch` then `uireg publish` is a round trip.
	files[pack.ManifestMember] = data
	for _, ref := range Members(m) {
		if data, err = cl.Member(name, version, ref); err != nil {
			return nil, m, err
		}
		files[ref.Path] = data
	}
	return files, m, nil
}
