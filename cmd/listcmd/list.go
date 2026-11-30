// Package listcmd is the four commands that read a registry: `list`,
// `show`, `fetch` and `resolve`, of docs/features/071-spike-uireg prd
// section 7. One package, because the four read the same three routes
// and print the same three things: a component, a version and a key.
//
//	uireg list                       every component, and its versions
//	uireg list --bindings            every key, and what it points at
//	uireg show ui_cust_comp.Geoloc   one version's manifest
//	uireg fetch ui_cust_comp.Geoloc@1.0.0 --dir ./geoloc-1.0.0
//	uireg resolve ui_cust_comp.Geoloc --flag beta-map
//
// None of them changes anything. `resolve` asks exactly as the page
// asks, so it is the command that answers "why does this reader see that
// component".
package listcmd

import (
	"encoding/json"
	"fmt"
	"io"
	"os"
	"strings"

	"github.com/adl-lang/adl-go/adl/gojson"

	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/client"
	"github.com/wxio/uireg/registry"
)

// ListCmd is the flags of `uireg list`.
type ListCmd struct {
	Bindings bool   `opts:"short=b,name=bindings" help:"List the keys instead of the components: every binding, the component it points at, and the semver range. prd section 7."`
	Registry string `opts:"short=r,env=UIREG_URL" help:"The registry's URL. It defaults to UIREG_URL, then to http://127.0.0.1:8099."`
	CA       string `opts:"name=ca,env=UIREG_CA" help:"A PEM file of certificates to trust, as the tls/cert.pem a registry generates under its root. It defaults to UIREG_CA. An HTTPS registry with a self-signed pair refuses the call without it."`
	JSON     bool   `opts:"name=json" help:"Print the index, or the binding table, as JSON and nothing else. With --bindings the output is the ADL JSON of Vector<Binding>, the bytes bindings.json holds."`

	// Stdout is where the command prints. A test sets it; a run from the
	// command line leaves it nil, which is standard output. opts skips
	// it: it is not a flag.
	Stdout io.Writer `opts:"-"`
}

// NewListCmd carries the defaults.
func NewListCmd() *ListCmd {
	return &ListCmd{}
}

// Run prints the components, or the bindings.
func (c *ListCmd) Run() error {
	var out io.Writer = os.Stdout
	if c.Stdout != nil {
		out = c.Stdout
	}
	return c.run(out)
}

// run is Run with its output, so a test reads what a person sees.
func (c *ListCmd) run(out io.Writer) error {
	var (
		cl    *client.Client
		comps []registry.Component
		bs    []uireg.Binding
		err   error
	)
	if cl, err = client.New(c.Registry, c.CA); err != nil {
		return err
	}
	if c.Bindings {
		if bs, err = cl.Bindings(); err != nil {
			return err
		}
		if c.JSON {
			return client.PrintADL(out, &bs, encodeBindings)
		}
		if len(bs) == 0 {
			fmt.Fprintf(out, "%s holds no binding\n", cl.URL())
			return nil
		}
		for _, b := range bs {
			fmt.Fprintf(out, "%-44s %s@%s\n",
				registry.KeyOf(b).String(), b.Component, b.VersionRange)
		}
		return nil
	}
	if comps, err = cl.Index(); err != nil {
		return err
	}
	if c.JSON {
		return printIndex(out, comps)
	}
	if len(comps) == 0 {
		fmt.Fprintf(out, "%s holds no component\n", cl.URL())
		return nil
	}
	for _, comp := range comps {
		fmt.Fprintf(out, "%-36s %s\n", comp.Name, strings.Join(comp.Versions, " "))
	}
	return nil
}

// printIndex writes the index as GET /v1/index.json answers it. The
// index is the store's own shape and not a type of the protocol, prd
// section 5.1, so it goes through encoding/json and not an ADL codec.
func printIndex(out io.Writer, comps []registry.Component) error {
	var (
		body = struct {
			Components []registry.Component `json:"components"`
		}{
			Components: comps,
		}
		data []byte
		err  error
	)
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
