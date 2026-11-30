package feedbackcmd

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/adl-lang/adl-go/adl/sys/types"

	adlfb "github.com/wxio/uireg/registry/adl/feedback"
	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/feedback"
)

// TestRenderWritesBesideTheFile is prd section 7.3: the report goes
// beside the recording, under one name.
func TestRenderWritesBesideTheFile(t *testing.T) {
	var (
		dir  = t.TempDir()
		file = write(t, dir, aRecording())
		out  bytes.Buffer
		data []byte
		err  error
	)
	var cmd = &RenderCmd{
		File:   file,
		Stdout: &out,
	}
	if err = cmd.Run(); err != nil {
		t.Fatalf("Run: %v", err)
	}
	if data, err = os.ReadFile(filepath.Join(dir, ReportName)); err != nil {
		t.Fatalf("reading the report: %v", err)
	}
	if !strings.HasPrefix(string(data), "# The map will not draw\n") {
		t.Errorf("the report does not start with the title:\n%s", data)
	}
	if !strings.Contains(out.String(), ReportName) {
		t.Errorf("the command does not say where it wrote: %q", out.String())
	}
}

// TestRenderRefusesToWriteOver is the refusal a person meets after
// they have read a report and written notes on it.
func TestRenderRefusesToWriteOver(t *testing.T) {
	var (
		dir  = t.TempDir()
		file = write(t, dir, aRecording())
		path = filepath.Join(dir, ReportName)
		out  bytes.Buffer
		data []byte
		err  error
	)
	if err = os.WriteFile(path, []byte("the notes of a person\n"), 0o644); err != nil {
		t.Fatalf("writing the first report: %v", err)
	}
	var cmd = &RenderCmd{
		File:   file,
		Stdout: &out,
	}
	if err = cmd.Run(); err == nil {
		t.Fatal("the report was written over, and it must be refused")
	}
	if !strings.Contains(err.Error(), "--force") {
		t.Errorf("the refusal does not name --force: %v", err)
	}
	if data, err = os.ReadFile(path); err != nil {
		t.Fatalf("reading the report: %v", err)
	}
	if string(data) != "the notes of a person\n" {
		t.Errorf("the refused render changed the file:\n%s", data)
	}
}

// TestRenderForceWritesOver is the way past the refusal.
func TestRenderForceWritesOver(t *testing.T) {
	var (
		dir  = t.TempDir()
		file = write(t, dir, aRecording())
		path = filepath.Join(dir, ReportName)
		out  bytes.Buffer
		data []byte
		err  error
	)
	if err = os.WriteFile(path, []byte("the first report\n"), 0o644); err != nil {
		t.Fatalf("writing the first report: %v", err)
	}
	var cmd = &RenderCmd{
		File:   file,
		Force:  true,
		Stdout: &out,
	}
	if err = cmd.Run(); err != nil {
		t.Fatalf("Run: %v", err)
	}
	if data, err = os.ReadFile(path); err != nil {
		t.Fatalf("reading the report: %v", err)
	}
	if strings.Contains(string(data), "the first report") {
		t.Errorf("--force left the first report behind:\n%s", data)
	}
}

// TestRenderToStandardOutput is `--out -`: the report is printed and
// no file is written.
func TestRenderToStandardOutput(t *testing.T) {
	var (
		dir  = t.TempDir()
		file = write(t, dir, aRecording())
		out  bytes.Buffer
		err  error
	)
	var cmd = &RenderCmd{
		File:   file,
		Out:    "-",
		Stdout: &out,
	}
	if err = cmd.Run(); err != nil {
		t.Fatalf("Run: %v", err)
	}
	if !strings.HasPrefix(out.String(), "# The map will not draw\n") {
		t.Errorf("the report was not printed:\n%s", out.String())
	}
	if _, err = os.Stat(filepath.Join(dir, ReportName)); !os.IsNotExist(err) {
		t.Error("--out - wrote a file, and it must write none")
	}
}

// TestRenderOutNamesTheFile is `--out <path>`: the report goes where
// the flag says.
func TestRenderOutNamesTheFile(t *testing.T) {
	var (
		dir  = t.TempDir()
		file = write(t, dir, aRecording())
		path = filepath.Join(dir, "elsewhere.md")
		out  bytes.Buffer
		err  error
	)
	var cmd = &RenderCmd{
		File:   file,
		Out:    path,
		Stdout: &out,
	}
	if err = cmd.Run(); err != nil {
		t.Fatalf("Run: %v", err)
	}
	if _, err = os.Stat(path); err != nil {
		t.Errorf("--out did not write %s: %v", path, err)
	}
}

// TestRenderRefusesWhatIsNotARecording holds the other refusal: a file
// that is not a Feedback names the file it read.
func TestRenderRefusesWhatIsNotARecording(t *testing.T) {
	var (
		dir  = t.TempDir()
		file = filepath.Join(dir, "feedback.json")
		out  bytes.Buffer
		err  error
	)
	if err = os.WriteFile(file, []byte(`{"title":"a"}`), 0o644); err != nil {
		t.Fatalf("writing the file: %v", err)
	}
	var cmd = &RenderCmd{
		File:   file,
		Stdout: &out,
	}
	if err = cmd.Run(); err == nil {
		t.Fatal("a file that is not a recording was read, and it must be refused")
	}
	if !strings.Contains(err.Error(), file) {
		t.Errorf("the refusal does not name the file: %v", err)
	}
}

// write lays one recording down as the page downloads it, and answers
// the path.
func write(t *testing.T, dir string, v adlfb.Feedback) string {
	t.Helper()
	var (
		path = filepath.Join(dir, "feedback.json")
		buf  bytes.Buffer
		err  error
	)
	if err = feedback.Encode(&buf, v); err != nil {
		t.Fatalf("Encode: %v", err)
	}
	if err = os.WriteFile(path, buf.Bytes(), 0o644); err != nil {
		t.Fatalf("writing %s: %v", path, err)
	}
	return path
}

// aRecording is the smallest recording the command can render: one
// failing stage, which is the common bug.
func aRecording() adlfb.Feedback {
	var (
		typeName = uireg.MakeAll_TypeName("ui_cust_comp", "Geoloc")
		registry = adlfb.MakeAll_Registry([]adlfb.Component{}, []uireg.Binding{})
	)
	return adlfb.MakeAll_Feedback(
		feedback.Format,
		"The map will not draw",
		adlfb.Make_Kind_bug(),
		"2026-11-27T10:12:00Z",
		"The box is empty.",
		adlfb.MakeAll_Where(
			"registry",
			"http://127.0.0.1:8099/",
			"http://127.0.0.1:8099",
			"a browser",
			1600,
			900,
		),
		registry,
		[]adlfb.Step{
			adlfb.MakeAll_Step(
				61,
				adlfb.Make_What_stage(adlfb.MakeAll_Stage(
					adlfb.Make_Which_digest(),
					types.Make_Maybe_just(typeName),
					"geoloc",
					"1.0.0",
					"component.js",
					adlfb.Make_Outcome_failed("the bytes did not arrive"),
				)),
				"",
			),
		},
		types.Make_Maybe_just(registry),
		[]string{},
	)
}
