// Package packcmd is `uireg pack`: the package of
// docs/features/071-spike-uireg prd section 3.1, from a component's
// directory. It reads `uireg.json` and `dist/`, hashes each member and
// writes `manifest.json` into the tarball.
//
// It speaks to no registry. `uireg publish` does the same build and
// posts it, so a pack is the step a person runs to see what a publish
// would send.
package packcmd

import (
	"fmt"
	"io"
	"os"
	"path/filepath"

	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/client"
	"github.com/wxio/uireg/registry/fetch"
	"github.com/wxio/uireg/registry/pack"
)

// PackCmd is the flags of `uireg pack`.
type PackCmd struct {
	Dir      string `opts:"short=d" help:"The component's directory: the one that holds uireg.json, dist/ and adl/. It defaults to the working directory."`
	Out      string `opts:"short=o" help:"Where to write the package. It defaults to <name>-<version>.tgz in the component's directory, which the scaffold's .gitignore holds."`
	Unpacked bool   `opts:"name=unpacked,short=-" help:"Write the members into --out as a directory, manifest.json included, instead of one tarball. It is the form a components directory holds, which uireg serve --components registers at start-up."`
	JSON     bool   `opts:"name=json" help:"Print the manifest as ADL JSON, and nothing else. The programmatic reader scrapes nothing."`

	// Stdout is where the command prints. A test sets it; a run from the
	// command line leaves it nil, which is standard output. opts skips
	// it: it is not a flag.
	Stdout io.Writer `opts:"-"`
}

// NewPackCmd carries the defaults.
func NewPackCmd() *PackCmd {
	return &PackCmd{
		Dir: ".",
	}
}

// Run builds the package and writes it.
func (c *PackCmd) Run() error {
	var out io.Writer = os.Stdout
	if c.Stdout != nil {
		out = c.Stdout
	}
	return c.run(out)
}

// run is Run with its output, so a test reads what a person sees.
func (c *PackCmd) run(out io.Writer) error {
	var (
		p    pack.Package
		data []byte
		path string
		err  error
	)
	if p, err = pack.Build(c.Dir); err != nil {
		return err
	}
	if path, err = c.outPath(p.Manifest); err != nil {
		return err
	}
	if c.Unpacked {
		return c.writeUnpacked(out, p, path)
	}
	if data, err = p.Tar(); err != nil {
		return err
	}
	if err = os.WriteFile(path, data, 0o644); err != nil {
		return err
	}
	if c.JSON {
		return client.PrintADL(out, &p.Manifest, uireg.Encode_Manifest)
	}
	fmt.Fprintf(out, "uireg pack wrote %s, %d bytes\n", filepath.ToSlash(path), len(data))
	for _, member := range p.Members() {
		fmt.Fprintf(out, "  %-20s %d bytes\n", member, len(p.Files[member]))
	}
	fmt.Fprintf(out, "\nnext:\n")
	fmt.Fprintf(out, "  uireg publish --dir %s\n", filepath.ToSlash(c.Dir))
	return nil
}

// writeUnpacked writes the members into a directory, prd section 20.1.
//
// It is [fetch.Write], the same function `uireg fetch` uses, so one
// place decides what a member path may be and the guard of prd section
// 13.7 is not written a second time. The directory is emptied first:
// a member that a new version dropped must not stay behind and be
// published again.
func (c *PackCmd) writeUnpacked(out io.Writer, p pack.Package, dir string) error {
	var (
		written []string
		err     error
	)
	if err = os.RemoveAll(dir); err != nil {
		return fmt.Errorf("emptying %s: %w", dir, err)
	}
	if written, err = fetch.Write(dir, p.Files); err != nil {
		return err
	}
	if c.JSON {
		return client.PrintADL(out, &p.Manifest, uireg.Encode_Manifest)
	}
	fmt.Fprintf(out, "uireg pack wrote %s, %d members\n", filepath.ToSlash(dir), len(written))
	for _, member := range written {
		fmt.Fprintf(out, "  %-24s %d bytes\n", member, len(p.Files[member]))
	}
	return nil
}

// outPath is where the package is written: --out, or the default name
// beside the component.
func (c *PackCmd) outPath(m uireg.Manifest) (string, error) {
	if c.Out != "" {
		return c.Out, nil
	}
	// --unpacked writes a directory, and the default name is a tarball's.
	// A caller that wants a directory knows where it goes, so this is a
	// refusal and not a second default.
	if c.Unpacked {
		return "", fmt.Errorf("--unpacked needs --out, the directory to write the members into")
	}
	return filepath.Join(c.Dir, pack.OutName(m)), nil
}
