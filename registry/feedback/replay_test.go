package feedback

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/adl-lang/adl-go/adl/sys/types"

	adlfb "github.com/wxio/uireg/registry/adl/feedback"
	"github.com/wxio/uireg/registry/adl/uireg"
)

// recordingGlob finds every committed recording. A feature's
// recordings live beside its prd.md, so a feature that records one
// commits it with the work it describes and this test picks it up with
// no edit here. The path is inside this project: go/feedback is two
// directories under the root.
const recordingGlob = "../../docs/features/*/recordings/*.json"

// TestRecordings is prd section 10: every committed recording is
// replayed into a fresh root, and the registry it builds is compared
// with the one the recording ended with.
//
// A tree with no recording skips, with the pattern it looked under. A
// silent pass would read as "every recording replays" to a person who
// deleted the last one.
func TestRecordings(t *testing.T) {
	var (
		files []string
		err   error
	)
	if files, err = filepath.Glob(recordingGlob); err != nil {
		t.Fatalf("looking under %s: %v", recordingGlob, err)
	}
	if len(files) == 0 {
		t.Skipf("no recording under %s; prd section 10 asks for one", recordingGlob)
	}
	for _, file := range files {
		t.Run(filepath.Base(file), func(t *testing.T) {
			var (
				data []byte
				rec  adlfb.Feedback
				out  Result
				err  error
			)
			if data, err = os.ReadFile(file); err != nil {
				t.Fatalf("reading %s: %v", file, err)
			}
			if rec, err = Decode(data); err != nil {
				t.Fatalf("%s is not a Feedback: %v", file, err)
			}
			if out, err = Replay(rec, t.TempDir()); err != nil {
				t.Fatalf("replaying %s: %v", file, err)
			}
			t.Logf("%s: %s", file, out.Summary())
			for _, line := range out.Skipped {
				t.Logf("%s: %s", file, line)
			}
			if !out.Compared {
				t.Logf("%s holds no ending, so there is nothing to compare", file)
				return
			}
			if out.Matched {
				return
			}
			for _, line := range out.Differences {
				t.Errorf("%s: %s", file, line)
			}
		})
	}
}

// TestReplayNamesTheDifference drives the difference path itself. The
// recording binds one key and ends with the key bound to another
// range, which is the shape of a bug the registry would have: the
// replay must say both ranges, so a person can act on the line without
// opening the file.
func TestReplayNamesTheDifference(t *testing.T) {
	var (
		typeName = uireg.MakeAll_TypeName("demo", "Place")
		bound    = uireg.MakeAll_Binding(
			uireg.Make_Selector_user("dj"),
			typeName,
			"geoloc",
			"^1.0.0",
		)
		ended = uireg.MakeAll_Binding(
			uireg.Make_Selector_user("dj"),
			typeName,
			"geoloc",
			"^2.0.0",
		)
		rec = recordingOf(
			[]adlfb.Step{
				bindStep(10, bound, 204, adlfb.Make_Got_nothing()),
			},
			types.Make_Maybe_just(adlfb.MakeAll_Registry(
				[]adlfb.Component{},
				[]uireg.Binding{ended},
			)),
		)
		out Result
		err error
	)
	if out, err = Replay(rec, t.TempDir()); err != nil {
		t.Fatalf("Replay: %v", err)
	}
	if out.Applied != 1 {
		t.Errorf("the replay applied %d write steps, and the recording holds 1", out.Applied)
	}
	if !out.Compared {
		t.Fatal("the recording holds an ending, and the result says it compared nothing")
	}
	if out.Matched {
		t.Fatal("the ending differs from the replay, and the result says they match")
	}
	if len(out.Differences) != 1 {
		t.Fatalf("the replay named %d differences, and one thing differs: %v",
			len(out.Differences), out.Differences)
	}
	t.Logf("the difference reads: %s", out.Differences[0])
	for _, want := range []string{"user:dj/demo.Place", "geoloc@^1.0.0", "geoloc@^2.0.0"} {
		if !strings.Contains(out.Differences[0], want) {
			t.Errorf("the difference does not name %q: %s", want, out.Differences[0])
		}
	}
}

// TestReplaySkipsAPublish drives the skip path. A publish needs the
// tarball, which a recording does not carry, prd section 4.3, so the
// step is skipped and the line names the version it would have
// published.
func TestReplaySkipsAPublish(t *testing.T) {
	var (
		manifest = uireg.MakeAll_Manifest(
			"geoloc",
			"1.2.0",
			"a map",
			"v1",
			[]uireg.TypeName{},
			[]string{},
			[]string{},
			uireg.MakeAll_FileRef("component.js", strings.Repeat("a", 64), 12),
			types.Make_Maybe_nothing[uireg.FileRef](),
			[]uireg.FileRef{},
		)
		rec = recordingOf(
			[]adlfb.Step{
				adlfb.MakeAll_Step(
					64,
					adlfb.Make_What_call(adlfb.MakeAll_Call(
						"POST",
						"/v1/publish",
						201,
						31,
						adlfb.Make_Sent_publish(adlfb.MakeAll_Blob(4096, strings.Repeat("b", 64))),
						adlfb.Make_Got_manifest(manifest),
					)),
					"",
				),
			},
			types.Make_Maybe_nothing[adlfb.Registry](),
		)
		out Result
		err error
	)
	if out, err = Replay(rec, t.TempDir()); err != nil {
		t.Fatalf("Replay: %v", err)
	}
	if out.Applied != 0 {
		t.Errorf("the replay applied %d write steps, and the one step is a publish", out.Applied)
	}
	if len(out.Skipped) != 1 {
		t.Fatalf("the replay skipped %d steps, and the recording holds one publish: %v",
			len(out.Skipped), out.Skipped)
	}
	for _, want := range []string{"geoloc", "1.2.0"} {
		if !strings.Contains(out.Skipped[0], want) {
			t.Errorf("the skipped line does not name %q: %s", want, out.Skipped[0])
		}
	}
	if out.Compared {
		t.Error("the recording holds no ending, and the result says it compared one")
	}
}

// TestReplayNamesARefusalThatChanged holds the rule of [Result]: a call
// the registry refused when it was recorded is applied again, and a
// registry that takes it now is a difference. Here the recorded refusal
// is a lie — the binding is good — so the replay takes it and says so.
func TestReplayNamesARefusalThatChanged(t *testing.T) {
	var (
		bound = uireg.MakeAll_Binding(
			uireg.Make_Selector_everyone(),
			uireg.MakeAll_TypeName("demo", "Place"),
			"geoloc",
			"^1.0.0",
		)
		rec = recordingOf(
			[]adlfb.Step{
				bindStep(10, bound, 400, adlfb.Make_Got_refused("the component name is not allowed")),
			},
			types.Make_Maybe_nothing[adlfb.Registry](),
		)
		out Result
		err error
	)
	if out, err = Replay(rec, t.TempDir()); err != nil {
		t.Fatalf("Replay: %v", err)
	}
	if len(out.Differences) != 1 {
		t.Fatalf("the replay named %d differences, and the refusal changed: %v",
			len(out.Differences), out.Differences)
	}
	if !strings.Contains(out.Differences[0], "takes it now") {
		t.Errorf("the difference does not say the registry takes the call now: %s",
			out.Differences[0])
	}
}

// bindStep is one PUT /v1/bind, as the tap records it.
func bindStep(ms uint32, b uireg.Binding, status uint32, got adlfb.Got) adlfb.Step {
	return adlfb.MakeAll_Step(
		ms,
		adlfb.Make_What_call(adlfb.MakeAll_Call(
			"PUT",
			"/v1/bind",
			status,
			4,
			adlfb.Make_Sent_bind(b),
			got,
		)),
		"",
	)
}

// recordingOf is a recording of the given steps over an empty opening
// registry. The parts a replay does not read — the title, the words,
// the page — are the same in each case.
func recordingOf(steps []adlfb.Step, ending types.Maybe[adlfb.Registry]) adlfb.Feedback {
	return adlfb.MakeAll_Feedback(
		Format,
		"A replay of one write step",
		adlfb.Make_Kind_bug(),
		"2026-11-27T05:00:00Z",
		"",
		adlfb.MakeAll_Where(
			"registry",
			"http://127.0.0.1:8099/registry/",
			"http://127.0.0.1:8099",
			"a browser",
			1600,
			900,
		),
		adlfb.MakeAll_Registry([]adlfb.Component{}, []uireg.Binding{}),
		steps,
		ending,
		[]string{},
	)
}
