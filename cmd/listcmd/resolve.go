package listcmd

import (
	"fmt"
	"io"
	"os"
	"strings"

	"github.com/adl-lang/adl-go/adl/sys/types"

	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/client"
	"github.com/wxio/uireg/registry/keys"
)

// ResolveCmd is the flags of `uireg resolve`: the page's own question,
// from a terminal.
//
// It sends the Ask of prd section 5.1 and prints the key that matched
// for each type, so it answers "why does this reader see that
// component". The class order is the registry's, prd section 4: the
// user, then each role, then each flag, then the bare key, and the first
// binding ends the walk.
//
// **The order of --role and --flag is the priority.** The page sends its
// roles and its flags as lists, and the first that has a binding wins,
// so this command takes each flag more than once and keeps the order it
// was given.
type ResolveCmd struct {
	Types    []string `opts:"mode=arg,name=type,min=1" help:"The ADL scoped names to resolve, as ui_cust_comp.Geoloc. One or more."`
	User     string   `opts:"name=user" help:"The reader's id, as the page sends it. It is the most specific class of prd section 4."`
	Role     []string `opts:"name=role" help:"A role the reader holds. Give it once per role; the order is the priority order, and the first role with a binding wins."`
	Flag     []string `opts:"name=flag" help:"A feature flag that is on for the reader. Give it once per flag; the order is the priority order."`
	Registry string   `opts:"short=r,env=UIREG_URL" help:"The registry's URL. It defaults to UIREG_URL, then to http://127.0.0.1:8099."`
	CA       string   `opts:"name=ca,env=UIREG_CA" help:"A PEM file of certificates to trust, as the tls/cert.pem a registry generates under its root. It defaults to UIREG_CA. An HTTPS registry with a self-signed pair refuses the call without it."`
	JSON     bool     `opts:"name=json" help:"Print the Answer as ADL JSON, and nothing else. It is the same bytes POST /v1/resolve gives the page."`

	// Stdout is where the command prints. A test sets it; a run from the
	// command line leaves it nil, which is standard output. opts skips
	// it: it is not a flag.
	Stdout io.Writer `opts:"-"`
}

// NewResolveCmd carries the defaults.
func NewResolveCmd() *ResolveCmd {
	return &ResolveCmd{}
}

// Run asks the registry and prints what matched.
func (c *ResolveCmd) Run() error {
	var out io.Writer = os.Stdout
	if c.Stdout != nil {
		out = c.Stdout
	}
	return c.run(out)
}

// run is Run with its output, so a test reads what a person sees.
func (c *ResolveCmd) run(out io.Writer) error {
	var (
		cl   *client.Client
		want = make([]uireg.TypeName, 0, len(c.Types))
		user = types.Make_Maybe_nothing[string]()
		hits = map[string]uireg.Hit{}
		ans  uireg.Answer
		t    uireg.TypeName
		err  error
	)
	if cl, err = client.New(c.Registry, c.CA); err != nil {
		return err
	}
	for _, text := range c.Types {
		if t, err = keys.ParseTypeName(text); err != nil {
			return err
		}
		want = append(want, t)
	}
	if c.User != "" {
		user = types.Make_Maybe_just(c.User)
	}
	if ans, err = cl.Resolve(uireg.MakeAll_Ask(
		want,
		user,
		c.Role,
		c.Flag,
	)); err != nil {
		return err
	}
	if c.JSON {
		return client.PrintADL(out, &ans, uireg.Encode_Answer)
	}
	for _, hit := range ans.Hits {
		hits[keys.FormatTypeName(hit.TypeName)] = hit
	}
	// Every type asked for, in the order it was asked, so a miss is as
	// visible as a hit. A type with no binding is a legal answer: the
	// page then draws it the generic way, prd section 4.
	for _, t = range want {
		var (
			text = keys.FormatTypeName(t)
			hit  uireg.Hit
			ok   bool
		)
		if hit, ok = hits[text]; !ok {
			fmt.Fprintf(out, "%-36s no binding; the page draws it the generic way\n", text)
			continue
		}
		fmt.Fprintf(out, "%-36s %s@%s\n  matched %s\n  %s%s/%s/%s\n",
			text,
			hit.Component,
			hit.Version,
			hit.Key,
			ans.Base,
			hit.Component,
			hit.Version,
			hit.Manifest.JsModule.Path,
		)
	}
	if len(ans.Hits) == 0 && len(want) > 0 {
		fmt.Fprintf(out, "\nasked %s as %s\n", cl.URL(), c.who())
	}
	return nil
}

// who writes the reader the ask names, for the line a miss prints. A
// reader with no user, no role and no flag is "everyone", which is the
// bare key's class.
func (c *ResolveCmd) who() string {
	var parts = []string{}
	if c.User != "" {
		parts = append(parts, "user:"+c.User)
	}
	for _, r := range c.Role {
		parts = append(parts, "role:"+r)
	}
	for _, f := range c.Flag {
		parts = append(parts, "flag:"+f)
	}
	if len(parts) == 0 {
		return "everyone"
	}
	return strings.Join(parts, ", ")
}
