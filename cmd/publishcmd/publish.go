// Package publishcmd is `uireg publish`: pack, post, and bind the bare
// key for every type the component renders.
// docs/features/071-spike-uireg prd section 9 is the whole of it.
//
// **The first publish of a component is one command, and the page sees
// it.** The bind is what makes that true: a published version with no
// binding reaches nobody, so publish writes the bare key of prd section
// 4 for each `renders` entry, with the range `^<major>.0.0`. So a new
// `1.1.0` reaches every reader at the next resolve, and a new `2.0.0`
// reaches nobody until a key is bound to it.
//
// `--no-bind` is for the publisher who binds by hand, and `--dry-run`
// packs and prints and posts nothing.
package publishcmd

import (
	"encoding/json"
	"fmt"
	"io"
	"os"
	"strings"

	"github.com/adl-lang/adl-go/adl/gojson"

	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/client"
	"github.com/wxio/uireg/registry/keys"
	"github.com/wxio/uireg/registry/pack"
	"github.com/wxio/uireg/registry"
)

// PublishCmd is the flags of `uireg publish`.
type PublishCmd struct {
	Dir      string `opts:"short=d" help:"The component's directory: the one that holds uireg.json, dist/ and adl/. It defaults to the working directory."`
	Registry string `opts:"short=r,env=UIREG_URL" help:"The registry's URL. It defaults to UIREG_URL, then to http://127.0.0.1:8099."`
	CA       string `opts:"name=ca,env=UIREG_CA" help:"A PEM file of certificates to trust, as the tls/cert.pem a registry generates under its root. It defaults to UIREG_CA. An HTTPS registry with a self-signed pair refuses the call without it."`
	NoBind   bool   `opts:"name=no-bind" help:"Post the package and write no binding. A published version with no binding reaches nobody, so the key is bound by hand afterwards with uireg bind."`
	DryRun   bool   `opts:"name=dry-run" help:"Pack, print what would be posted and bound, and speak to no registry."`
	JSON     bool   `opts:"name=json" help:"Print the manifest and the bindings as ADL JSON, and nothing else."`

	// Stdout is where the command prints. A test sets it; a run from the
	// command line leaves it nil, which is standard output. opts skips
	// it: it is not a flag.
	Stdout io.Writer `opts:"-"`
}

// NewPublishCmd carries the defaults.
func NewPublishCmd() *PublishCmd {
	return &PublishCmd{
		Dir: ".",
	}
}

// Run packs the directory, posts it, and binds the bare keys.
func (c *PublishCmd) Run() error {
	var out io.Writer = os.Stdout
	if c.Stdout != nil {
		out = c.Stdout
	}
	return c.run(out)
}

// run is Run with its output, so a test reads what a person sees.
func (c *PublishCmd) run(out io.Writer) error {
	var (
		p   pack.Package
		cl  *client.Client
		m   uireg.Manifest
		bs  []uireg.Binding
		tgz []byte
		err error
	)
	if cl, err = client.New(c.Registry, c.CA); err != nil {
		return err
	}
	if p, err = pack.Build(c.Dir); err != nil {
		return err
	}
	if bs, err = bindings(p.Manifest); err != nil {
		return err
	}
	if c.NoBind {
		bs = []uireg.Binding{}
	}
	if c.DryRun {
		return c.report(out, cl, p.Manifest, bs, true)
	}
	if tgz, err = p.Tar(); err != nil {
		return err
	}
	if m, err = cl.Publish(tgz); err != nil {
		return err
	}
	for _, b := range bs {
		if err = cl.Bind(b); err != nil {
			return err
		}
	}
	return c.report(out, cl, m, bs, false)
}

// report prints what the publish did, or what a dry run would do.
func (c *PublishCmd) report(
	out io.Writer,
	cl *client.Client,
	m uireg.Manifest,
	bs []uireg.Binding,
	dry bool,
) error {
	var verb = "published"
	if dry {
		verb = "would publish"
	}
	if c.JSON {
		return printJSON(out, m, bs)
	}
	fmt.Fprintf(out, "uireg %s %s %s to %s\n", verb, m.Name, m.Version, cl.URL())
	for _, ref := range members(m) {
		fmt.Fprintf(out, "  %-20s %s %d bytes\n", ref.Path, ref.Sha256[:12], ref.Size)
	}
	if len(bs) == 0 {
		fmt.Fprintf(out, "\nno binding written; the version reaches nobody until a key is bound\n")
		fmt.Fprintf(out, "  uireg bind %s %s@^%s\n",
			keys.FormatTypeName(m.Renders[0]), m.Name, major(m.Version)+".0.0")
		return nil
	}
	if dry {
		fmt.Fprintf(out, "\nwould bind:\n")
	} else {
		fmt.Fprintf(out, "\nbound:\n")
	}
	for _, b := range bs {
		fmt.Fprintf(out, "  %-40s -> %s@%s\n",
			keys.Bare(b.TypeName).String(), b.Component, b.VersionRange)
	}
	return nil
}

// bindings is the bare binding of each type the manifest renders, with
// the range `^<major>.0.0`, prd section 9.
func bindings(m uireg.Manifest) ([]uireg.Binding, error) {
	var out = make([]uireg.Binding, 0, len(m.Renders))
	if len(m.Renders) == 0 {
		return nil, fmt.Errorf("the manifest names no renders; there is no key to bind")
	}
	for _, t := range m.Renders {
		out = append(out, registry.BindingOf(
			keys.Bare(t),
			m.Name,
			"^"+major(m.Version)+".0.0",
		))
	}
	return out, nil
}

// major is a version's first part. The version went through
// registry.CheckVersion in the pack, so it has three parts here.
func major(version string) string {
	var parts = strings.SplitN(version, ".", 2)
	return parts[0]
}

// members is every file the manifest names, in the order the package
// holds them.
func members(m uireg.Manifest) []uireg.FileRef {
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

// printJSON writes the manifest and the bindings as one document. A
// publish does two things, so its `--json` names both; each member is
// the ADL JSON of its own type, through the generated codec, so the
// output holds no second encoding of either.
func printJSON(out io.Writer, m uireg.Manifest, bs []uireg.Binding) error {
	var (
		body = map[string]json.RawMessage{}
		data []byte
		err  error
	)
	if data, err = gojson.Marshal(&m, uireg.Encode_Manifest); err != nil {
		return err
	}
	body["manifest"] = data
	if data, err = gojson.Marshal(&bs, encodeBindings); err != nil {
		return err
	}
	body["bindings"] = data
	if data, err = json.Marshal(body); err != nil {
		return err
	}
	return client.WriteJSON(out, data)
}

// encodeBindings is the codec of the binding list, as bindings.json and
// GET /v1/bindings.json hold it.
func encodeBindings(w *gojson.Writer, v *[]uireg.Binding) error {
	return gojson.EncodeVector(w, v, uireg.Encode_Binding)
}
