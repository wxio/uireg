package feedback

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"sort"
	"strings"

	"github.com/adl-lang/adl-go/adl/gojson"

	adlfb "github.com/wxio/uireg/registry/adl/feedback"
	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/keys"
)

// cellMax is the number of runes a table cell keeps. A cell cannot
// wrap, so one long cell makes every row long; the house rule cuts a
// cell near 70 characters. The whole value is in feedback.json, and a
// failed call is written out in full under "The calls".
const cellMax = 70

// hashMax is the number of characters of a digest a cell shows. A
// SHA-256 is 64 characters, and the first twelve tell two digests
// apart.
const hashMax = 12

// chain is the loader's six stages, in the order they run, prd section
// 4.4. "The loader" writes one row per stage, so a stage the page did
// not mark is visible as a gap in the chain.
var chain = []string{
	"resolve",
	"fetch",
	"digest",
	"blob",
	"import",
	"render",
}

// reading is the footer of prd section 3: the files of this project
// that handle what the report shows. An agent with the repository open
// starts in the right place. Every path is inside this project.
var reading = [][]string{
	{"`go/store/resolve.go`", "the order a key is matched in"},
	{"`go/server/server.go`", "the routes, and the member route"},
	{"`go/fetch/`", "a member's bytes, and the hash check"},
	{"`go/feedback/report.go`", "this report"},
	{"`docs/tutorial.md`", "how a component is published and bound"},
}

// Report writes one recording as the Markdown of prd section 7.2. The
// sections are in the order an agent reads them: the complaint, the
// reproduction, the evidence, the context.
//
// The whole report is built in memory and written once, so a failure
// of the encoder writes no half report.
func Report(w io.Writer, f adlfb.Feedback) error {
	var (
		b   strings.Builder
		err error
	)
	writeHeading(&b, f)
	writeSaid(&b, f)
	writeHappened(&b, f)
	writeLoader(&b, f)
	if err = writeCalls(&b, f); err != nil {
		return err
	}
	writeRegistry(&b, f)
	writeFaults(&b, f)
	writeGaps(&b, f)
	writeReading(&b)
	// One newline at the end, and no blank line before it. A section
	// ends with a blank line so the next one reads apart from it; the
	// last section has no next one, and a file that ends in a blank
	// line is a file every hook rewrites.
	if _, err = io.WriteString(w, strings.TrimRight(b.String(), "\n")+"\n"); err != nil {
		return err
	}
	return nil
}

// writeHeading is the title and the context: the kind, the time, the
// page, the base, the browser and the viewport.
func writeHeading(b *strings.Builder, f adlfb.Feedback) {
	var title = strings.TrimSpace(f.Title)
	if title == "" {
		title = "A recording with no title"
	}
	fmt.Fprintf(b, "# %s\n\n", title)
	table(b,
		[]string{"field", "value"},
		[][]string{
			{"kind", kindName(f.Kind)},
			{"recorded", f.Recorded},
			{"page", f.Where.Page},
			{"url", f.Where.Url},
			{"base", f.Where.Base},
			{"browser", f.Where.UserAgent},
			{"viewport", fmt.Sprintf("%d x %d", f.Where.Width, f.Where.Height)},
		})
}

// writeSaid is the person's words, as typed. A recording with no words
// says so: a reader must not wonder whether the section was dropped.
func writeSaid(b *strings.Builder, f adlfb.Feedback) {
	b.WriteString("## What was said\n\n")
	var said = strings.TrimSpace(f.Said)
	if said == "" {
		b.WriteString("The person typed no words.\n\n")
		return
	}
	b.WriteString(said)
	b.WriteString("\n\n")
}

// writeHappened is the steps, as one table.
//
// Every step gets a row. The recorder caps a recording at 2 000 steps
// and writes a gap line at the cap, prd section 6.6, so the table is
// already bounded; a report that dropped rows of its own would teach
// an agent the wrong thing.
func writeHappened(b *strings.Builder, f adlfb.Feedback) {
	b.WriteString("## What happened\n\n")
	if len(f.Steps) == 0 {
		b.WriteString("The recording holds no step.\n\n")
		return
	}
	var rows = make([][]string, 0, len(f.Steps))
	for _, step := range f.Steps {
		var kind, line, outcome = stepLine(step)
		rows = append(rows, []string{at(step.At), kind, line, outcome})
	}
	table(b, []string{"time", "kind", "what", "outcome"}, rows)
}

// writeLoader is the loader's chain, one table per mount, with the
// failing stage named under it, prd section 4.4.
func writeLoader(b *strings.Builder, f adlfb.Feedback) {
	var mounts = mounts(f)
	b.WriteString("## The loader\n\n")
	if len(mounts) == 0 {
		b.WriteString("The page marked no loader stage.\n\n")
		return
	}
	for _, m := range mounts {
		var rows = make([][]string, 0, len(chain))
		fmt.Fprintf(b, "### %s\n\n", m.title)
		for i, name := range chain {
			if m.stages[i] == nil {
				rows = append(rows, []string{name, "—", "not marked"})
				continue
			}
			rows = append(rows, []string{
				name,
				at(m.stages[i].at),
				outcomeLine(m.stages[i].stage.Outcome),
			})
		}
		table(b, []string{"stage", "time", "outcome"}, rows)
		if m.failed < 0 {
			b.WriteString("Every stage the page marked is ok.\n\n")
			continue
		}
		fmt.Fprintf(b, "The chain failed at **%s**: %s\n\n",
			chain[m.failed], outcomeLine(m.stages[m.failed].stage.Outcome))
	}
}

// writeCalls is one fenced block per call that failed, with the typed
// body, prd section 7.2. The block is the generated codec's own JSON,
// so an agent copies it into a test.
func writeCalls(b *strings.Builder, f adlfb.Feedback) error {
	var (
		failed = 0
		block  string
		err    error
	)
	b.WriteString("## The calls\n\n")
	for _, step := range f.Steps {
		var call, ok = step.What.Cast_call()
		if !ok || !callFailed(call) {
			continue
		}
		failed++
		fmt.Fprintf(b, "### %s %s — %s\n\n", call.Method, call.Path, callOutcome(call))
		if block, err = callJSON(call); err != nil {
			return err
		}
		fmt.Fprintf(b, "```json\n%s\n```\n\n", block)
	}
	if failed == 0 {
		b.WriteString("No call failed.\n\n")
	}
	return nil
}

// writeRegistry is the opening state, then what changed by the
// finish. The difference is computed, never recorded, prd section 7.2.
func writeRegistry(b *strings.Builder, f adlfb.Feedback) {
	b.WriteString("## The registry\n\n")
	b.WriteString("### At the start\n\n")
	writeState(b, f.Opening)
	b.WriteString("### What changed\n\n")
	var ending, ok = f.Ending.Cast_just()
	if !ok {
		b.WriteString("The registry was not read at the finish. " +
			"The gaps below say why.\n\n")
		return
	}
	if adlfb.Equal_Registry(&f.Opening, &ending) {
		b.WriteString("Nothing in the registry changed.\n\n")
		return
	}
	for _, line := range changes(f.Opening, ending) {
		fmt.Fprintf(b, "- %s\n", line)
	}
	b.WriteString("\n")
}

// writeState is one Registry as two short tables: the components with
// their versions, and the bindings.
func writeState(b *strings.Builder, r adlfb.Registry) {
	if len(r.Components) == 0 {
		b.WriteString("The registry holds no component.\n\n")
	} else {
		var rows = make([][]string, 0, len(r.Components))
		for _, c := range r.Components {
			var versions = make([]string, 0, len(c.Versions))
			for _, v := range c.Versions {
				versions = append(versions, v.Version)
			}
			rows = append(rows, []string{c.Name, strings.Join(versions, ", ")})
		}
		table(b, []string{"component", "versions"}, rows)
	}
	if len(r.Bindings) == 0 {
		b.WriteString("The registry holds no binding.\n\n")
		return
	}
	var rows = make([][]string, 0, len(r.Bindings))
	for _, bind := range r.Bindings {
		rows = append(rows, []string{
			bindingKey(bind),
			bind.Component,
			bind.VersionRange,
		})
	}
	table(b, []string{"key", "component", "range"}, rows)
}

// writeFaults is each error the browser raised, with its stack.
func writeFaults(b *strings.Builder, f adlfb.Feedback) {
	var found = 0
	b.WriteString("## The faults\n\n")
	for _, step := range f.Steps {
		var fault, ok = step.What.Cast_fault()
		if !ok {
			continue
		}
		found++
		fmt.Fprintf(b, "### %s, at %s\n\n", fault.Kind, at(step.At))
		fmt.Fprintf(b, "%s\n\n", fault.Message)
		if strings.TrimSpace(fault.Stack) == "" {
			b.WriteString("The fault carries no stack.\n\n")
			continue
		}
		fmt.Fprintf(b, "```\n%s\n```\n\n", strings.TrimRight(fault.Stack, "\n"))
	}
	if found == 0 {
		b.WriteString("The browser raised no fault.\n\n")
	}
}

// writeGaps is every line of gaps, or "none". A recording with a hole
// says where the hole is, prd section 5.
func writeGaps(b *strings.Builder, f adlfb.Feedback) {
	b.WriteString("## Gaps\n\n")
	if len(f.Gaps) == 0 {
		b.WriteString("none\n\n")
		return
	}
	for _, gap := range f.Gaps {
		fmt.Fprintf(b, "- %s\n", gap)
	}
	b.WriteString("\n")
}

// writeReading is the footer of prd section 3: where to start reading.
func writeReading(b *strings.Builder) {
	b.WriteString("## Reading\n\n")
	table(b, []string{"file", "what it decides"}, reading)
}

// mark is one stage of the loader, and the time the page marked it.
// The time is the step's, which the stage itself does not carry.
type mark struct {
	at    uint32
	stage adlfb.Stage
}

// mount is one run of the loader's stages over one thing the page
// drew. The page marks the stages in order, so a run ends when the key
// changes or when a stage of the run is marked a second time.
type mount struct {
	title  string
	key    string
	stages []*mark
	// failed is the index in chain of the first stage that did not
	// work, and -1 where every marked stage is ok.
	failed int
}

// mounts groups the stage steps of a recording into mounts, in the
// order the page marked them.
func mounts(f adlfb.Feedback) []*mount {
	var (
		out []*mount
		cur *mount
	)
	for _, step := range f.Steps {
		var stage, ok = step.What.Cast_stage()
		if !ok {
			continue
		}
		var (
			idx = whichIndex(stage.Which)
			key = mountKey(stage)
		)
		if cur == nil || cur.key != key || cur.stages[idx] != nil {
			cur = &mount{
				title:  key,
				key:    key,
				stages: make([]*mark, len(chain)),
				failed: -1,
			}
			out = append(out, cur)
		}
		// The step's own copy, so the pointer does not follow the loop.
		var held = mark{
			at:    step.At,
			stage: stage,
		}
		cur.stages[idx] = &held
		if stage.Component != "" {
			cur.title = key + " — " + stage.Component + " " + stage.Version
		}
		if cur.failed < 0 && !outcomeOK(stage.Outcome) {
			cur.failed = idx
		}
	}
	return out
}

// mountKey names what a stage was drawing: the type, or the component
// where the resolve has not named a type yet.
func mountKey(s adlfb.Stage) string {
	var typeName, ok = s.TypeName.Cast_just()
	if ok {
		return keys.FormatTypeName(typeName)
	}
	if s.Component != "" {
		return s.Component
	}
	return "the page"
}

// whichIndex is a stage's place in chain. A branch this build does not
// know is a resolve, which is the first row: a stage with no place
// would otherwise drop out of the chain without a word.
func whichIndex(w adlfb.Which) int {
	return adlfb.Handle_Which(w,
		func(struct{}) int { return 0 },
		func(struct{}) int { return 1 },
		func(struct{}) int { return 2 },
		func(struct{}) int { return 3 },
		func(struct{}) int { return 4 },
		func(struct{}) int { return 5 },
		func() int { return 0 },
	)
}

// changes is what the finish holds that the start did not, prd section
// 7.2: components added, versions added, and bindings added, moved or
// removed. A component or a version that went is reported too: nothing
// in the registry drops one today, so a line that says one did is a
// bug worth reading.
//
// A binding is keyed by its written key, which is the selector and the
// type. **Moved** is one key at both ends with a different component
// or a different range.
func changes(a, b adlfb.Registry) []string {
	var (
		out      []string
		wasComp  = componentVersions(a)
		nowComp  = componentVersions(b)
		wasBind  = bindings(a)
		nowBind  = bindings(b)
		compName []string
		bindKey  []string
	)
	for name := range nowComp {
		compName = append(compName, name)
	}
	for name := range wasComp {
		if _, held := nowComp[name]; !held {
			compName = append(compName, name)
		}
	}
	sort.Strings(compName)
	for _, name := range compName {
		var was, held = wasComp[name]
		if !held {
			out = append(out, fmt.Sprintf("the component `%s` was added, with %s",
				name, strings.Join(nowComp[name], ", ")))
			continue
		}
		var now, stays = nowComp[name]
		if !stays {
			out = append(out, fmt.Sprintf("the component `%s` is gone", name))
			continue
		}
		out = append(out, versionChanges(name, was, now)...)
	}
	for key := range nowBind {
		bindKey = append(bindKey, key)
	}
	for key := range wasBind {
		if _, held := nowBind[key]; !held {
			bindKey = append(bindKey, key)
		}
	}
	sort.Strings(bindKey)
	for _, key := range bindKey {
		var was, held = wasBind[key]
		var now, stays = nowBind[key]
		switch {
		case !held:
			out = append(out, fmt.Sprintf("the binding `%s` was added: %s", key, now))
		case !stays:
			out = append(out, fmt.Sprintf("the binding `%s` was removed; it was %s", key, was))
		case was != now:
			out = append(out, fmt.Sprintf("the binding `%s` moved: %s to %s", key, was, now))
		}
	}
	if len(out) == 0 {
		return []string{"the two states differ in a field this list does not name"}
	}
	return out
}

// versionChanges is the versions one component gained or lost.
func versionChanges(name string, was, now []string) []string {
	var (
		out  []string
		held = map[string]bool{}
	)
	for _, v := range was {
		held[v] = true
	}
	for _, v := range now {
		if !held[v] {
			out = append(out, fmt.Sprintf("the component `%s` gained the version %s", name, v))
		}
		delete(held, v)
	}
	var gone []string
	for v := range held {
		gone = append(gone, v)
	}
	sort.Strings(gone)
	for _, v := range gone {
		out = append(out, fmt.Sprintf("the component `%s` lost the version %s", name, v))
	}
	return out
}

// componentVersions is one Registry's components, as a name and its
// versions in the order the registry answered them.
func componentVersions(r adlfb.Registry) map[string][]string {
	var out = map[string][]string{}
	for _, c := range r.Components {
		var versions = make([]string, 0, len(c.Versions))
		for _, v := range c.Versions {
			versions = append(versions, v.Version)
		}
		out[c.Name] = versions
	}
	return out
}

// bindings is one Registry's bindings, as a written key and what it
// points at.
func bindings(r adlfb.Registry) map[string]string {
	var out = map[string]string{}
	for _, b := range r.Bindings {
		out[bindingKey(b)] = b.Component + "@" + b.VersionRange
	}
	return out
}

// bindingKey writes a binding's key in the form `uireg bind` reads,
// prd section 4 of the spike. One form of a key, in one place.
func bindingKey(b uireg.Binding) string {
	var key = keys.Key{
		Class: keys.ClassEveryone,
		Value: "",
		Type:  b.TypeName,
	}
	if v, ok := b.Selector.Cast_user(); ok {
		key.Class, key.Value = keys.ClassUser, v
	}
	if v, ok := b.Selector.Cast_role(); ok {
		key.Class, key.Value = keys.ClassRole, v
	}
	if v, ok := b.Selector.Cast_flag(); ok {
		key.Class, key.Value = keys.ClassFlag, v
	}
	return key.String()
}

// stepLine is one row of "What happened": the step's kind, one line
// about it, and its outcome.
func stepLine(s adlfb.Step) (string, string, string) {
	var (
		kind    = "step"
		line    = ""
		outcome = "—"
	)
	switch {
	case has(s.What.Cast_call):
		var call, _ = s.What.Cast_call()
		kind, line, outcome = "call", callLine(call), callOutcome(call)
	case has(s.What.Cast_stage):
		var stage, _ = s.What.Cast_stage()
		kind, line, outcome = "stage", stageLine(stage), outcomeLine(stage.Outcome)
	case has(s.What.Cast_gesture):
		var gesture, _ = s.What.Cast_gesture()
		kind, line = "gesture", gestureLine(gesture)
	case has(s.What.Cast_status):
		var status, _ = s.What.Cast_status()
		kind, line = "status", status
	case has(s.What.Cast_fault):
		var fault, _ = s.What.Cast_fault()
		kind, line, outcome = "fault", fault.Kind+": "+fault.Message, "raised"
	default:
		line = "a branch this report does not know"
	}
	if s.Note != "" {
		line = line + " — " + s.Note
	}
	return kind, line, outcome
}

// has answers a generated Cast_ function, so a switch over a union
// reads as one line per branch.
func has[T any](cast func() (T, bool)) bool {
	var _, ok = cast()
	return ok
}

// callLine is one call, in one line: the method, the path, and what
// crossed on the way out where it is a value.
func callLine(c adlfb.Call) string {
	var line = c.Method + " " + c.Path
	if ask, ok := c.Sent.Cast_ask(); ok {
		var types = make([]string, 0, len(ask.Types))
		for _, t := range ask.Types {
			types = append(types, keys.FormatTypeName(t))
		}
		return line + ", asking " + strings.Join(types, " ")
	}
	if bind, ok := c.Sent.Cast_bind(); ok {
		return line + ", " + bindingKey(bind) + " to " + bind.Component + "@" + bind.VersionRange
	}
	if blob, ok := c.Sent.Cast_publish(); ok {
		return fmt.Sprintf("%s, %d bytes, %s", line, blob.Size, short(blob.Sha256))
	}
	return line
}

// callOutcome is a call's answer in one cell: the refusal's line where
// there is one, the browser's message where the call did not complete,
// and the status otherwise.
func callOutcome(c adlfb.Call) string {
	if refused, ok := c.Got.Cast_refused(); ok {
		return fmt.Sprintf("%d refused: %s", c.Status, refused)
	}
	if failed, ok := c.Got.Cast_failed(); ok {
		return "failed: " + failed
	}
	if c.Status == 0 {
		return "—"
	}
	return fmt.Sprintf("%d", c.Status)
}

// callFailed answers whether a call belongs under "The calls": the
// status is not 2xx, the route refused, or the call did not complete.
func callFailed(c adlfb.Call) bool {
	if has(c.Got.Cast_refused) || has(c.Got.Cast_failed) {
		return true
	}
	return c.Status != 0 && (c.Status < 200 || c.Status >= 300)
}

// callJSON is one call as the generated codec writes it, laid out. It
// is the typed body of prd section 7.2, which an agent copies into a
// test.
func callJSON(c adlfb.Call) (string, error) {
	var (
		data []byte
		out  bytes.Buffer
		err  error
	)
	if data, err = gojson.Marshal(&c, adlfb.Encode_Call); err != nil {
		return "", err
	}
	if err = json.Indent(&out, data, "", "  "); err != nil {
		return "", err
	}
	return out.String(), nil
}

// stageLine is one stage, in one line: the stage, what it was drawing,
// and what it was working on.
func stageLine(s adlfb.Stage) string {
	var parts = []string{chain[whichIndex(s.Which)], mountKey(s)}
	if s.Component != "" {
		parts = append(parts, s.Component+" "+s.Version)
	}
	if s.Target != "" {
		parts = append(parts, s.Target)
	}
	return strings.Join(parts, ", ")
}

// outcomeLine is one outcome in one cell.
func outcomeLine(o adlfb.Outcome) string {
	if failed, ok := o.Cast_failed(); ok {
		return "failed: " + failed
	}
	if m, ok := o.Cast_mismatch(); ok {
		return fmt.Sprintf("mismatch: the manifest said %s, the bytes are %s",
			short(m.Wanted), short(m.Got))
	}
	return "ok"
}

// outcomeOK answers whether a stage worked.
func outcomeOK(o adlfb.Outcome) bool {
	return has(o.Cast_ok)
}

// gestureLine is one gesture: the page's own word for the control, and
// the fields the control carried.
func gestureLine(g adlfb.Gesture) string {
	if len(g.Fields) == 0 {
		return g.Name
	}
	var fields = make([]string, 0, len(g.Fields))
	for _, f := range g.Fields {
		fields = append(fields, f.Key+"="+f.Value)
	}
	return g.Name + ": " + strings.Join(fields, ", ")
}

// kindName is what the person means by sending the recording.
func kindName(k adlfb.Kind) string {
	return adlfb.Handle_Kind(k,
		func(struct{}) string { return "bug" },
		func(struct{}) string { return "idea" },
		func(struct{}) string { return "question" },
		func() string { return "a kind this report does not know" },
	)
}

// at writes a step's time as m:ss.mmm.
//
// The recording holds milliseconds since the start, prd section 6.5. A
// raw count reads badly past a minute — 94 312 is a number a reader
// must divide — and the three parts of m:ss.mmm line up in a column,
// so two steps compare by eye. The millisecond is kept, because the
// steps of one mount are milliseconds apart.
func at(ms uint32) string {
	return fmt.Sprintf("%d:%02d.%03d", ms/60000, ms/1000%60, ms%1000)
}

// short cuts a digest to its first characters. Two digests differ in
// the first few, and a 64-character cell makes every row long.
func short(hash string) string {
	if len(hash) <= hashMax {
		return hash
	}
	return hash[:hashMax] + "…"
}

// table lays one Markdown table out: the header, the rule, then the
// rows, each cell padded to the width of its column. A report is read
// in the raw file as often as in a viewer.
func table(b *strings.Builder, head []string, rows [][]string) {
	var width = make([]int, len(head))
	for i, h := range head {
		width[i] = len([]rune(h))
	}
	var clean = make([][]string, 0, len(rows))
	for _, row := range rows {
		var out = make([]string, len(head))
		for i := range head {
			if i < len(row) {
				out[i] = cell(row[i])
			}
			if n := len([]rune(out[i])); n > width[i] {
				width[i] = n
			}
		}
		clean = append(clean, out)
	}
	writeRow(b, head, width)
	var rule = make([]string, len(head))
	for i := range head {
		rule[i] = strings.Repeat("-", width[i])
	}
	b.WriteString("|")
	for i := range head {
		b.WriteString("-" + rule[i] + "-|")
	}
	b.WriteString("\n")
	for _, row := range clean {
		writeRow(b, row, width)
	}
	b.WriteString("\n")
}

// writeRow writes one row of a table, each cell padded to its column.
func writeRow(b *strings.Builder, row []string, width []int) {
	b.WriteString("|")
	for i, c := range row {
		b.WriteString(" " + c + strings.Repeat(" ", width[i]-len([]rune(c))) + " |")
	}
	b.WriteString("\n")
}

// cell is one value, fit for a table: one line, cut at cellMax, with
// every pipe escaped. The cut keeps the person's characters, so it
// happens before the escape.
func cell(s string) string {
	var out = strings.TrimSpace(strings.Map(oneLine, s))
	for strings.Contains(out, "  ") {
		out = strings.ReplaceAll(out, "  ", " ")
	}
	if r := []rune(out); len(r) > cellMax {
		out = strings.TrimSpace(string(r[:cellMax-1])) + "…"
	}
	return strings.ReplaceAll(out, "|", "\\|")
}

// oneLine turns a newline and a tab into a space. A table cell cannot
// wrap, so a status line of two lines is one cell of one line.
func oneLine(r rune) rune {
	switch r {
	case '\n', '\r', '\t':
		return ' '
	}
	return r
}
