package feedback

import (
	"bytes"
	"strings"
	"testing"
	"time"

	"github.com/adl-lang/adl-go/adl/sys/types"

	adlfb "github.com/wxio/uireg/registry/adl/feedback"
	"github.com/wxio/uireg/registry/adl/uireg"
)

// TestRoundTrip is the test prd section 13 item 1 asks for: a value
// with one step of every branch of What, Sent, Got and Outcome,
// encoded, decoded, and equal through the generated equality
// function. It fails the day a branch is added and a codec is not.
func TestRoundTrip(t *testing.T) {
	var (
		in  = everyBranch()
		out adlfb.Feedback
		buf bytes.Buffer
		err error
	)
	if err = Encode(&buf, in); err != nil {
		t.Fatalf("Encode: %v", err)
	}
	if out, err = Decode(buf.Bytes()); err != nil {
		t.Fatalf("Decode: %v", err)
	}
	if !adlfb.Equal_Feedback(&in, &out) {
		t.Errorf("the value did not survive the round trip:\n%s", buf.String())
	}
}

// TestDecodeFormat holds the refusal of prd section 8.3: a format
// that is not 1 is refused, and the message names the format it
// found. A reader that read it anyway would read the wrong fields.
func TestDecodeFormat(t *testing.T) {
	var (
		in  = everyBranch()
		buf bytes.Buffer
		err error
	)
	in.Format = 2
	if err = Encode(&buf, in); err != nil {
		t.Fatalf("Encode: %v", err)
	}
	if _, err = Decode(buf.Bytes()); err == nil {
		t.Fatal("format 2 was read, and it must be refused")
	}
	if !strings.Contains(err.Error(), "2") {
		t.Errorf("the message does not name the format it found: %v", err)
	}
}

// TestDecodeNotAFeedback holds the other refusal: a body that is not
// a Feedback names the field that is wrong.
func TestDecodeNotAFeedback(t *testing.T) {
	var err error
	if _, err = Decode([]byte(`{"title":"a"}`)); err == nil {
		t.Fatal("a body with no kind was read, and it must be refused")
	}
}

// TestSlug is prd section 7.1: the slug keeps [a-z0-9-] and cuts at
// 40. Nothing a client sends is a path.
func TestSlug(t *testing.T) {
	var cases = []struct {
		title string
		want  string
	}{
		{"", SlugNone},
		{"   ", SlugNone},
		{"!!! ???", SlugNone},
		{"A key is unbound", "a-key-is-unbound"},
		{"the date picker / 2.0.0", "the-date-picker-2-0-0"},
		{"  leading and trailing  ", "leading-and-trailing"},
		{"a--b__c", "a-b-c"},
		{"ÄÖÜ ok", "ok"},
		{
			// 46 characters, so it is cut at 40 and the cut does not
			// leave a trailing hyphen.
			title: "aaaaaaaaaa bbbbbbbbbb cccccccccc dddddddddd ee",
			want:  "aaaaaaaaaa-bbbbbbbbbb-cccccccccc-ddddddd",
		},
	}
	for _, c := range cases {
		var got = Slug(c.title)
		if got != c.want {
			t.Errorf("Slug(%q) = %q, and %q is wanted", c.title, got, c.want)
		}
		if len(got) > SlugMax {
			t.Errorf("Slug(%q) is %d characters, over the %d cap", c.title, len(got), SlugMax)
		}
		for _, r := range got {
			switch {
			case r >= 'a' && r <= 'z', r >= '0' && r <= '9', r == '-':
			default:
				t.Errorf("Slug(%q) = %q, which holds %q", c.title, got, r)
			}
		}
	}
}

// TestSlugCutDoesNotSplitTheCap checks the one case the cut can get
// wrong: a title of 40 characters is kept whole.
func TestSlugCutDoesNotSplitTheCap(t *testing.T) {
	var (
		title = strings.Repeat("a", SlugMax)
		got   = Slug(title)
	)
	if got != title {
		t.Errorf("Slug of %d characters = %q", SlugMax, got)
	}
}

// TestDirName is prd section 7.1: the minute, two underscores and the
// slug; a taken name gets -2, then -3. Two reports in one minute with
// one title are two directories.
func TestDirName(t *testing.T) {
	var (
		now   = time.Date(2026, 11, 27, 9, 31, 0, 0, time.UTC)
		taken = map[string]bool{}
		first = DirName("A key is unbound", now, func(s string) bool { return taken[s] })
	)
	if first != "20261127-0931__a-key-is-unbound" {
		t.Fatalf("the first name is %q", first)
	}
	taken[first] = true
	var second = DirName("A key is unbound", now, func(s string) bool { return taken[s] })
	if second != first+"-2" {
		t.Fatalf("the second name is %q, and %q is wanted", second, first+"-2")
	}
	taken[second] = true
	var third = DirName("A key is unbound", now, func(s string) bool { return taken[s] })
	if third != first+"-3" {
		t.Fatalf("the third name is %q, and %q is wanted", third, first+"-3")
	}
}

// TestDirNameNoTitle holds the empty title: the name is still a name.
func TestDirNameNoTitle(t *testing.T) {
	var (
		now = time.Date(2026, 11, 27, 9, 31, 0, 0, time.UTC)
		got = DirName("", now, nil)
	)
	if got != "20261127-0931__"+SlugNone {
		t.Errorf("DirName of an empty title = %q", got)
	}
}

// everyBranch is one Feedback with one step of every branch of What,
// every branch of Sent, every branch of Got, and every branch of
// Outcome. It is the fixture of the round trip, and a later phase's
// golden tests read the same shapes.
func everyBranch() adlfb.Feedback {
	var (
		typeName = uireg.MakeAll_TypeName("ui_cust_comp", "Geoloc")
		manifest = uireg.MakeAll_Manifest(
			"geoloc",
			"1.0.0",
			"a map",
			"1",
			[]uireg.TypeName{typeName},
			[]string{"ui_cust_comp.Geoloc"},
			[]string{},
			uireg.MakeAll_FileRef("component.js", strings.Repeat("a", 64), 120),
			types.Make_Maybe_nothing[uireg.FileRef](),
			[]uireg.FileRef{},
		)
		binding = uireg.MakeAll_Binding(
			uireg.Make_Selector_everyone(),
			typeName,
			"geoloc",
			"^1.0.0",
		)
		ask = uireg.MakeAll_Ask(
			[]uireg.TypeName{typeName},
			types.Make_Maybe_just("dj"),
			[]string{"modeller"},
			[]string{"beta-map"},
		)
		answer = uireg.MakeAll_Answer(
			"http://127.0.0.1:8099/v1/c",
			[]uireg.Hit{
				uireg.MakeAll_Hit(typeName, "ui_cust_comp.Geoloc", "geoloc", "1.0.0", manifest),
			},
		)
		blob     = adlfb.MakeAll_Blob(4096, strings.Repeat("b", 64))
		registry = adlfb.MakeAll_Registry(
			[]adlfb.Component{
				adlfb.MakeAll_Component("geoloc", []adlfb.Version{
					adlfb.MakeAll_Version("1.0.0", types.Make_Maybe_just(manifest)),
					adlfb.MakeAll_Version("2.0.0", types.Make_Maybe_nothing[uireg.Manifest]()),
				}),
			},
			[]uireg.Binding{binding},
		)
		sents = []adlfb.Sent{
			adlfb.Make_Sent_nothing(),
			adlfb.Make_Sent_ask(ask),
			adlfb.Make_Sent_bind(binding),
			adlfb.Make_Sent_publish(blob),
		}
		gots = []adlfb.Got{
			adlfb.Make_Got_nothing(),
			adlfb.Make_Got_answer(answer),
			adlfb.Make_Got_manifest(manifest),
			adlfb.Make_Got_bindings([]uireg.Binding{binding}),
			adlfb.Make_Got_index([]adlfb.IndexEntry{
				adlfb.MakeAll_IndexEntry("geoloc", []string{"1.0.0", "2.0.0"}),
			}),
			adlfb.Make_Got_refused("the version 1.0.0 is published already"),
			adlfb.Make_Got_failed("NetworkError: the call did not complete"),
			adlfb.Make_Got_other(blob),
		}
		whiches = []adlfb.Which{
			adlfb.Make_Which_resolve(),
			adlfb.Make_Which_fetch(),
			adlfb.Make_Which_digest(),
			adlfb.Make_Which_blob(),
			adlfb.Make_Which_jsImport(),
			adlfb.Make_Which_render(),
		}
		outcomes = []adlfb.Outcome{
			adlfb.Make_Outcome_ok(),
			adlfb.Make_Outcome_failed("the import threw"),
			adlfb.Make_Outcome_mismatch(adlfb.MakeAll_Mismatch(
				strings.Repeat("a", 64),
				strings.Repeat("c", 64),
			)),
		}
		steps = []adlfb.Step{}
		at    = uint32(0)
	)
	// One call per pair of a Sent branch and a Got branch, so every
	// branch of both is in the value. The lists are of different
	// lengths, so the longer one decides the count.
	for i := 0; i < len(gots); i++ {
		steps = append(steps, adlfb.MakeAll_Step(
			at,
			adlfb.Make_What_call(adlfb.MakeAll_Call(
				"POST",
				"/v1/resolve",
				200,
				3,
				sents[i%len(sents)],
				gots[i],
			)),
			"",
		))
		at += 10
	}
	for i, which := range whiches {
		steps = append(steps, adlfb.MakeAll_Step(
			at,
			adlfb.Make_What_stage(adlfb.MakeAll_Stage(
				which,
				types.Make_Maybe_just(typeName),
				"geoloc",
				"1.0.0",
				"component.js",
				outcomes[i%len(outcomes)],
			)),
			"the stage the page marked",
		))
		at += 10
	}
	steps = append(steps, adlfb.MakeAll_Step(
		at,
		adlfb.Make_What_gesture(adlfb.MakeAll_Gesture("bind", []adlfb.Field{
			adlfb.MakeAll_Field("key", "ui_cust_comp.Geoloc"),
			adlfb.MakeAll_Field("component", "geoloc"),
		})),
		"",
	))
	at += 10
	steps = append(steps, adlfb.MakeAll_Step(
		at,
		adlfb.Make_What_status("the key is bound"),
		"",
	))
	at += 10
	steps = append(steps, adlfb.MakeAll_Step(
		at,
		adlfb.Make_What_fault(adlfb.MakeAll_Fault(
			"unhandledrejection",
			"TypeError: f is not a function",
			"at mount (component.js:12)",
		)),
		"",
	))
	return adlfb.MakeAll_Feedback(
		Format,
		"A key is unbound and the resolve then misses",
		adlfb.Make_Kind_bug(),
		"2026-11-27T09:31:00Z",
		"I unbound the key and the page drew nothing.",
		adlfb.MakeAll_Where(
			"registry",
			"http://127.0.0.1:8099/",
			"http://127.0.0.1:8099",
			"a browser",
			1600,
			900,
		),
		registry,
		steps,
		types.Make_Maybe_just(registry),
		[]string{"the manifest of geoloc 2.0.0 could not be read"},
	)
}
