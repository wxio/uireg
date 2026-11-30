package feedback

import (
	"bytes"
	"flag"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/adl-lang/adl-go/adl/sys/types"

	adlfb "github.com/wxio/uireg/registry/adl/feedback"
	"github.com/wxio/uireg/registry/adl/uireg"
)

// update rewrites the golden files instead of comparing with them.
// Read the difference before you pass it: a golden file is the report
// a person will read, prd section 13 item 2.
//
//	go test ./feedback/... -update
var update = flag.Bool("update", false, "rewrite the golden files of the report")

// goldenDir holds one file per case. The extension is .golden and not
// .md, so the repository's Markdown hooks leave the bytes alone: a
// formatter that aligned a table here would fail every run after it.
const goldenDir = "testdata"

// TestReport is prd section 13 item 2: the renderer against a golden
// file. Three recordings, and each section of prd section 7.2 appears
// in every one.
func TestReport(t *testing.T) {
	var cases = []struct {
		name string
		in   adlfb.Feedback
	}{
		{"full", fullRecording()},
		{"empty", emptyRecording()},
		{"failing-stage", failingStageRecording()},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			var (
				buf  bytes.Buffer
				path = filepath.Join(goldenDir, c.name+".golden")
				want []byte
				err  error
			)
			if err = Report(&buf, c.in); err != nil {
				t.Fatalf("Report: %v", err)
			}
			if *update {
				if err = os.WriteFile(path, buf.Bytes(), 0o644); err != nil {
					t.Fatalf("writing %s: %v", path, err)
				}
				return
			}
			if want, err = os.ReadFile(path); err != nil {
				t.Fatalf("reading %s: %v; run the test with -update", path, err)
			}
			if buf.String() != string(want) {
				t.Errorf("%s differs from the golden file; run the test with -update and read the difference\n\n%s",
					path, buf.String())
			}
		})
	}
}

// TestReportHoldsEverySection checks the one thing a golden file hides:
// that each section of prd section 7.2 is there, in that order, in
// every report.
func TestReportHoldsEverySection(t *testing.T) {
	var sections = []string{
		"## What was said",
		"## What happened",
		"## The loader",
		"## The calls",
		"## The registry",
		"## The faults",
		"## Gaps",
		"## Reading",
	}
	for _, name := range []string{"full", "empty", "failing-stage"} {
		var (
			in  = recordingByName(t, name)
			buf bytes.Buffer
			err error
		)
		if err = Report(&buf, in); err != nil {
			t.Fatalf("%s: Report: %v", name, err)
		}
		var at = 0
		for _, section := range sections {
			var found = strings.Index(buf.String()[at:], section)
			if found < 0 {
				t.Fatalf("%s: the report has no %q, or it is out of order", name, section)
			}
			at += found + len(section)
		}
	}
}

// TestReportNamesNoPathAboveTheProject holds the project's first rule:
// no file here names a path above this directory. The reading list is
// the one place a path is written, so it is the one place to check.
func TestReportNamesNoPathAboveTheProject(t *testing.T) {
	var (
		buf bytes.Buffer
		err error
	)
	if err = Report(&buf, fullRecording()); err != nil {
		t.Fatalf("Report: %v", err)
	}
	if strings.Contains(buf.String(), "../") {
		t.Error("the report names a path above this project")
	}
}

// recordingByName is the fixture of one golden case.
func recordingByName(t *testing.T, name string) adlfb.Feedback {
	t.Helper()
	switch name {
	case "full":
		return fullRecording()
	case "empty":
		return emptyRecording()
	case "failing-stage":
		return failingStageRecording()
	}
	t.Fatalf("there is no recording named %q", name)
	return adlfb.Feedback{}
}

// fullRecording is the whole shape: one step of every branch of What,
// a refused call, a failing stage, and a registry that changed at
// every kind of change the difference knows.
//
// It starts from [everyBranch], the round trip's value, so one fixture
// carries every branch and the golden file follows it.
func fullRecording() adlfb.Feedback {
	var (
		in       = everyBranch()
		typeName = uireg.MakeAll_TypeName("ui_cust_comp", "Geoloc")
		picker   = uireg.MakeAll_TypeName("ui_cust_comp", "DatePicker")
		bare     = uireg.MakeAll_Binding(
			uireg.Make_Selector_everyone(),
			typeName,
			"geoloc",
			"^1.0.0",
		)
		byRole = uireg.MakeAll_Binding(
			uireg.Make_Selector_role("analyst"),
			typeName,
			"geoloc",
			"^1.0.0",
		)
		moved = uireg.MakeAll_Binding(
			uireg.Make_Selector_everyone(),
			typeName,
			"geoloc",
			"^2.0.0",
		)
		added = uireg.MakeAll_Binding(
			uireg.Make_Selector_flag("beta-map"),
			picker,
			"datepicker",
			"^1.0.0",
		)
	)
	// The start: two bindings, so the finish can remove one.
	in.Opening = adlfb.MakeAll_Registry(
		in.Opening.Components,
		[]uireg.Binding{bare, byRole},
	)
	// The finish: a version added, a component added, a binding moved,
	// a binding added, a binding removed.
	in.Ending = types.Make_Maybe_just(adlfb.MakeAll_Registry(
		[]adlfb.Component{
			adlfb.MakeAll_Component("geoloc", []adlfb.Version{
				adlfb.MakeAll_Version("1.0.0", types.Make_Maybe_nothing[uireg.Manifest]()),
				adlfb.MakeAll_Version("2.0.0", types.Make_Maybe_nothing[uireg.Manifest]()),
				adlfb.MakeAll_Version("3.0.0", types.Make_Maybe_nothing[uireg.Manifest]()),
			}),
			adlfb.MakeAll_Component("datepicker", []adlfb.Version{
				adlfb.MakeAll_Version("1.0.0", types.Make_Maybe_nothing[uireg.Manifest]()),
			}),
		},
		[]uireg.Binding{moved, added},
	))
	return in
}

// emptyRecording is the other end: a question, no step, no gap, and a
// registry that was never read at the finish. Every section still
// stands, and each one says what it has not got.
func emptyRecording() adlfb.Feedback {
	return adlfb.MakeAll_Feedback(
		Format,
		"Where does a binding's range come from?",
		adlfb.Make_Kind_question(),
		"2026-11-27T11:04:00Z",
		"",
		adlfb.MakeAll_Where(
			"ground",
			"http://127.0.0.1:8099/ground/",
			"http://127.0.0.1:8099",
			"a browser",
			1280,
			720,
		),
		adlfb.MakeAll_Registry([]adlfb.Component{}, []uireg.Binding{}),
		[]adlfb.Step{},
		types.Make_Maybe_nothing[adlfb.Registry](),
		[]string{},
	)
}

// failingStageRecording is the common bug: the chain runs and the
// digest does not match. There is no call and no gesture, so the
// report is the loader's chain and little else.
func failingStageRecording() adlfb.Feedback {
	var (
		typeName = uireg.MakeAll_TypeName("ui_cust_comp", "Geoloc")
		registry = adlfb.MakeAll_Registry(
			[]adlfb.Component{
				adlfb.MakeAll_Component("geoloc", []adlfb.Version{
					adlfb.MakeAll_Version("1.0.0", types.Make_Maybe_nothing[uireg.Manifest]()),
				}),
			},
			[]uireg.Binding{
				uireg.MakeAll_Binding(
					uireg.Make_Selector_everyone(),
					typeName,
					"geoloc",
					"^1.0.0",
				),
			},
		)
		stage = func(at uint32, which adlfb.Which, target string, outcome adlfb.Outcome) adlfb.Step {
			return adlfb.MakeAll_Step(
				at,
				adlfb.Make_What_stage(adlfb.MakeAll_Stage(
					which,
					types.Make_Maybe_just(typeName),
					"geoloc",
					"1.0.0",
					target,
					outcome,
				)),
				"",
			)
		}
	)
	return adlfb.MakeAll_Feedback(
		Format,
		"The map will not draw",
		adlfb.Make_Kind_bug(),
		"2026-11-27T10:12:00Z",
		"The box is empty and the console says the hash is wrong.",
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
			stage(12, adlfb.Make_Which_resolve(), "", adlfb.Make_Outcome_ok()),
			stage(48, adlfb.Make_Which_fetch(), "component.js", adlfb.Make_Outcome_ok()),
			stage(61, adlfb.Make_Which_digest(), "component.js",
				adlfb.Make_Outcome_mismatch(adlfb.MakeAll_Mismatch(
					strings.Repeat("a", 64),
					strings.Repeat("c", 64),
				))),
		},
		types.Make_Maybe_just(registry),
		[]string{},
	)
}
