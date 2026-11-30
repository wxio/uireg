// POST /v1/build: esbuild, as a Go library, over a virtual file set —
// docs/features/001-embed-coding-harness/prd.md section 3. The request
// carries the set and an entry; the answer carries the built members
// (component.js, and component.css where a stylesheet is imported)
// with their hashes, or a structured error list.
//
// **The route bundles; it does not transform Solid JSX.** 001 section
// 3.2's order to try settled on its first rung: the page runs
// `@babel/standalone` plus `babel-preset-solid` (web/ide/src/
// transform.ts), and sends the transformed JavaScript here. A .tsx or
// .jsx member is refused by name, because esbuild's own JSX transform
// is not Solid's and the broken output would fail only at run time.
//
// The output meets the published-unit rules the example's
// vite.config.ts states: one ES module, the shared names bare
// (external), every asset a data URL, the stylesheet apart. The error
// shape — file, line, column, message; both counts 1-based — is one
// shape for the editor's squiggles and for the agent of feature 003.
package idecmd

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"path"
	"sort"
	"strings"

	"github.com/evanw/esbuild/pkg/api"
)

// buildPath is the route of 001 section 3.1.
const buildPath = "/v1/build"

// buildMaxBytes bounds one request's body. The virtual file set is a
// component's editable sources, so a megabyte is already generous;
// eight refuses nothing a component needs.
const buildMaxBytes = 8 << 20

// vfsNamespace is the esbuild namespace every member of the virtual
// file set resolves into. esbuild prefixes it onto a member's name in
// a message, and the error mapping strips it off again.
const vfsNamespace = "vfs"

// sharedNames are the bare specifiers the bundle must not swallow, as
// the example's vite.config.ts lists them. The three Solid entries are
// the page's one runtime, answered by its import map. The two
// `@host/adl-ui` entries are the same safety net the example carries:
// a component imports that package for types only, the page's
// transform erases a type import, so the external never fires — and a
// value import stays bare instead of bundling a second ADL runtime.
var sharedNames = map[string]bool{
	"solid-js":           true,
	"solid-js/web":       true,
	"solid-js/store":     true,
	"@host/adl-ui/model": true,
	"@host/adl-ui/solid": true,
}

// buildRequest is the route's body: the virtual file set of 001
// section 5, by then transformed, and the member the bundle starts at.
type buildRequest struct {
	// Entry is the member the bundle starts at, as "src/index.js".
	Entry string `json:"entry"`
	// Files is the set: a clean slash path to its text.
	Files map[string]string `json:"files"`
}

// buildError is one defect, located: the shape 001's question 3 asks
// for, for the squiggles and for 003's agent alike. Line and Column
// both count from 1. A defect with no place carries zeros.
type buildError struct {
	File    string `json:"file"`
	Line    int    `json:"line"`
	Column  int    `json:"column"`
	Message string `json:"message"`
}

// buildResponse is the route's answer: the built members with their
// SHA-256 hashes, or the error list. Exactly one of the two is set,
// and the status is 200 either way — a compile error is the route
// doing its job, not the route failing.
type buildResponse struct {
	JS      string       `json:"js,omitempty"`
	JSHash  string       `json:"jsHash,omitempty"`
	CSS     string       `json:"css,omitempty"`
	CSSHash string       `json:"cssHash,omitempty"`
	Errors  []buildError `json:"errors,omitempty"`
}

// serveBuild answers POST /v1/build. A body that is not the request
// shape is a 400 with one plain sentence — the caller's defect, not
// the file set's. Everything the set itself gets wrong is a 200 with
// the error list.
func (s *site) serveBuild(w http.ResponseWriter, r *http.Request) {
	var (
		req  buildRequest
		res  buildResponse
		data []byte
		ok   bool
		err  error
	)
	if ok = s.readBuildRequest(w, r, &req); !ok {
		return
	}
	res = buildFileSet(req)
	if data, err = json.Marshal(res); err != nil {
		s.fail(w, r, http.StatusInternalServerError, err)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(data)
}

// readBuildRequest reads and checks one build request. It answers
// false where the body is not the shape, after writing the 400: the
// caller's defect, not the file set's. The draft build route shares
// it, so the two builds refuse one way.
func (s *site) readBuildRequest(w http.ResponseWriter, r *http.Request, req *buildRequest) bool {
	var (
		body []byte
		err  error
	)
	r.Body = http.MaxBytesReader(w, r.Body, buildMaxBytes)
	if body, err = io.ReadAll(r.Body); err != nil {
		s.fail(w, r, http.StatusBadRequest, fmt.Errorf("reading the body: %w", err))
		return false
	}
	if err = json.Unmarshal(body, req); err != nil {
		s.fail(w, r, http.StatusBadRequest, fmt.Errorf("the body is not a build request: %w", err))
		return false
	}
	if len(req.Files) == 0 {
		s.fail(w, r, http.StatusBadRequest, fmt.Errorf("the file set is empty"))
		return false
	}
	if req.Entry == "" {
		s.fail(w, r, http.StatusBadRequest, fmt.Errorf("the request names no entry"))
		return false
	}
	if _, err = lookupMember(req.Files, req.Entry); err != nil {
		s.fail(w, r, http.StatusBadRequest, fmt.Errorf("the entry %q is not in the file set", req.Entry))
		return false
	}
	return true
}

// buildFileSet bundles one virtual file set. esbuild is deterministic
// over the same input and the same options, so the same set answers
// the same bytes — 001's question 1, proven in the tests beside this
// file.
func buildFileSet(req buildRequest) buildResponse {
	var (
		result = api.Build(api.BuildOptions{
			EntryPoints: []string{req.Entry},
			Bundle:      true,
			Write:       false,
			Outdir:      "dist",
			// One entry, so the two outputs are component.js and
			// component.css — the member names the registry publishes.
			EntryNames: "component",
			Format:     api.FormatESModule,
			Target:     api.ESNext,
			Platform:   api.PlatformBrowser,
			// UTF-8, so a glyph in a source survives as itself. The
			// escape form would be deterministic too; this one is
			// readable.
			Charset: api.CharsetUTF8,
			Plugins: []api.Plugin{
				vfsPlugin(req.Files),
			},
		})
		res buildResponse
	)
	if len(result.Errors) > 0 {
		res.Errors = mapMessages(result.Errors)
		return res
	}
	for _, out := range result.OutputFiles {
		switch path.Base(out.Path) {
		case "component.js":
			res.JS = string(out.Contents)
			res.JSHash = hashBytes(out.Contents)
		case "component.css":
			res.CSS = string(out.Contents)
			res.CSSHash = hashBytes(out.Contents)
		}
	}
	if res.JS == "" {
		// A bundle with no JS output is not a thing esbuild answers;
		// name it rather than answer an empty success.
		res.Errors = []buildError{
			{
				Message: "the build emitted no component.js",
			},
		}
	}
	return res
}

// vfsPlugin resolves and loads every member from the request's map.
// Nothing here touches the disk: a path resolves inside the set or it
// is an error, and a bare specifier is one of the shared names or it
// is an error.
func vfsPlugin(files map[string]string) api.Plugin {
	return api.Plugin{
		Name: "vfs",
		Setup: func(build api.PluginBuild) {
			build.OnResolve(api.OnResolveOptions{
				Filter: `.*`,
			}, func(args api.OnResolveArgs) (api.OnResolveResult, error) {
				return resolveMember(files, args)
			})
			build.OnLoad(api.OnLoadOptions{
				Filter:    `.*`,
				Namespace: vfsNamespace,
			}, func(args api.OnLoadArgs) (api.OnLoadResult, error) {
				return loadMember(files, args.Path)
			})
		},
	}
}

// resolveMember answers one import. The entry and every relative
// specifier resolve inside the set; a bare specifier is shared, or it
// is named in the error with what would have carried it.
func resolveMember(files map[string]string, args api.OnResolveArgs) (api.OnResolveResult, error) {
	var (
		name string
		err  error
	)
	if args.Kind == api.ResolveEntryPoint {
		if name, err = lookupMember(files, args.Path); err != nil {
			return api.OnResolveResult{}, err
		}
		return api.OnResolveResult{
			Path:      name,
			Namespace: vfsNamespace,
		}, nil
	}
	if strings.HasPrefix(args.Path, ".") || strings.HasPrefix(args.Path, "/") {
		if name, err = lookupMember(files, path.Join(path.Dir(args.Importer), args.Path)); err != nil {
			return api.OnResolveResult{}, err
		}
		return api.OnResolveResult{
			Path:      name,
			Namespace: vfsNamespace,
		}, nil
	}
	if sharedNames[args.Path] {
		return api.OnResolveResult{
			Path:     args.Path,
			External: true,
		}, nil
	}
	return api.OnResolveResult{}, fmt.Errorf(
		"%q is not a member of the file set and not a shared name; the bundle may import %s",
		args.Path, strings.Join(sharedNamesSorted(), ", "),
	)
}

// lookupMember finds one member by its clean path, then with .js and
// .ts appended, as a bundler does for an extensionless specifier.
func lookupMember(files map[string]string, name string) (string, error) {
	var clean = path.Clean(strings.TrimPrefix(name, "/"))
	for _, candidate := range []string{clean, clean + ".js", clean + ".ts"} {
		if _, ok := files[candidate]; ok {
			return candidate, nil
		}
	}
	return "", fmt.Errorf("%q is not a member of the file set", clean)
}

// loadMember answers one member's text with the loader its extension
// names. A .tsx or .jsx member is refused: esbuild's JSX is not
// Solid's, and the page's transform runs before this route (001
// section 3.2).
func loadMember(files map[string]string, name string) (api.OnLoadResult, error) {
	var (
		text, ok = files[name]
		loader   api.Loader
	)
	if !ok {
		return api.OnLoadResult{}, fmt.Errorf("%q is not a member of the file set", name)
	}
	switch {
	case strings.HasSuffix(name, ".tsx"), strings.HasSuffix(name, ".jsx"):
		return api.OnLoadResult{}, fmt.Errorf(
			"%q reached the build untransformed; the page's Solid transform turns it to .js before the build (001 section 3.2)",
			name,
		)
	case strings.HasSuffix(name, ".module.css"):
		loader = api.LoaderLocalCSS
	case strings.HasSuffix(name, ".css"):
		loader = api.LoaderCSS
	case strings.HasSuffix(name, ".json"):
		loader = api.LoaderJSON
	case strings.HasSuffix(name, ".js"), strings.HasSuffix(name, ".mjs"):
		loader = api.LoaderJS
	case strings.HasSuffix(name, ".ts"):
		loader = api.LoaderTS
	case hasAssetSuffix(name):
		// Rule 3 of the example's vite.config.ts: every asset is a
		// data URL, so the one-file bundle carries it whole.
		loader = api.LoaderDataURL
	default:
		return api.OnLoadResult{}, fmt.Errorf("%q has no loader here; the set carries source, styles, JSON and assets", name)
	}
	return api.OnLoadResult{
		Contents: &text,
		Loader:   loader,
	}, nil
}

// assetSuffixes are the extensions loaded as data URLs.
var assetSuffixes = []string{".svg", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".woff", ".woff2"}

// hasAssetSuffix says a member is an asset, by its extension.
func hasAssetSuffix(name string) bool {
	for _, suffix := range assetSuffixes {
		if strings.HasSuffix(name, suffix) {
			return true
		}
	}
	return false
}

// mapMessages turns esbuild's messages into the one error shape.
// esbuild's column counts from 0 and its line from 1; the shape counts
// both from 1. A message with no location keeps zeros, which the
// editor shows unanchored.
func mapMessages(messages []api.Message) []buildError {
	var errs = make([]buildError, 0, len(messages))
	for _, m := range messages {
		var e = buildError{
			Message: m.Text,
		}
		if m.Location != nil {
			e.File = strings.TrimPrefix(m.Location.File, vfsNamespace+":")
			e.Line = m.Location.Line
			e.Column = m.Location.Column + 1
		}
		errs = append(errs, e)
	}
	return errs
}

// hashBytes is one member's SHA-256, hex, as the registry names a
// member's hash.
func hashBytes(data []byte) string {
	var sum = sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

// sharedNamesSorted is the shared set as one stable list, for the
// error that names it.
func sharedNamesSorted() []string {
	var names = make([]string, 0, len(sharedNames))
	for name := range sharedNames {
		names = append(names, name)
	}
	sort.Strings(names)
	return names
}
