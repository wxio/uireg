// Command uireg-registry is the registry as its own service: one
// assembly of the library — the database store, the HTTP adapter, a
// listener — and nothing else on board.
// docs/features/007-registry-service/prd.md section 1 is the argument.
//
//	$ uireg-registry
//	$ uireg-registry --addr 127.0.0.1:8099 --root ./registry
//
// The flags are `uireg serve`'s, minus `--host-package`, plus `--cert`,
// `--key` and `--http`: a deployed registry scaffolds nothing, and it
// crosses machines, so it serves HTTPS by default — at first start it
// writes a self-signed pair under the root, `tls/cert.pem` and
// `tls/key.pem`, and reuses it after that. The CLI trusts the pair with
// `--ca`, or `UIREG_CA`. The tutorial is not served either; the landing
// page and the admin page ride. Everything else answers as `serve`
// does, so the CLI and the page speak to either one the same way.
//
// **Read README.md, "This is not a sandbox", before you run it.** The
// service has no auth, and a component runs with the page's full
// authority. It refuses an address that is not loopback unless
// `--insecure-anyone-may-publish` is given.
package main

import (
	"fmt"
	"os"

	"github.com/jpillora/opts"

	"github.com/wxio/uireg/cmd/servecmd"
)

// newBuilder is the whole command: one root, with the shared flags of
// [servecmd.Flags] and no subcommand.
//
// It is a function and not a package variable, because one builder
// holds one command struct and a second parse over it would read the
// first parse's values. main calls it once; a test calls it per
// invocation.
func newBuilder() opts.Opts {
	return opts.New(servecmd.NewRegistryCmd()).
		Name("uireg-registry").
		EmbedGlobalFlagSet().
		Complete()
}

func main() {
	var (
		builder = newBuilder()
		cli     opts.ParsedOpts
		err     error
	)
	if cli, err = builder.ParseArgsError(os.Args); err != nil {
		fmt.Fprintf(os.Stderr, "%v", err)
		os.Exit(1)
	}
	if err = cli.Run(); err != nil {
		fmt.Fprintf(os.Stderr, "%s\nError: %v\n\n", cli.Selected().Help(), err)
		os.Exit(2)
	}
}
