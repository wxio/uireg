// Package bindcmd is `uireg bind` and `uireg unbind`: the key that
// points at a component, and its removal.
// docs/features/071-spike-uireg prd section 4 is the key, and its
// section 7 the two commands.
//
// # A key is written one way, and read by one parser
//
//	uireg bind ui_cust_comp.Geoloc ui_cust_comp.Geoloc@^1.0.0
//	uireg bind flag:beta-map/ui_cust_comp.Geoloc ui_cust_comp.Geoloc@^2.0.0
//	uireg bind ui_cust_comp.Geoloc@^2.0.0 --flag beta-map
//
// The first form writes the key out, in the four forms of prd section 4,
// and `keys.Parse` reads it. The last form builds the same key from
// `--flag`, `--role` or `--user`, for the person who would rather not
// write a selector; `--type` names the ADL type the key is for, and
// defaults to the component's own name, which is the ordinary case.
//
// Both forms end as one [keys.Key], so there is one parser of a key in
// the CLI, in the registry and on the wire.
package bindcmd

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

// Selector is the three flags that name a key's selector, and the type
// they are for. A command embeds it, so `bind` and `unbind` read a key
// the same way.
//
// The three are exclusive: a key holds one selector, prd section 4. Give
// none of them and the key is the bare one, the fallback for every
// reader.
type Selector struct {
	Flag string `opts:"name=flag" help:"Build the key for everyone with this feature flag on, as --flag beta-map. It is the third class of prd section 4."`
	Role string `opts:"name=role" help:"Build the key for everyone with this role, as --role analyst. It is the second class of prd section 4."`
	User string `opts:"name=user" help:"Build the key for one person, by the id the page sends, as --user dj@wx.io. It is the first class of prd section 4, and the most specific."`
	Type string `opts:"name=type" help:"The ADL scoped name the key is for, as ui_cust_comp.Geoloc. It defaults to the component's own name, which a component named after the type it draws makes right."`
}

// key builds the key the flags name, for the type given. A component's
// name is the default type, so the ordinary bind needs no --type.
func (s Selector) key(defaultType string) (keys.Key, error) {
	var (
		out   keys.Key
		class = []struct {
			c keys.Class
			v string
		}{
			{
				c: keys.ClassUser,
				v: s.User,
			},
			{
				c: keys.ClassRole,
				v: s.Role,
			},
			{
				c: keys.ClassFlag,
				v: s.Flag,
			},
		}
		text = s.Type
		err  error
	)
	if text == "" {
		text = defaultType
	}
	if text == "" {
		return out, fmt.Errorf(
			"the key names no type; write --type <module>.<decl>, or give the key in full",
		)
	}
	out.Class = keys.ClassEveryone
	for _, c := range class {
		if c.v == "" {
			continue
		}
		if out.Class != keys.ClassEveryone {
			return out, fmt.Errorf(
				"--%s and --%s are both given, and a key holds one selector",
				out.Class, c.c,
			)
		}
		out.Class, out.Value = c.c, c.v
	}
	if out.Type, err = keys.ParseTypeName(text); err != nil {
		return out, err
	}
	return out, nil
}

// given answers whether any of the three selector flags is set.
func (s Selector) given() bool {
	return s.Flag != "" || s.Role != "" || s.User != ""
}

// BindCmd is the flags of `uireg bind`.
//
// Args is a slice, so the key may be left out and built from the
// selector flags instead: one argument is the component, and two are the
// key and the component. opts takes a non-slice argument as required,
// and this command has one required argument and one optional.
type BindCmd struct {
	Selector `opts:"mode=embedded"`
	Args     []string `opts:"mode=arg,name=key-then-component,min=1,max=2" help:"The key, in the written form of prd section 4, then the component as <name>[@<range>]. With --flag, --role, --user or --type, the key is left out and the component is the one argument. A range that is left out is *, every version; uireg publish writes ^<major>.0.0."`
	Registry string   `opts:"short=r,env=UIREG_URL" help:"The registry's URL. It defaults to UIREG_URL, then to http://127.0.0.1:8099."`
	CA       string   `opts:"name=ca,env=UIREG_CA" help:"A PEM file of certificates to trust, as the tls/cert.pem a registry generates under its root. It defaults to UIREG_CA. An HTTPS registry with a self-signed pair refuses the call without it."`
	JSON     bool     `opts:"name=json" help:"Print the binding as ADL JSON, and nothing else."`

	// Stdout is where the command prints. A test sets it; a run from the
	// command line leaves it nil, which is standard output. opts skips
	// it: it is not a flag.
	Stdout io.Writer `opts:"-"`
}

// NewBindCmd carries the defaults. Every field is derived from the
// arguments, so there are none.
func NewBindCmd() *BindCmd {
	return &BindCmd{}
}

// Run writes one binding.
func (c *BindCmd) Run() error {
	var out io.Writer = os.Stdout
	if c.Stdout != nil {
		out = c.Stdout
	}
	return c.run(out)
}

// run is Run with its output, so a test reads what a person sees.
func (c *BindCmd) run(out io.Writer) error {
	var (
		cl     *client.Client
		k      keys.Key
		b      uireg.Binding
		name   string
		rng    string
		target string
		err    error
	)
	if cl, err = client.New(c.Registry, c.CA); err != nil {
		return err
	}
	switch len(c.Args) {
	case 1:
		target = c.Args[0]
	case 2:
		target = c.Args[1]
	default:
		return fmt.Errorf("uireg bind takes a key and a component, or a component alone")
	}
	if name, rng, err = parseTarget(target); err != nil {
		return err
	}
	if len(c.Args) == 2 {
		if c.Selector.given() {
			return fmt.Errorf(
				"the key %q is given in full, and --flag, --role or --user names a second one",
				c.Args[0],
			)
		}
		if k, err = keys.Parse(c.Args[0]); err != nil {
			return err
		}
	} else if k, err = c.Selector.key(name); err != nil {
		return err
	}
	b = registry.BindingOf(k, name, rng)
	if err = cl.Bind(b); err != nil {
		return err
	}
	if c.JSON {
		return client.PrintADL(out, &b, uireg.Encode_Binding)
	}
	fmt.Fprintf(out, "bound %s -> %s@%s on %s\n", k.String(), name, rng, cl.URL())
	return nil
}

// UnbindCmd is the flags of `uireg unbind`.
//
// The key may be written in full, as the one argument, or built from the
// selector flags with --type. A removal is idempotent: a key that was
// never bound is not an error.
type UnbindCmd struct {
	Selector `opts:"mode=embedded"`
	Args     []string `opts:"mode=arg,name=key,min=0,max=1" help:"The key, in the written form of prd section 4. With --flag, --role, --user and --type, there is no argument and the flags build the key."`
	Registry string   `opts:"short=r,env=UIREG_URL" help:"The registry's URL. It defaults to UIREG_URL, then to http://127.0.0.1:8099."`
	CA       string   `opts:"name=ca,env=UIREG_CA" help:"A PEM file of certificates to trust, as the tls/cert.pem a registry generates under its root. It defaults to UIREG_CA. An HTTPS registry with a self-signed pair refuses the call without it."`
	JSON     bool     `opts:"name=json" help:"Print the binding that was removed as ADL JSON, or null where the key was not bound."`

	// Stdout is where the command prints. A test sets it; a run from the
	// command line leaves it nil, which is standard output. opts skips
	// it: it is not a flag.
	Stdout io.Writer `opts:"-"`
}

// NewUnbindCmd carries the defaults.
func NewUnbindCmd() *UnbindCmd {
	return &UnbindCmd{}
}

// Run removes one binding.
func (c *UnbindCmd) Run() error {
	var out io.Writer = os.Stdout
	if c.Stdout != nil {
		out = c.Stdout
	}
	return c.run(out)
}

// run is Run with its output, so a test reads what a person sees.
//
// It reads the binding table first, so it can say what it removed: the
// registry answers 204 whether or not the key was bound, prd section
// 5.2, so the DELETE itself says nothing.
func (c *UnbindCmd) run(out io.Writer) error {
	var (
		cl   *client.Client
		k    keys.Key
		bs   []uireg.Binding
		held *uireg.Binding
		err  error
	)
	if cl, err = client.New(c.Registry, c.CA); err != nil {
		return err
	}
	if len(c.Args) == 1 {
		if c.Selector.given() {
			return fmt.Errorf(
				"the key %q is given in full, and --flag, --role or --user names a second one",
				c.Args[0],
			)
		}
		if k, err = keys.Parse(c.Args[0]); err != nil {
			return err
		}
	} else if k, err = c.Selector.key(""); err != nil {
		return err
	}
	if bs, err = cl.Bindings(); err != nil {
		return err
	}
	for i := range bs {
		if registry.KeyOf(bs[i]) == k {
			held = &bs[i]
			break
		}
	}
	if err = cl.Unbind(k); err != nil {
		return err
	}
	if c.JSON {
		if held == nil {
			return client.WriteJSON(out, []byte("null"))
		}
		return client.PrintADL(out, held, uireg.Encode_Binding)
	}
	if held == nil {
		fmt.Fprintf(out, "%s was not bound on %s\n", k.String(), cl.URL())
		return nil
	}
	fmt.Fprintf(out, "unbound %s, which was %s@%s, on %s\n",
		k.String(), held.Component, held.VersionRange, cl.URL())
	return nil
}

// parseTarget reads a bind's component, as `<name>[@<range>]`. A range
// that is left out is `*`, every version, which is the ADL default of
// Binding.versionRange.
func parseTarget(s string) (string, string, error) {
	var (
		name  string
		rng   string
		found bool
		err   error
	)
	if s == "" {
		return "", "", fmt.Errorf("uireg bind names no component")
	}
	if name, rng, found = strings.Cut(s, "@"); !found {
		rng = "*"
	}
	if rng == "" {
		return "", "", fmt.Errorf("the component %q ends in @ and names no range", s)
	}
	if err = registry.CheckName(name); err != nil {
		return "", "", err
	}
	return name, rng, nil
}
