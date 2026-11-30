// Command uireg is the registry of custom UI components: one binary
// that publishes a component once per version, binds a scope key to a
// version, and answers the page's resolve.
// docs/features/071-spike-uireg/prd.md is the argument and
// uireg/README.md is the page.
//
//	$ uireg serve
//	$ uireg serve --addr 127.0.0.1:8099 --root ./registry
//
// **Read prd section 13 before you run it.** The service has no auth,
// and a component runs with the page's full authority. `serve` refuses
// an address that is not loopback unless
// `--insecure-anyone-may-publish` is given.
//
//	$ uireg new ui_cust_comp.Geoloc
//	$ cd geoloc && task build
//	$ uireg publish --dir .
//	$ uireg resolve ui_cust_comp.Geoloc
//
// The ten subcommands of prd section 7 are `serve`, `new`, `pack`,
// `publish`, `bind`, `unbind`, `list`, `show`, `fetch` and `resolve`.
// Each one that speaks to a registry takes `--registry`, and reads
// `UIREG_URL` where the flag is absent; each takes `--ca`, a PEM file
// that trusts an HTTPS registry's self-signed pair, and reads `UIREG_CA`
// where the flag is absent. **Every one but `serve` takes
// `--json`**, which prints what it did and nothing else: the ADL JSON of
// a `Manifest`, a `Binding` or an `Answer`, so the programmatic reader
// scrapes nothing. `serve` has none: it does not end, and it has no one
// answer to print.
//
// **Every registry word crosses `/v1/` through package client.** No
// subcommand but `serve` reads a store root from disk, and no CLI
// package imports the disk store or the HTTP server;
// docs/features/011-cli/prd.md section 2 is the argument, and
// imports_test.go beside this file holds the rule.
//
//	$ uireg feedback render ./feedback.json
//
// `feedback` is the eleventh, from
// docs/features/004-feedback-recording/prd.md section 7.3. It reads a
// recording the page made and writes the report. It speaks to no
// registry and takes no `--json`: its answer is Markdown, and the
// recording itself is already the typed value.
package main

import (
	"fmt"
	"os"

	"github.com/jpillora/opts"

	"github.com/wxio/uireg/cmd/bindcmd"
	"github.com/wxio/uireg/cmd/feedbackcmd"
	"github.com/wxio/uireg/cmd/listcmd"
	"github.com/wxio/uireg/cmd/newcmd"
	"github.com/wxio/uireg/cmd/packcmd"
	"github.com/wxio/uireg/cmd/publishcmd"
	"github.com/wxio/uireg/cmd/servecmd"
)

// newBuilder is the whole CLI: a root with no flags of its own, and the
// ten subcommands of prd section 7.
//
// It is a function and not a package variable, because one builder holds
// one set of command structs and a second parse over it would read the
// first parse's values. main calls it once; a test calls it per
// invocation.
func newBuilder() opts.Opts {
	var builder = opts.New(&struct{}{}).
		Name("uireg").
		EmbedGlobalFlagSet().
		Complete()

	builder.AddCommand(opts.New(servecmd.NewServeCmd()).Name("serve").
		Summary("Serve one registry over a root directory: the index, the bindings, a resolve, a component's bytes, a publish and a bind, on --addr. There is no auth, so the address must be loopback unless --insecure-anyone-may-publish is given."))

	builder.AddCommand(opts.New(newcmd.NewNewCmd()).Name("new").
		Summary("Write a directory that builds, tests and publishes one custom UI component. The name is the component's, as ui_cust_comp.Geoloc; --dir defaults to its last part, lower-cased. Read the generated AGENTS.md before you edit package.json or vite.config.ts: two rules there answer failures that no build reports."))

	builder.AddCommand(opts.New(packcmd.NewPackCmd()).Name("pack").
		Summary("Build one package from a component's directory: uireg.json and dist/ in, a gzipped tar out, with manifest.json written from the bytes that go in it. It speaks to no registry; uireg publish does the same build and posts it."))

	builder.AddCommand(opts.New(publishcmd.NewPublishCmd()).Name("publish").
		Summary("Pack, post, and bind the bare key of every type the component renders, with the range ^<major>.0.0. So the first publish of a component is one command and the page sees it. --no-bind posts and binds nothing; --dry-run packs and posts nothing. A version is published once."))

	builder.AddCommand(opts.New(bindcmd.NewBindCmd()).Name("bind").
		Summary("Point one key at a component and a semver range: uireg bind flag:beta-map/ui_cust_comp.Geoloc ui_cust_comp.Geoloc@^2.0.0. The key is written in the four forms of prd section 4, or built from --flag, --role or --user with --type. A key has one binding, so a second bind replaces the first."))

	builder.AddCommand(opts.New(bindcmd.NewUnbindCmd()).Name("unbind").
		Summary("Remove the binding of one key, named as it is written or built from --flag, --role or --user with --type. A key that was never bound is not an error. The reader then falls to the next key of prd section 4, or to the page's generic form."))

	builder.AddCommand(opts.New(listcmd.NewListCmd()).Name("list").
		Summary("List every component the registry holds, and its versions. With --bindings, list the keys instead: each one, the component it points at, and the range."))

	builder.AddCommand(opts.New(listcmd.NewShowCmd()).Name("show").
		Summary("Print one version's manifest: the types it renders, the keys it answers to, its peers, and every member with its hash. The component is <name>[@<version>], and a version left out is the highest the registry holds."))

	builder.AddCommand(opts.New(listcmd.NewFetchCmd()).Name("fetch").
		Summary("Unpack one version into a directory: the manifest and every member, each checked against the hash the manifest names. --file unpacks a local package instead, through the same guards the registry reads an upload with."))

	builder.AddCommand(opts.New(listcmd.NewResolveCmd()).Name("resolve").
		Summary("Ask as the page asks, and print the key that matched. --user, --role and --flag name the reader, and the order of --role and --flag is the priority order the registry walks. No binding at all is a legal answer: the page then draws the type the generic way."))

	builder.AddCommand(newFeedbackCmd())

	return builder
}

// newFeedbackCmd is `uireg feedback`: the commands over a recording the
// page made. It runs nothing itself, so `uireg feedback` prints the
// help of its subcommands.
func newFeedbackCmd() opts.Opts {
	var cmd = opts.New(feedbackcmd.NewFeedbackCmd()).Name("feedback").
		Summary("Read a feedback recording the page made: the registry at both ends, every call, every stage of the loader, and the person's words. A recording is one feedback.json, saved by uireg serve --feedback-dir or downloaded by the page.")

	cmd.AddCommand(opts.New(feedbackcmd.NewRenderCmd()).Name("render").
		Summary("Render one recording as Markdown: report.md beside the file, or standard output with --out -. It is the renderer the save route calls, so a report made from a download and one the server wrote are the same bytes. A report that is there already is refused unless --force is given."))

	return cmd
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
