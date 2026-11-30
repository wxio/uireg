// Package pack builds one package from a component's directory: the
// gzipped tar of docs/features/071-spike-uireg prd section 3.1, from the
// `uireg.json` of its section 8 and the `dist/` a build wrote.
//
// It reads four kinds of file and writes one:
//
//	uireg.json        -> the Manifest, less the file references
//	dist/component.js -> the member "component.js"
//	dist/component.css-> the member "component.css", when the build wrote one
//	adl/**.adl        -> one member each, under "adl/"
//
// `manifest.json` is written here, not by hand: every file reference in
// it — the path, the hash and the size — is read off the bytes that go
// in the same package, so a manifest cannot disagree with its members.
// The hash is [registry.HashBytes], the one the registry checks a member
// by.
//
// # The package is the same bytes twice
//
// [Package.Tar] writes its members in name order, with one mode and no
// modification time, so two packs of one directory give one byte string.
// A republish of unchanged bytes is then visibly a republish.
package pack

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"encoding/json"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/adl-lang/adl-go/adl/gojson"
	"github.com/adl-lang/adl-go/adl/sys/types"

	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry"
)

const (
	// ConfigFile is the file `uireg pack` reads a component's own
	// description from, prd section 8.
	ConfigFile = "uireg.json"
	// DistDir is the directory the build writes, and the one pack reads
	// the module and the styles out of.
	DistDir = "dist"
	// AdlDir is the directory the component's ADL is in. Every `.adl`
	// under it is a member, and its path inside the package keeps the
	// `adl/` prefix: a dotted ADL module makes a directory per part, so a
	// flattened name would collide.
	AdlDir = "adl"
	// ManifestMember is the member that holds the Manifest, prd section
	// 3.1. The registry takes it as a value and the rest as bytes.
	ManifestMember = "manifest.json"
	// ModuleMember is the one ES module of a component, prd section 3.1.
	// A package without it is refused: there is nothing to run.
	ModuleMember = "component.js"
	// StylesMember is the optional stylesheet the host adds to the
	// document.
	StylesMember = "component.css"
)

// Config is what `uireg.json` holds: the Manifest of prd section 5.1,
// less the file references, which pack reads off the bytes.
//
// The fields are the Manifest's own names, so the file reads as the
// manifest it becomes. A key the struct does not name — the `"//"` note
// the scaffold writes — is stepped over.
type Config struct {
	Name    string           `json:"name"`
	Version string           `json:"version"`
	Summary string           `json:"summary"`
	API     string           `json:"api"`
	Renders []uireg.TypeName `json:"renders"`
	Keys    []string         `json:"keys"`
	Peers   []string         `json:"peers"`
}

// Package is one built package: the manifest, and the bytes of every
// member, `manifest.json` included.
type Package struct {
	// Manifest is what the registry stores and the page reads.
	Manifest uireg.Manifest
	// Files maps a member's path to its bytes. It holds manifest.json
	// too, so the map is the package and [Package.Tar] adds nothing.
	Files map[string][]byte
}

// ReadConfig reads one `uireg.json`.
func ReadConfig(dir string) (Config, error) {
	var (
		cfg  Config
		file = filepath.Join(dir, ConfigFile)
		data []byte
		err  error
	)
	if data, err = os.ReadFile(file); err != nil {
		return cfg, fmt.Errorf("reading %s: %w", file, err)
	}
	if err = json.Unmarshal(data, &cfg); err != nil {
		return cfg, fmt.Errorf("%s: %w", file, err)
	}
	return cfg, nil
}

// Build reads a component's directory and answers the package of it.
//
// It refuses a name, a version or a member the registry would refuse, so
// a mistake is reported here and not by a 400 from a publish.
func Build(dir string) (Package, error) {
	var (
		out  Package
		cfg  Config
		js   []byte
		css  []byte
		adl  []string
		data []byte
		err  error
	)
	if cfg, err = ReadConfig(dir); err != nil {
		return out, err
	}
	if err = CheckConfig(cfg); err != nil {
		return out, err
	}
	out.Files = map[string][]byte{}
	if js, err = os.ReadFile(filepath.Join(dir, DistDir, ModuleMember)); err != nil {
		return out, fmt.Errorf(
			"reading %s: %w; run the build before the pack",
			filepath.Join(dir, DistDir, ModuleMember), err,
		)
	}
	out.Files[ModuleMember] = js
	out.Manifest.Name = cfg.Name
	out.Manifest.Version = cfg.Version
	out.Manifest.Summary = cfg.Summary
	out.Manifest.Api = cfg.API
	out.Manifest.Renders = cfg.Renders
	out.Manifest.Keys = cfg.Keys
	out.Manifest.Peers = cfg.Peers
	out.Manifest.JsModule = fileRef(ModuleMember, js)
	out.Manifest.Styles = types.Make_Maybe_nothing[uireg.FileRef]()
	out.Manifest.Adl = []uireg.FileRef{}
	// A build that wrote no stylesheet is the ordinary case for a
	// component that draws with no CSS, so an absent file is not an
	// error.
	if css, err = os.ReadFile(filepath.Join(dir, DistDir, StylesMember)); err == nil {
		out.Files[StylesMember] = css
		out.Manifest.Styles = types.Make_Maybe_just(fileRef(StylesMember, css))
	} else if !os.IsNotExist(err) {
		return out, err
	}
	if adl, err = adlMembers(dir); err != nil {
		return out, err
	}
	for _, member := range adl {
		if data, err = os.ReadFile(filepath.Join(dir, filepath.FromSlash(member))); err != nil {
			return out, err
		}
		out.Files[member] = data
		out.Manifest.Adl = append(out.Manifest.Adl, fileRef(member, data))
	}
	// The same guard the registry's unpack holds, over every path this
	// manifest names, prd section 13.7. A path that would not unpack is
	// refused where it is made.
	for member := range out.Files {
		if err = registry.CheckPath(member); err != nil {
			return out, err
		}
	}
	if data, err = manifestBytes(out.Manifest); err != nil {
		return out, err
	}
	out.Files[ManifestMember] = data
	return out, nil
}

// CheckConfig refuses a uireg.json the registry would refuse. The name
// and the version go through the store's own checks, so `uireg pack`
// and `uireg serve` agree about both. The IDE service's checks route
// runs it apart from a build, so an agent reads the refusal before the
// release door does.
func CheckConfig(cfg Config) error {
	var err error
	if err = registry.CheckName(cfg.Name); err != nil {
		return fmt.Errorf("%s: %w", ConfigFile, err)
	}
	if err = registry.CheckVersion(cfg.Version); err != nil {
		return fmt.Errorf("%s: %w", ConfigFile, err)
	}
	if cfg.API == "" {
		return fmt.Errorf(
			"%s names no api; it is the host contract's major, as \"1\"",
			ConfigFile,
		)
	}
	if len(cfg.Renders) == 0 {
		return fmt.Errorf(
			"%s names no renders; a component that draws no type is never resolved",
			ConfigFile,
		)
	}
	for _, t := range cfg.Renders {
		if t.ModuleName == "" || t.Name == "" {
			return fmt.Errorf(
				"%s has a renders entry with an empty part: %+v",
				ConfigFile, t,
			)
		}
	}
	return nil
}

// adlMembers is every `.adl` under the component's adl/, as a member
// path with forward slashes, sorted. A component with no ADL is legal:
// the registry compiles none of it, prd section 3.4, and a component
// that draws a type declared elsewhere carries none.
func adlMembers(dir string) ([]string, error) {
	var (
		out  []string
		root = filepath.Join(dir, AdlDir)
		err  error
	)
	if _, err = os.Stat(root); os.IsNotExist(err) {
		return nil, nil
	}
	if err = filepath.WalkDir(root, func(name string, d fs.DirEntry, walkErr error) error {
		var rel string
		if walkErr != nil {
			return walkErr
		}
		if d.IsDir() || !strings.HasSuffix(name, ".adl") {
			return nil
		}
		if rel, err = filepath.Rel(dir, name); err != nil {
			return err
		}
		out = append(out, filepath.ToSlash(rel))
		return nil
	}); err != nil {
		return nil, err
	}
	slices.Sort(out)
	return out, nil
}

// fileRef is one member's line in the manifest: its path, the hash the
// registry checks it by, and its size.
func fileRef(member string, data []byte) uireg.FileRef {
	return uireg.MakeAll_FileRef(
		member,
		registry.HashBytes(data),
		uint64(len(data)),
	)
}

// manifestBytes writes the manifest as the ADL JSON of prd section 5.1,
// indented. The layout is for the person who unpacks a package by hand;
// the registry reads the value and not the lines.
func manifestBytes(m uireg.Manifest) ([]byte, error) {
	var (
		data []byte
		out  bytes.Buffer
		err  error
	)
	if data, err = gojson.Marshal(&m, uireg.Encode_Manifest); err != nil {
		return nil, err
	}
	if err = json.Indent(&out, data, "", "  "); err != nil {
		return nil, err
	}
	out.WriteByte('\n')
	return out.Bytes(), nil
}

// Members is every member's path, sorted. It is the order [Package.Tar]
// writes, and the order a command prints.
func (p Package) Members() []string {
	var out = make([]string, 0, len(p.Files))
	for name := range p.Files {
		out = append(out, name)
	}
	slices.Sort(out)
	return out
}

// Tar is the gzipped tar of prd section 3.1.
//
// The members are in name order, each with mode 0644 and no
// modification time, so one directory packs to one byte string however
// the files were read. A directory member is not written: the paths
// carry their own, and Unpack steps over a directory anyway.
func (p Package) Tar() ([]byte, error) {
	var (
		buf bytes.Buffer
		gz  *gzip.Writer
		tw  *tar.Writer
		err error
	)
	if gz, err = gzip.NewWriterLevel(&buf, gzip.BestCompression); err != nil {
		return nil, err
	}
	tw = tar.NewWriter(gz)
	for _, name := range p.Members() {
		if err = tw.WriteHeader(&tar.Header{
			Name:     name,
			Typeflag: tar.TypeReg,
			Mode:     0o644,
			Size:     int64(len(p.Files[name])),
			Format:   tar.FormatUSTAR,
		}); err != nil {
			return nil, err
		}
		if _, err = tw.Write(p.Files[name]); err != nil {
			return nil, err
		}
	}
	if err = tw.Close(); err != nil {
		return nil, err
	}
	if err = gz.Close(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

// OutName is the file a pack writes when `--out` is absent:
// `<name>-<version>.tgz`, beside the component. The scaffold's
// .gitignore holds `*.tgz`, so the file does not reach a repository.
func OutName(m uireg.Manifest) string {
	return m.Name + "-" + m.Version + ".tgz"
}

// ManifestOf reads a package's manifest.json back out of its members. A
// fetch holds the bytes and wants the value, and the one decoder is the
// generated one.
func ManifestOf(files map[string][]byte) (uireg.Manifest, error) {
	var (
		m    uireg.Manifest
		data []byte
		ok   bool
		err  error
	)
	if data, ok = files[ManifestMember]; !ok {
		return m, fmt.Errorf("the package holds no %s", ManifestMember)
	}
	if err = gojson.Unmarshal(data, &m, uireg.Decode_Manifest); err != nil {
		return m, fmt.Errorf("%s is not a Manifest: %w", ManifestMember, err)
	}
	return m, nil
}
