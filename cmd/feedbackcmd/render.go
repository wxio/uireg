// Package feedbackcmd is `uireg feedback`: the commands over a
// feedback recording that the registry does not have to be running
// for. docs/features/004-feedback-recording/prd.md section 7.3 is the
// design.
//
// `render` is the whole package today. It is the same function the
// save route calls, so a report made from a download and a report the
// server wrote are the same bytes.
package feedbackcmd

import (
	"fmt"
	"io"
	"os"
	"path/filepath"

	adlfb "github.com/wxio/uireg/registry/adl/feedback"
	"github.com/wxio/uireg/registry/feedback"
)

// ReportName is the file a render writes beside its input. The save
// route writes the same name into a report's directory, prd section
// 7.1.
const ReportName = "report.md"

// FeedbackCmd is `uireg feedback` itself. It holds the subcommands and
// runs nothing, so the refusal names what to write instead of the
// library's own words.
type FeedbackCmd struct{}

// NewFeedbackCmd is the parent of the subcommands.
func NewFeedbackCmd() *FeedbackCmd {
	return &FeedbackCmd{}
}

// Run refuses, and names the subcommand to write.
func (c *FeedbackCmd) Run() error {
	return fmt.Errorf("uireg feedback takes a subcommand; today it is render")
}

// RenderCmd is the flags of `uireg feedback render`.
type RenderCmd struct {
	File  string `opts:"mode=arg,name=file" help:"The recording to read: the feedback.json the page downloaded, or the one in a report's directory."`
	Out   string `opts:"short=o" help:"Where to write the report. It defaults to report.md beside the recording, and - writes to standard output."`
	Force bool   `opts:"short=f,name=force" help:"Write over a report that is there already. Without it a render writes nothing over a file, so a second render of an edited report refuses rather than loses it."`

	// Stdout is where the command prints. A test sets it; a run from the
	// command line leaves it nil, which is standard output. opts skips
	// it: it is not a flag.
	Stdout io.Writer `opts:"-"`
}

// NewRenderCmd carries the defaults. The output path is derived from
// the input, so it has none here.
func NewRenderCmd() *RenderCmd {
	return &RenderCmd{}
}

// Run renders one recording.
func (c *RenderCmd) Run() error {
	var out io.Writer = os.Stdout
	if c.Stdout != nil {
		out = c.Stdout
	}
	return c.run(out)
}

// run is Run with its output, so a test reads what a person sees.
//
// It decodes and it renders. Every rule about what a report says is in
// package feedback, prd section 7.3.
func (c *RenderCmd) run(out io.Writer) error {
	var (
		data []byte
		v    adlfb.Feedback
		f    *os.File
		path string
		err  error
	)
	if data, err = os.ReadFile(c.File); err != nil {
		return err
	}
	if v, err = feedback.Decode(data); err != nil {
		return fmt.Errorf("%s is not a feedback recording: %w", c.File, err)
	}
	if c.Out == "-" {
		return feedback.Report(out, v)
	}
	path = c.outPath()
	if f, err = c.create(path); err != nil {
		return err
	}
	defer f.Close()
	if err = feedback.Report(f, v); err != nil {
		return err
	}
	if err = f.Close(); err != nil {
		return err
	}
	fmt.Fprintf(out, "uireg feedback render wrote %s\n", filepath.ToSlash(path))
	return nil
}

// outPath is where the report goes: --out, or report.md beside the
// recording.
func (c *RenderCmd) outPath() string {
	if c.Out != "" {
		return c.Out
	}
	return filepath.Join(filepath.Dir(c.File), ReportName)
}

// create opens the report's file. Without --force the file is opened
// with O_EXCL, so a report a person has read and written notes on is
// never lost to a second render. The check and the open are one call,
// so two renders at one moment cannot both win.
func (c *RenderCmd) create(path string) (*os.File, error) {
	var (
		flags = os.O_WRONLY | os.O_CREATE | os.O_EXCL
		f     *os.File
		err   error
	)
	if c.Force {
		flags = os.O_WRONLY | os.O_CREATE | os.O_TRUNC
	}
	if f, err = os.OpenFile(path, flags, 0o644); err != nil {
		if os.IsExist(err) {
			return nil, fmt.Errorf(
				"%s is there already; --force writes over it",
				filepath.ToSlash(path),
			)
		}
		return nil, err
	}
	return f, nil
}
