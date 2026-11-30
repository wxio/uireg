// Command uireg-playground is the playground as its own service: one
// page — the ADL source, the form, the value — embedded in the binary,
// and nothing else: no /v1/, no store, no write route.
// docs/features/008-playground/prd.md section 3 is the argument.
//
//	$ uireg-playground
//	$ uireg-playground --addr 127.0.0.1:8100 --registry http://127.0.0.1:8099
//
// The page learns its registry from GET /config.json, which carries
// `--registry`; the page may point elsewhere with `?registry=<url>` in
// its own URL. There is no loopback refusal: the service mutates
// nothing, so there is no route to protect.
//
// **Read README.md, "This is not a sandbox", before you run it.** A
// component the registry binds runs on this origin with the page's
// full authority, and the page says so on its face.
package main

import (
	"fmt"
	"os"

	"github.com/jpillora/opts"

	"github.com/wxio/uireg/cmd/playgroundcmd"
)

// newBuilder is the whole command: one root, with the two flags of
// [playgroundcmd.Cmd] and no subcommand.
//
// It is a function and not a package variable, because one builder
// holds one command struct and a second parse over it would read the
// first parse's values. main calls it once; a test calls it per
// invocation.
func newBuilder() opts.Opts {
	return opts.New(playgroundcmd.New()).
		Name("uireg-playground").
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
