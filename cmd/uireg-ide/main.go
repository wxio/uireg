// Command uireg-ide is the IDE as its own service, 010 prd section 1:
// the page shell embedded in the binary, the registry client behind
// it, and — in later phases — the build route, the drafts and the MCP
// endpoint.
//
//	$ uireg-ide
//	$ uireg-ide --addr 127.0.0.1:8101 --registry http://127.0.0.1:8099
//
// The page learns its registry from GET /config.json, which carries
// `--registry`. The page does not ask the registry itself: the service
// holds the one registry client, and GET /v1/bindings.json here
// answers the registry's binding table through it.
//
// **The loopback refusal applies.** The service will build and run
// what a caller sends, and it holds a client that can publish, so a
// non-loopback listen needs `--insecure-anyone-may-publish` — same
// name, same warning as `uireg serve`.
//
// **Read README.md, "This is not a sandbox", before you run it.**
package main

import (
	"fmt"
	"os"

	"github.com/jpillora/opts"

	"github.com/wxio/uireg/cmd/idecmd"
)

// newBuilder is the whole command: one root, with the flags of
// [idecmd.Cmd] and no subcommand.
//
// It is a function and not a package variable, because one builder
// holds one command struct and a second parse over it would read the
// first parse's values. main calls it once; a test calls it per
// invocation.
func newBuilder() opts.Opts {
	return opts.New(idecmd.New()).
		Name("uireg-ide").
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
