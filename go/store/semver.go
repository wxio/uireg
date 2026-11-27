package store

import (
	"fmt"
	"strconv"
	"strings"
)

// version is a semver of three numbers. The store takes no prerelease
// and no build metadata: prd section 3.2 writes a version as "1.0.0",
// and a spike needs no more. A version with a suffix is refused, so a
// person learns of the limit at the publish and not at the resolve.
type version struct {
	major uint64
	minor uint64
	patch uint64
}

// parseVersion reads "1.2.3".
func parseVersion(s string) (version, error) {
	var (
		v     version
		parts = strings.Split(s, ".")
		nums  [3]uint64
		err   error
	)
	if len(parts) != 3 {
		return v, fmt.Errorf("the version %q is not <major>.<minor>.<patch>", s)
	}
	for i, p := range parts {
		if p == "" {
			return v, fmt.Errorf("the version %q has an empty part", s)
		}
		if len(p) > 1 && p[0] == '0' {
			return v, fmt.Errorf("the version %q has %q as a part, which has a leading zero", s, p)
		}
		if !isDigits(p) {
			return v, fmt.Errorf("the version %q has %q as a part, which is not a number", s, p)
		}
		if nums[i], err = strconv.ParseUint(p, 10, 64); err != nil {
			return v, fmt.Errorf("the version %q has %q as a part: %w", s, p, err)
		}
	}
	v.major, v.minor, v.patch = nums[0], nums[1], nums[2]
	return v, nil
}

// String writes the version in the form parseVersion reads.
func (v version) String() string {
	return strconv.FormatUint(v.major, 10) +
		"." + strconv.FormatUint(v.minor, 10) +
		"." + strconv.FormatUint(v.patch, 10)
}

// compare answers -1 when v is below o, 0 when the two are equal, and
// 1 when v is above o.
func (v version) compare(o version) int {
	var pairs = [3][2]uint64{
		{v.major, o.major},
		{v.minor, o.minor},
		{v.patch, o.patch},
	}
	for _, p := range pairs {
		if p[0] < p[1] {
			return -1
		}
		if p[0] > p[1] {
			return 1
		}
	}
	return 0
}

// versionRange is the subset of semver a binding's range needs. The
// four written forms are the ones prd section 9 and the plan's phase 2
// name:
//
//	"*"        every version
//	"1.2.3"    that version alone
//	"^1.2.3"   that version, and every later one with the same major
//	"~1.2.0"   that version, and every later patch of the same minor
//
// An empty range reads as "*", because the ADL default is "*" and a
// hand-written bindings.json may leave the field empty. Every other
// form is refused: no comparator, no space, no range of ranges.
type versionRange struct {
	// anyVersion is the range "*". Every version matches it, the
	// bounds below included and ignored.
	anyVersion bool
	// low is the smallest version the range matches. high is the
	// first version above low that the range does not match.
	low  version
	high version
}

// parseRange reads one of the four forms above.
func parseRange(s string) (versionRange, error) {
	var (
		r   versionRange
		v   version
		err error
	)
	switch {
	case s == "" || s == "*":
		r.anyVersion = true
		return r, nil
	case strings.HasPrefix(s, "^"):
		if v, err = parseVersion(strings.TrimPrefix(s, "^")); err != nil {
			return r, fmt.Errorf("the range %q: %w", s, err)
		}
		r.low = v
		r.high = caretHigh(v)
		return r, nil
	case strings.HasPrefix(s, "~"):
		if v, err = parseVersion(strings.TrimPrefix(s, "~")); err != nil {
			return r, fmt.Errorf("the range %q: %w", s, err)
		}
		r.low = v
		r.high = version{
			major: v.major,
			minor: v.minor + 1,
			patch: 0,
		}
		return r, nil
	default:
		if v, err = parseVersion(s); err != nil {
			return r, fmt.Errorf("the range %q: %w", s, err)
		}
		r.low = v
		r.high = version{
			major: v.major,
			minor: v.minor,
			patch: v.patch + 1,
		}
		return r, nil
	}
}

// matches answers whether the range holds the version.
func (r versionRange) matches(v version) bool {
	if r.anyVersion {
		return true
	}
	return v.compare(r.low) >= 0 && v.compare(r.high) < 0
}

// caretHigh is npm's caret rule: the next version that changes the
// left-most number that is not zero. So ^1.2.3 stops at 2.0.0, ^0.2.3
// at 0.3.0, and ^0.0.3 at 0.0.4. A zero major is a version that
// breaks on a minor, and the rule follows that.
func caretHigh(v version) version {
	switch {
	case v.major > 0:
		return version{
			major: v.major + 1,
			minor: 0,
			patch: 0,
		}
	case v.minor > 0:
		return version{
			major: 0,
			minor: v.minor + 1,
			patch: 0,
		}
	default:
		return version{
			major: 0,
			minor: 0,
			patch: v.patch + 1,
		}
	}
}

// isDigits answers whether s is one or more decimal digits.
func isDigits(s string) bool {
	if s == "" {
		return false
	}
	for _, r := range s {
		if r < '0' || r > '9' {
			return false
		}
	}
	return true
}
