// Package newcmd is `uireg new`: one directory that builds, tests and
// publishes a custom UI component with no further setup.
// docs/features/071-spike-uireg prd section 8 lists every file it
// writes, and package scaffold holds them.
//
// Three of the files carry a rule that is easy to undo and whose
// failure is silent: package.json keeps solid-js out of
// `dependencies`, vite.config.ts builds one file with the shared names
// external, and AGENTS.md says both in words. The generator writes
// them so that a person does not have to know them first.
package newcmd

import (
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"

	"github.com/wxio/uireg/registry/scaffold"
)

// NewCmd is the flags of `uireg new`.
//
// The name is a positional argument, because a component with no name
// is nothing: `uireg new ui_cust_comp.Geoloc`.
type NewCmd struct {
	Name    string `opts:"mode=arg" help:"The component's name, as ui_cust_comp.Geoloc. It is the directory under c/ in the registry, so it matches ^[a-z_][a-z0-9_]*(\\.[A-Za-z0-9_]+)*$ and holds no path separator. A second implementation of one type takes another name, as ui_cust_comp.Geoloc.leaflet."`
	Dir     string `opts:"short=d" help:"Where to write the directory. It defaults to the last part of the name, lower-cased, in the working directory. A directory that exists and is not empty is refused."`
	Renders string `opts:"short=r" help:"The ADL types the component draws, as a comma-separated list of scoped names. It defaults to the component's own name. A name is split at its last dot, so a component named <module>.<Type>.<variant> gives this flag the type it really draws."`
	API     string `opts:"name=api" help:"The host contract's major the component is written against. The page refuses a component whose api it does not implement, and names the one it wanted."`
	JSON    bool   `opts:"name=json" help:"Print the directory and the files it wrote as JSON, and nothing else."`

	HostPackage string `opts:"name=host-package,short=-,env=UIREG_HOST_PACKAGE" help:"The host page's import map key the component imports its types from, as @acme/adl-ui. The component never installs it: the page answers the specifier at run time, and the build marks it external. The default is the placeholder @host/adl-ui, because the name belongs to the host page and not to this repository. uireg serve takes the same flag and reads the same variable, so a shell that serves a registry scaffolds against the same page."`

	// Stdout is where the command prints. A test sets it; a run from the
	// command line leaves it nil, which is standard output. opts skips
	// it: it is not a flag.
	Stdout io.Writer `opts:"-"`
}

// NewNewCmd carries the defaults. The directory and the types are
// derived from the name, so neither has a default here.
//
// **The host package arrives from the environment, not from a call.**
// `uireg new` speaks to no registry: it writes files and makes no
// request, so it works with no registry running and with no network.
// `UIREG_HOST_PACKAGE` is therefore how the server it is told about
// reaches it, as `UIREG_URL` is how the registry's URL reaches every
// other subcommand. A shell that runs `uireg serve --host-package X`
// sets the same variable, and the two agree.
func NewNewCmd() *NewCmd {
	return &NewCmd{
		API:         scaffold.DefaultAPI,
		HostPackage: scaffold.DefaultHostPackage,
	}
}

// Run writes the directory and prints the paths and the next commands.
func (c *NewCmd) Run() error {
	var out io.Writer = os.Stdout
	if c.Stdout != nil {
		out = c.Stdout
	}
	return c.run(out)
}

// run is Run with its output, so a test reads what a person sees.
func (c *NewCmd) run(out io.Writer) error {
	var (
		dir     string
		params  scaffold.Params
		written []string
		err     error
	)
	if params, err = scaffold.NewParams(c.Name, c.Renders, c.API, c.HostPackage); err != nil {
		return err
	}
	if dir = c.Dir; dir == "" {
		dir = params.Dir
	}
	// The directory the person named, not the default, is the one the
	// generated files talk about.
	params.Dir = filepath.Base(dir)
	if written, err = scaffold.Write(dir, params); err != nil {
		return err
	}
	if c.JSON {
		return writeJSON(out, dir, params, written)
	}
	fmt.Fprintf(out, "uireg new wrote %d files into %s\n", len(written), dir)
	for _, path := range written {
		fmt.Fprintf(out, "  %s\n", filepath.ToSlash(path))
	}
	fmt.Fprintf(out, "\nnext:\n")
	fmt.Fprintf(out, "  cd %s && task build && task test\n", dir)
	fmt.Fprintf(out, "  read AGENTS.md before you edit package.json or vite.config.ts\n")
	return nil
}

// writeJSON prints what `uireg new` did: the directory, and the files it
// wrote.
//
// This is the one `--json` of the CLI that is not a type of the
// protocol, prd section 5.1. A scaffold writes files; no ADL type
// describes a directory, and a `Manifest` of it would be a second
// encoding of `uireg.json`, which is in the list.
func writeJSON(out io.Writer, dir string, p scaffold.Params, written []string) error {
	var (
		paths = make([]string, 0, len(written))
		data  []byte
		err   error
	)
	for _, path := range written {
		paths = append(paths, filepath.ToSlash(path))
	}
	if data, err = json.MarshalIndent(struct {
		Dir         string   `json:"dir"`
		Name        string   `json:"name"`
		Version     string   `json:"version"`
		API         string   `json:"api"`
		HostPackage string   `json:"hostPackage"`
		Files       []string `json:"files"`
	}{
		Dir:         filepath.ToSlash(dir),
		Name:        p.Name,
		Version:     p.Version,
		API:         p.API,
		HostPackage: p.HostPackage,
		Files:       paths,
	}, "", "  "); err != nil {
		return err
	}
	fmt.Fprintf(out, "%s\n", data)
	return nil
}
