package registry

import (
	"testing"
)

// TestParseVersion reads the one form a version takes, and refuses
// every other.
func TestParseVersion(t *testing.T) {
	var cases = []struct {
		text string
		ok   bool
	}{
		{text: "1.0.0", ok: true},
		{text: "0.0.0", ok: true},
		{text: "10.20.30", ok: true},
		{text: "1.0", ok: false},
		{text: "1", ok: false},
		{text: "1.0.0.0", ok: false},
		{text: "", ok: false},
		{text: "v1.0.0", ok: false},
		{text: "1.0.0-beta", ok: false},
		{text: "1.0.0+build", ok: false},
		{text: "1.01.0", ok: false},
		{text: "1. 0.0", ok: false},
		{text: "a.b.c", ok: false},
	}
	for _, c := range cases {
		t.Run(c.text, func(t *testing.T) {
			var (
				v   version
				err error
			)
			if v, err = parseVersion(c.text); c.ok && err != nil {
				t.Fatalf("parseVersion(%q): %v", c.text, err)
			}
			if !c.ok {
				if err == nil {
					t.Fatalf("parseVersion(%q): accepted as %v", c.text, v)
				}
				return
			}
			if v.String() != c.text {
				t.Errorf("String: got %q, want %q", v.String(), c.text)
			}
		})
	}
}

// TestCompare is the order LatestMatch picks the highest version by.
// 1.10.0 is above 1.2.0, which a sort by text gets wrong.
func TestCompare(t *testing.T) {
	var cases = []struct {
		a    string
		b    string
		want int
	}{
		{a: "1.0.0", b: "1.0.0", want: 0},
		{a: "1.0.1", b: "1.0.0", want: 1},
		{a: "1.0.0", b: "1.0.1", want: -1},
		{a: "1.10.0", b: "1.2.0", want: 1},
		{a: "2.0.0", b: "1.99.99", want: 1},
		{a: "0.1.0", b: "0.0.9", want: 1},
	}
	for _, c := range cases {
		t.Run(c.a+" vs "+c.b, func(t *testing.T) {
			var (
				a   version
				b   version
				err error
			)
			if a, err = parseVersion(c.a); err != nil {
				t.Fatalf("parseVersion(%q): %v", c.a, err)
			}
			if b, err = parseVersion(c.b); err != nil {
				t.Fatalf("parseVersion(%q): %v", c.b, err)
			}
			if a.compare(b) != c.want {
				t.Errorf("compare: got %d, want %d", a.compare(b), c.want)
			}
		})
	}
}

// TestRangeMatches is the subset of semver the ranges need. One row
// per range and version pair, so a change to the caret or the tilde
// rule shows here.
func TestRangeMatches(t *testing.T) {
	var cases = []struct {
		rng  string
		ver  string
		want bool
	}{
		// "*" takes everything, and so does an empty range: the ADL
		// default is "*".
		{rng: "*", ver: "0.0.1", want: true},
		{rng: "*", ver: "99.0.0", want: true},
		{rng: "", ver: "1.2.3", want: true},
		// An exact version is itself alone.
		{rng: "1.2.3", ver: "1.2.3", want: true},
		{rng: "1.2.3", ver: "1.2.4", want: false},
		{rng: "1.2.3", ver: "1.2.2", want: false},
		// The caret holds the major.
		{rng: "^1.2.3", ver: "1.2.3", want: true},
		{rng: "^1.2.3", ver: "1.2.4", want: true},
		{rng: "^1.2.3", ver: "1.9.0", want: true},
		{rng: "^1.2.3", ver: "1.2.2", want: false},
		{rng: "^1.2.3", ver: "2.0.0", want: false},
		{rng: "^1.0.0", ver: "1.0.0", want: true},
		{rng: "^2.0.0", ver: "2.1.0", want: true},
		{rng: "^2.0.0", ver: "1.9.9", want: false},
		// A zero major breaks on a minor, so the caret stops there.
		{rng: "^0.2.3", ver: "0.2.9", want: true},
		{rng: "^0.2.3", ver: "0.3.0", want: false},
		{rng: "^0.0.3", ver: "0.0.3", want: true},
		{rng: "^0.0.3", ver: "0.0.4", want: false},
		// The tilde holds the minor.
		{rng: "~1.2.0", ver: "1.2.0", want: true},
		{rng: "~1.2.0", ver: "1.2.9", want: true},
		{rng: "~1.2.0", ver: "1.3.0", want: false},
		{rng: "~1.2.3", ver: "1.2.2", want: false},
	}
	for _, c := range cases {
		t.Run(c.rng+" holds "+c.ver, func(t *testing.T) {
			var (
				r   versionRange
				v   version
				err error
			)
			if r, err = parseRange(c.rng); err != nil {
				t.Fatalf("parseRange(%q): %v", c.rng, err)
			}
			if v, err = parseVersion(c.ver); err != nil {
				t.Fatalf("parseVersion(%q): %v", c.ver, err)
			}
			if r.matches(v) != c.want {
				t.Errorf("matches: got %v, want %v", r.matches(v), c.want)
			}
		})
	}
}

// TestParseRangeRefusals holds the forms the rule does not take. A
// range it cannot read is refused at the bind, so no resolution has
// to guess.
func TestParseRangeRefusals(t *testing.T) {
	var cases = []string{
		">=1.0.0",
		"1.x",
		"1.2.*",
		"^1.2",
		"~1",
		">1.0.0 <2.0.0",
		"^1.2.3 || ^2.0.0",
		"latest",
		"^",
	}
	for _, c := range cases {
		t.Run(c, func(t *testing.T) {
			var (
				r   versionRange
				err error
			)
			if r, err = parseRange(c); err == nil {
				t.Errorf("parseRange(%q): accepted as %v", c, r)
			}
			if err = CheckRange(c); err == nil {
				t.Errorf("CheckRange(%q): accepted", c)
			}
		})
	}
}

// TestLatestMatch picks the highest version a range matches, over a
// bare list: the function every store's Latest goes through.
func TestLatestMatch(t *testing.T) {
	var (
		versions = []string{"1.0.0", "1.1.0", "1.1.3", "2.0.0", "2.1.0"}
		cases    = []struct {
			rng  string
			want string
		}{
			{rng: "*", want: "2.1.0"},
			{rng: "^1.0.0", want: "1.1.3"},
			{rng: "^2.0.0", want: "2.1.0"},
			{rng: "~1.1.0", want: "1.1.3"},
			{rng: "1.1.0", want: "1.1.0"},
		}
	)
	for _, c := range cases {
		t.Run(c.rng, func(t *testing.T) {
			var (
				got string
				ok  bool
				err error
			)
			if got, ok, err = LatestMatch(versions, c.rng); err != nil || !ok {
				t.Fatalf("LatestMatch(%q): ok=%v err=%v", c.rng, ok, err)
			}
			if got != c.want {
				t.Errorf("LatestMatch(%q): got %s, want %s", c.rng, got, c.want)
			}
		})
	}
	var (
		got string
		ok  bool
		err error
	)
	if got, ok, err = LatestMatch(versions, "^3.0.0"); ok || err != nil {
		t.Errorf("LatestMatch(^3.0.0): got %q ok=%v err=%v, want a miss", got, ok, err)
	}
	if _, _, err = LatestMatch(versions, ">=1.0.0"); err == nil {
		t.Error("LatestMatch(>=1.0.0): the range was read")
	}
}
