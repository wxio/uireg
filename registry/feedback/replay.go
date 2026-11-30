package feedback

import (
	"fmt"
	"net/url"
	"sort"
	"strings"

	"github.com/adl-lang/adl-go/adl/gojson"
	"github.com/adl-lang/adl-go/adl/sys/types"

	adlfb "github.com/wxio/uireg/registry/adl/feedback"
	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/keys"
	"github.com/wxio/uireg/registry"
	"github.com/wxio/uireg/registry/store"
)

// Result is what one replay found, prd section 10.
type Result struct {
	// Applied is the write steps the replay applied: a bind and an
	// unbind, the ones the registry refused included.
	Applied int
	// Skipped is one line per write step the replay could not apply.
	// A publish is such a step: a recording names a blob and never
	// carries it, prd section 4.3.
	Skipped []string
	// Compared says whether there was an ending to compare with. A
	// recording whose finish could not read the registry has nothing
	// to compare. That is a recording with a hole, not a failure.
	Compared bool
	// Matched says whether the replayed registry is the one the
	// recording ended with, through the generated equality function.
	Matched bool
	// Differences names each thing that differs, in words a person can
	// act on. The first line is the first field that differs: the
	// components come before the bindings, as they do in a Registry.
	//
	// A refusal that changed is a difference too, and it is written
	// here while the write steps run. The registry's refusals are part
	// of its behaviour: a bind the registry took and now refuses is
	// exactly the kind of change this test exists to catch, so it must
	// fail the test. A skip would hide it.
	Differences []string
}

// Summary is one line about a replay, for a test's log.
func (r Result) Summary() string {
	var out = fmt.Sprintf("%d write steps applied, %d skipped", r.Applied, len(r.Skipped))
	switch {
	case !r.Compared:
		return out + "; the recording has no ending, so there is nothing to compare"
	case r.Matched:
		return out + "; the registry is the one the recording ended with"
	}
	return out + fmt.Sprintf("; the registry differs in %d things", len(r.Differences))
}

// Replay applies one recording's write steps to a registry over root,
// then compares what it built with the registry the recording ended
// with, prd section 10.
//
// root is a fresh, empty directory the caller makes: a test's
// temporary directory. The replay opens a store over it, so nothing
// here speaks HTTP; the recording's calls are the only account of what
// crossed, and the store is the thing a route would have called.
//
// Three outcomes, each useful. Equal: the recording still describes
// the registry's behaviour. Different: a bug is fixed, or a new one is
// here, and [Result.Differences] names it. Skipped: a publish needs
// its tarball, which a recording does not carry, and the line says
// which version it would have published.
func Replay(rec adlfb.Feedback, root string) (Result, error) {
	var (
		out    Result
		s      *store.Store
		got    adlfb.Registry
		ending adlfb.Registry
		ok     bool
		err    error
	)
	if s, err = store.Open(root); err != nil {
		return out, err
	}
	for _, step := range rec.Steps {
		var call, isCall = step.What.Cast_call()
		if !isCall {
			continue
		}
		applyCall(s, step.At, call, &out)
	}
	if ending, ok = rec.Ending.Cast_just(); !ok {
		return out, nil
	}
	if got, err = registryOf(s); err != nil {
		return out, err
	}
	out.Compared = true
	out.Matched = adlfb.Equal_Registry(&ending, &got)
	if !out.Matched {
		out.Differences = append(out.Differences, compare(ending, got)...)
	}
	return out, nil
}

// applyCall applies one call of a recording and compares its outcome
// with the one the recording holds. Every call that does not write is
// a read, and a read changes nothing, so the replay passes over it.
//
// A call that was refused when recorded is applied too. The registry's
// refusals are its behaviour, so a refusal that is gone, and a refusal
// that is new, each become a line in Differences.
func applyCall(s *store.Store, ms uint32, c adlfb.Call, out *Result) {
	var (
		route = strings.SplitN(c.Path, "?", 2)[0]
		was   string
		err   error
	)
	switch {
	case c.Method == "PUT" && route == "/v1/bind":
		err = applyBind(s, c)
	case c.Method == "DELETE" && route == "/v1/bind":
		err = applyUnbind(s, c)
	case c.Method == "POST" && route == "/v1/publish":
		out.Skipped = append(out.Skipped, publishLine(ms, c))
		return
	default:
		return
	}
	out.Applied++
	was = refusedAs(c)
	switch {
	case err != nil && was == "":
		out.Differences = append(out.Differences, fmt.Sprintf(
			"the %s %s at %s was taken when recorded, and the registry refuses it now: %v",
			c.Method, c.Path, at(ms), err,
		))
	case err == nil && was != "":
		out.Differences = append(out.Differences, fmt.Sprintf(
			"the %s %s at %s was refused when recorded, with %q, and the registry takes it now",
			c.Method, c.Path, at(ms), was,
		))
	}
}

// applyBind applies one PUT /v1/bind. The step carries the Binding the
// page sent, which is the value the route decodes, so the replay hands
// the store exactly what the route handed it.
//
// A step that carries no binding is a broken recording and not a
// refusal. It reads as the registry refusing a call it took, which
// names the step and is the honest line to write.
func applyBind(s *store.Store, c adlfb.Call) error {
	var b, ok = c.Sent.Cast_bind()
	if !ok {
		return fmt.Errorf("the step carries no binding")
	}
	return s.Bind(b)
}

// applyUnbind applies one DELETE /v1/bind. The key is in the query,
// which the step's path holds: prd section 6.2 says such a call sends
// nothing, because the path already carries the key.
func applyUnbind(s *store.Store, c adlfb.Call) error {
	var (
		asked *url.URL
		text  string
		k     keys.Key
		err   error
	)
	if asked, err = url.Parse(c.Path); err != nil {
		return err
	}
	if text = asked.Query().Get("key"); text == "" {
		return fmt.Errorf("the path names no key")
	}
	if k, err = keys.Parse(text); err != nil {
		return err
	}
	_, err = s.Unbind(k)
	return err
}

// publishLine says which version a skipped publish would have
// published. The recording names the tarball by its size and its
// digest and never carries the bytes, prd section 4.3, so the replay
// cannot publish it; the answer the route gave is the manifest, which
// names the component and the version.
func publishLine(ms uint32, c adlfb.Call) string {
	var m, ok = c.Got.Cast_manifest()
	if ok {
		return fmt.Sprintf(
			"the publish of %s %s at %s was skipped: a recording carries no tarball",
			m.Name, m.Version, at(ms),
		)
	}
	return fmt.Sprintf(
		"the publish at %s was skipped: a recording carries no tarball, "+
			"and the recorded answer names no version",
		at(ms),
	)
}

// refusedAs is how a recorded call did not work, in one line, and the
// empty string where it worked. It is the report's own test and the
// report's own words, so a difference reads as the report's table does.
func refusedAs(c adlfb.Call) string {
	if !callFailed(c) {
		return ""
	}
	return callOutcome(c)
}

// registryOf reads a store back into the Registry a recording holds.
// The recorder builds its snapshot from GET /v1/index.json and
// GET /v1/bindings.json, plus one manifest per version, prd section
// 6.1, so this reads the same three things in the same order: the
// components by name, each one's versions lowest first, and the
// bindings in the file's order.
func registryOf(s *store.Store) (adlfb.Registry, error) {
	var (
		out   = adlfb.Make_Registry()
		comps []registry.Component
		v     store.Version
		err   error
	)
	if comps, err = s.Index(); err != nil {
		return out, err
	}
	for _, c := range comps {
		var held = adlfb.Make_Component(c.Name)
		for _, text := range c.Versions {
			if v, err = s.Get(c.Name, text); err != nil {
				return out, err
			}
			held.Versions = append(held.Versions, adlfb.MakeAll_Version(
				text,
				types.Make_Maybe_just(v.Manifest),
			))
		}
		out.Components = append(out.Components, held)
	}
	if out.Bindings, err = s.Bindings(); err != nil {
		return out, err
	}
	return out, nil
}

// compare names each thing two registries differ in. want is the
// registry the recording ended with; got is the one the replay built.
//
// The order is the Registry's own — the components, then the bindings
// — so the first line is the first field that differs. Each line says
// what the registry holds now and what the recording ended with, in
// that order, because the reader is looking at the registry.
func compare(want, got adlfb.Registry) []string {
	var (
		out      []string
		wantComp = componentVersions(want)
		gotComp  = componentVersions(got)
		wantMan  = manifests(want)
		gotMan   = manifests(got)
		wantBind = bindings(want)
		gotBind  = bindings(got)
	)
	for _, name := range union(wantComp, gotComp) {
		var w, inWant = wantComp[name]
		var g, inGot = gotComp[name]
		switch {
		case !inGot:
			out = append(out, fmt.Sprintf(
				"the component `%s` is not published, and the recording ended with %s",
				name, list(w),
			))
		case !inWant:
			out = append(out, fmt.Sprintf(
				"the component `%s` is published with %s, "+
					"and the recording ended with no such component",
				name, list(g),
			))
		case list(w) != list(g):
			out = append(out, fmt.Sprintf(
				"the component `%s` holds %s, and the recording ended with %s",
				name, list(g), list(w),
			))
		default:
			out = append(out, manifestDiffs(name, w, wantMan, gotMan)...)
		}
	}
	for _, key := range union(wantBind, gotBind) {
		var w, inWant = wantBind[key]
		var g, inGot = gotBind[key]
		switch {
		case !inGot:
			out = append(out, fmt.Sprintf(
				"the binding `%s` is not bound, and the recording ended with it bound to %s",
				key, w,
			))
		case !inWant:
			out = append(out, fmt.Sprintf(
				"the binding `%s` is bound to %s, "+
					"and the recording ended with no such binding",
				key, g,
			))
		case w != g:
			out = append(out, fmt.Sprintf(
				"the binding `%s` is bound to %s, and the recording ended with %s",
				key, g, w,
			))
		}
	}
	if len(out) == 0 {
		return []string{
			"the two registries hold the same components and the same bindings, " +
				"so they differ in the order the registry answers them in",
		}
	}
	return out
}

// manifestDiffs names a version whose manifest is not the one the
// recording ended with. A version is immutable, so this line says the
// store answered another version's manifest, or a published one
// changed under the registry.
func manifestDiffs(
	name string,
	versions []string,
	want, got map[string]types.Maybe[uireg.Manifest],
) []string {
	var out []string
	for _, v := range versions {
		var (
			key = name + " " + v
			w   = want[key]
			g   = got[key]
		)
		if !gojson.EqualMaybe(&w, &g, uireg.Equal_Manifest) {
			out = append(out, fmt.Sprintf(
				"the manifest of `%s` %s is not the one the recording ended with",
				name, v,
			))
		}
	}
	return out
}

// manifests is one Registry's manifests, by the component's name and
// the version, as "geoloc 1.0.0".
func manifests(r adlfb.Registry) map[string]types.Maybe[uireg.Manifest] {
	var out = map[string]types.Maybe[uireg.Manifest]{}
	for _, c := range r.Components {
		for _, v := range c.Versions {
			out[c.Name+" "+v.Version] = v.Manifest
		}
	}
	return out
}

// union is every key of two maps, in order, so two registries are
// walked once and the lines come out the same way every run.
func union[V any](a, b map[string]V) []string {
	var (
		held = map[string]bool{}
		out  []string
	)
	for k := range a {
		held[k] = true
	}
	for k := range b {
		held[k] = true
	}
	for k := range held {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

// list writes a component's versions for a line of prose.
func list(versions []string) string {
	if len(versions) == 0 {
		return "no version"
	}
	return strings.Join(versions, ", ")
}
