// Package scaffold writes the directory of `uireg new`: a component
// that builds, tests and publishes with no further setup.
// docs/features/071-spike-uireg prd section 8 lists every file, and
// this package is the one copy of them, as text/template sources in an
// embed.FS.
//
// # Three files carry a rule a person must not undo
//
// The generator writes these three rather than the person, because each
// is easy to get wrong and the fault appears late:
//
//   - package.json puts solid-js in peerDependencies and in
//     devDependencies, and never in dependencies. A component that
//     carries its own Solid puts a second copy on the page, and the
//     production build does not warn.
//   - vite.config.ts marks the shared names external, sets build.lib
//     with one entry, and sets inlineDynamicImports. A relative
//     specifier inside a blob module does not resolve, so a published
//     bundle is one file.
//   - AGENTS.md says both of the above in words, so an agent that edits
//     the directory later does not undo them.
//
// # The directory stands alone
//
// A generated directory carries its own pnpm-workspace.yaml, so it is
// a workspace root of its own and is not pulled into the workspace of
// whatever repository it sits in.
package scaffold

import (
	"bytes"
	"embed"
	"encoding/json"
	"fmt"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strings"
	"text/template"
	"unicode"

	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/keys"
	"github.com/wxio/uireg/registry"
)

// templates holds every source of prd section 8. `all:` is needed
// because two of them, .envrc.tmpl and .gitignore.tmpl, start with a
// dot, and the plain form of the directive drops such a file.
//
//go:embed all:templates
var templates embed.FS

const (
	// DefaultAPI is the host contract's major a new component is written
	// against, prd section 3.3. The loader refuses a component whose api
	// is not the one the page implements.
	DefaultAPI = "1"

	// DefaultVersion is the version of the first publish. A version is
	// published once, so the next publish raises it.
	DefaultVersion = "1.0.0"

	// SolidRange is the solid-js the page is on, prd section 11.1. It is
	// the peer the component declares and the dev dependency it builds
	// against, and both are the same range: the page's copy is the one
	// that runs.
	SolidRange = "^1.9.17"

	// DefaultHostPackage is the host page's import map key a generated
	// component imports its types from, when no flag names another.
	//
	// **It is a placeholder, and that is the point.** The specifier is
	// the host page's own, and each host has a different one. A
	// component never installs the package: the page's import map
	// answers it at run time, and the build marks it external. So the
	// name belongs to the host and not to this repository, and a
	// generator that wrote one host's name would write it into every
	// other host's component.
	DefaultHostPackage = "@host/adl-ui"

	// EnvHostPackage is the variable that names the host package when
	// --host-package is absent. `uireg serve` and `uireg new` read the
	// same variable, so a shell that serves a registry scaffolds
	// against the same page.
	EnvHostPackage = "UIREG_HOST_PACKAGE"
)

// Params is what a template reads. NewParams derives every field from
// the three the command takes, so a template never computes a name.
type Params struct {
	// Name is the component's name, as "ui_cust_comp.Geoloc". It is the
	// directory under c/ in the store, prd section 3.2.
	Name string
	// Dir is the last part of the directory the files are written to.
	// The README and the package name read it.
	Dir string
	// Package is Name as an npm name: lower case, with each dot a dash.
	Package string
	// Version is the version of the first publish.
	Version string
	// Summary is one line about the component, for the manifest.
	Summary string
	// API is the host contract's major, as a string.
	API string
	// Renders is the types the component draws, matched by
	// CustomRegistry.byType.
	Renders []uireg.TypeName
	// Keys is the common.ui.CustomRenderer values it answers to,
	// matched by CustomRegistry.byAnnotation. It always holds one.
	Keys []string
	// AdlModule is the module the sample type is declared in, taken from
	// the first entry of Renders.
	AdlModule string
	// AdlPath is where the sample ADL is written, as
	// "adl/ui_cust_comp.adl". A dotted module name makes a directory per
	// part, which is the ADL convention.
	AdlPath string
	// Type is the first entry of Renders, by name alone. The sample
	// draws it.
	Type string
	// Solid is the solid-js range, as SolidRange.
	Solid string
	// HostPackage is the host page's import map key the component
	// imports its types from, as DefaultHostPackage. The component
	// never installs it: the page answers it at run time.
	HostPackage string
}

// NewParams derives the whole of Params from the command's four
// values. An empty renders defaults to the component's own name, an
// empty api to DefaultAPI, and an empty hostPackage to
// DefaultHostPackage, prd section 8.
//
// The name of the renders type is split at its **last** dot: every part
// before it is the ADL module, which holds dots of its own. So
// `ui_cust_comp.Geoloc.leaflet` defaults to the type
// `ui_cust_comp.Geoloc.leaflet`, which is rarely what a second
// implementation wants; such a component gives --renders.
func NewParams(name, renders, api, hostPackage string) (Params, error) {
	var (
		p     Params
		first uireg.TypeName
		list  []uireg.TypeName
		err   error
	)
	if err = registry.CheckName(name); err != nil {
		return p, err
	}
	if renders == "" {
		renders = name
	}
	if list, err = parseRenders(renders); err != nil {
		return p, err
	}
	if api == "" {
		api = DefaultAPI
	}
	if hostPackage == "" {
		hostPackage = DefaultHostPackage
	}
	first = list[0]
	p = Params{
		Name:      name,
		Dir:       DefaultDir(name),
		Package:   strings.ToLower(strings.ReplaceAll(name, ".", "-")),
		Version:   DefaultVersion,
		Summary:   fmt.Sprintf("A custom editor for %s", keys.FormatTypeName(first)),
		API:       api,
		Renders:   list,
		Keys:      []string{lowerFirst(first.Name)},
		AdlModule: first.ModuleName,
		AdlPath:   "adl/" + strings.ReplaceAll(first.ModuleName, ".", "/") + ".adl",
		Type:      first.Name,
		Solid:     SolidRange,

		HostPackage: hostPackage,
	}
	return p, nil
}

// DefaultDir is the directory `uireg new` writes to when --dir is
// absent: the last part of the name, lower-cased, prd section 8.
func DefaultDir(name string) string {
	var parts = strings.Split(name, ".")
	return strings.ToLower(parts[len(parts)-1])
}

// parseRenders reads one or more scoped names, separated by commas.
// One name is the ordinary case; a component that draws two types
// writes both.
func parseRenders(s string) ([]uireg.TypeName, error) {
	var (
		list []uireg.TypeName
		t    uireg.TypeName
		err  error
	)
	for _, part := range strings.Split(s, ",") {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		if t, err = keys.ParseTypeName(part); err != nil {
			return nil, fmt.Errorf("--renders: %w", err)
		}
		list = append(list, t)
	}
	if len(list) == 0 {
		return nil, fmt.Errorf("--renders holds no type")
	}
	return list, nil
}

// Write renders every template into dir and answers the paths it wrote,
// sorted, each relative to dir and with forward slashes.
//
// It refuses a directory that exists and is not empty: a scaffold that
// overwrites a person's work is worse than one that stops. A directory
// that is absent is made.
func Write(dir string, p Params) ([]string, error) {
	var (
		entries []fs.DirEntry
		written []string
		err     error
	)
	if entries, err = os.ReadDir(dir); err == nil && len(entries) > 0 {
		return nil, fmt.Errorf("the directory %s is not empty, and uireg new writes no file over another", dir)
	}
	if err != nil && !os.IsNotExist(err) {
		return nil, fmt.Errorf("reading %s: %w", dir, err)
	}
	if err = os.MkdirAll(dir, 0o755); err != nil {
		return nil, fmt.Errorf("making %s: %w", dir, err)
	}
	if err = fs.WalkDir(templates, "templates", func(name string, d fs.DirEntry, walkErr error) error {
		var (
			out string
			err error
		)
		if walkErr != nil {
			return walkErr
		}
		if d.IsDir() || !strings.HasSuffix(name, ".tmpl") {
			return nil
		}
		if out, err = outputPath(name, p); err != nil {
			return err
		}
		if err = render(dir, name, out, p); err != nil {
			return err
		}
		written = append(written, out)
		return nil
	}); err != nil {
		return nil, err
	}
	slices.Sort(written)
	return written, nil
}

// sampleMembers maps each template of the editable four to the member
// it renders. The IDE's blank door serves exactly these (010 plan
// phase 3): the set a person edits in the builder, with the
// load-bearing files — package.json, vite.config.ts and the rest —
// left to the build. The adl template's output path is Params.AdlPath,
// which outputPath answers.
var sampleMembers = []string{
	"templates/src/index.tsx.tmpl",
	"templates/src/component.module.css.tmpl",
	"templates/adl/module.adl.tmpl",
	"templates/uireg.json.tmpl",
}

// Sample renders the editable four into memory: the source, its
// styles, the sample ADL and the manifest, keyed by the path each
// would be written to. It is the blank door's one source of truth —
// the same templates `uireg new` writes, rendered by the same code.
func Sample(p Params) (map[string]string, error) {
	var (
		out  = map[string]string{}
		name string
		text []byte
		err  error
	)
	for _, tmpl := range sampleMembers {
		if name, err = outputPath(tmpl, p); err != nil {
			return nil, err
		}
		if text, err = renderBytes(tmpl, p); err != nil {
			return nil, err
		}
		out[name] = string(text)
	}
	return out, nil
}

// rulesTemplate is the scaffold's AGENTS.md: the rules a component
// must not break, in words an agent reads.
const rulesTemplate = "templates/AGENTS.md.tmpl"

// Rules renders the scaffold's AGENTS.md into memory. The agent
// surface serves it (003 section 2), so every agent reads the same
// rules the generated directory carries, rendered by the same code.
func Rules(p Params) (string, error) {
	var (
		text []byte
		err  error
	)
	if text, err = renderBytes(rulesTemplate, p); err != nil {
		return "", err
	}
	return string(text), nil
}

// outputPath maps a template to the file it writes. Every name is the
// file's own, with `.tmpl` taken off; the one exception is the sample
// ADL, whose path holds the module's name and is in Params.
func outputPath(name string, p Params) (string, error) {
	var out = strings.TrimSuffix(strings.TrimPrefix(name, "templates/"), ".tmpl")
	if out == "adl/module.adl" {
		return p.AdlPath, nil
	}
	if out == "" {
		return "", fmt.Errorf("the template %q names no file", name)
	}
	return out, nil
}

// render writes one file, through renderBytes.
func render(dir, name, out string, p Params) error {
	var (
		text []byte
		full = filepath.Join(dir, filepath.FromSlash(out))
		err  error
	)
	if text, err = renderBytes(name, p); err != nil {
		return err
	}
	if err = os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
		return fmt.Errorf("making the directory of %s: %w", out, err)
	}
	if err = os.WriteFile(full, text, 0o644); err != nil {
		return fmt.Errorf("writing %s: %w", out, err)
	}
	return nil
}

// renderBytes renders one template. The text is read with
// text/template, so a template that names a field Params does not hold
// is an error here and not an empty string in the generated file.
func renderBytes(name string, p Params) ([]byte, error) {
	var (
		tmpl *template.Template
		src  []byte
		buf  bytes.Buffer
		err  error
	)
	if src, err = templates.ReadFile(name); err != nil {
		return nil, fmt.Errorf("reading the template %s: %w", name, err)
	}
	tmpl = template.New(path.Base(name)).Funcs(funcs).Option("missingkey=error")
	if tmpl, err = tmpl.Parse(string(src)); err != nil {
		return nil, fmt.Errorf("parsing the template %s: %w", name, err)
	}
	if err = tmpl.Execute(&buf, p); err != nil {
		return nil, fmt.Errorf("rendering the template %s: %w", name, err)
	}
	return buf.Bytes(), nil
}

// funcs is what a template may call. `json` writes a value as JSON, so
// a generated package.json or uireg.json is valid whatever the name
// holds; `lowerFirst` writes an ADL declaration as a JavaScript name.
var funcs = template.FuncMap{
	"json":       toJSON,
	"quote":      quote,
	"lowerFirst": lowerFirst,
}

// quote writes a string as a single-quoted JavaScript literal, which is
// the quote every generated .ts and .tsx file uses. A JSON file takes
// `json` instead.
func quote(s string) (string, error) {
	var (
		b   []byte
		err error
	)
	if b, err = json.Marshal(s); err != nil {
		return "", err
	}
	// json wrote a double-quoted literal with every escape it needed.
	// A single-quoted literal needs the opposite pair escaped.
	s = string(b[1 : len(b)-1])
	s = strings.ReplaceAll(s, `\"`, `"`)
	s = strings.ReplaceAll(s, `'`, `\'`)
	return "'" + s + "'", nil
}

// toJSON writes one value as compact JSON. A string takes its quotes
// and its escapes from encoding/json, so a template writes
// `{{ json .Name }}` and never a quote of its own.
func toJSON(v any) (string, error) {
	var (
		b   []byte
		err error
	)
	if b, err = json.Marshal(v); err != nil {
		return "", err
	}
	return string(b), nil
}

// lowerFirst lowers the first rune. `Geoloc` becomes `geoloc`, which is
// the CustomRenderer key a sample component answers to.
func lowerFirst(s string) string {
	var r = []rune(s)
	if len(r) == 0 {
		return s
	}
	r[0] = unicode.ToLower(r[0])
	return string(r)
}
