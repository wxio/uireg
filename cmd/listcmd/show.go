package listcmd

import (
	"fmt"
	"io"
	"os"
	"strings"

	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/client"
	"github.com/wxio/uireg/registry/keys"
	"github.com/wxio/uireg/registry"
)

// ShowCmd is the flags of `uireg show`: one version's manifest.
type ShowCmd struct {
	Component string `opts:"mode=arg" help:"The component, as <name>[@<version>]. A version that is left out is the highest the registry holds. A semver range is not read here: uireg resolve answers a range."`
	Registry  string `opts:"short=r,env=UIREG_URL" help:"The registry's URL. It defaults to UIREG_URL, then to http://127.0.0.1:8099."`
	CA        string `opts:"name=ca,env=UIREG_CA" help:"A PEM file of certificates to trust, as the tls/cert.pem a registry generates under its root. It defaults to UIREG_CA. An HTTPS registry with a self-signed pair refuses the call without it."`
	JSON      bool   `opts:"name=json" help:"Print the manifest as ADL JSON, and nothing else. It is the same bytes the registry serves at manifest.json."`

	// Stdout is where the command prints. A test sets it; a run from the
	// command line leaves it nil, which is standard output. opts skips
	// it: it is not a flag.
	Stdout io.Writer `opts:"-"`
}

// NewShowCmd carries the defaults.
func NewShowCmd() *ShowCmd {
	return &ShowCmd{}
}

// Run prints one version's manifest.
func (c *ShowCmd) Run() error {
	var out io.Writer = os.Stdout
	if c.Stdout != nil {
		out = c.Stdout
	}
	return c.run(out)
}

// run is Run with its output, so a test reads what a person sees.
func (c *ShowCmd) run(out io.Writer) error {
	var (
		cl      *client.Client
		name    string
		version string
		m       uireg.Manifest
		err     error
	)
	if cl, err = client.New(c.Registry, c.CA); err != nil {
		return err
	}
	if name, version, err = parseTarget(cl, c.Component); err != nil {
		return err
	}
	if m, _, err = cl.Manifest(name, version); err != nil {
		return err
	}
	if c.JSON {
		return client.PrintADL(out, &m, uireg.Encode_Manifest)
	}
	fmt.Fprintf(out, "%s %s, api %s\n", m.Name, m.Version, m.Api)
	if m.Summary != "" {
		fmt.Fprintf(out, "  %s\n", m.Summary)
	}
	fmt.Fprintf(out, "  renders  %s\n", typeList(m.Renders))
	fmt.Fprintf(out, "  keys     %s\n", list(m.Keys))
	fmt.Fprintf(out, "  peers    %s\n", list(m.Peers))
	for _, ref := range Members(m) {
		fmt.Fprintf(out, "  %-24s %s %d bytes\n", ref.Path, ref.Sha256[:12], ref.Size)
	}
	return nil
}

// Members is every file a manifest names: the module, the styles where
// it has them, and each .adl. prd section 3.1 is the order.
func Members(m uireg.Manifest) []uireg.FileRef {
	var (
		out = []uireg.FileRef{m.JsModule}
		st  uireg.FileRef
		ok  bool
	)
	if st, ok = m.Styles.Cast_just(); ok {
		out = append(out, st)
	}
	return append(out, m.Adl...)
}

// parseTarget reads a `<name>[@<version>]` and answers the version to
// read. A name with no version takes the highest the index holds, so
// `uireg show <name>` is the ordinary case and asks the registry twice.
func parseTarget(cl *client.Client, text string) (string, string, error) {
	var (
		name    string
		version string
		found   bool
		err     error
	)
	if text == "" {
		return "", "", fmt.Errorf("no component is named; write <name>[@<version>]")
	}
	if name, version, found = strings.Cut(text, "@"); !found {
		if err = registry.CheckName(name); err != nil {
			return "", "", err
		}
		if version, err = cl.Latest(name); err != nil {
			return "", "", err
		}
		return name, version, nil
	}
	if err = registry.CheckName(name); err != nil {
		return "", "", err
	}
	if err = registry.CheckVersion(version); err != nil {
		return "", "", fmt.Errorf(
			"%w; uireg show and uireg fetch read one version, and uireg resolve reads a range",
			err,
		)
	}
	return name, version, nil
}

// typeList writes a vector of scoped names, through the one printer of
// package keys.
func typeList(ts []uireg.TypeName) string {
	var out = make([]string, 0, len(ts))
	for _, t := range ts {
		out = append(out, keys.FormatTypeName(t))
	}
	return list(out)
}

// list writes a vector of strings, and says so when it is empty.
func list(ss []string) string {
	if len(ss) == 0 {
		return "(none)"
	}
	return strings.Join(ss, ", ")
}
