package fetch

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/wxio/uireg/registry/server"
)

// TestWritePutsEveryMemberUnderTheDirectory is the ordinary fetch: the
// members go under the directory given, each path kept, with the nested
// directory made.
func TestWritePutsEveryMemberUnderTheDirectory(t *testing.T) {
	var (
		dir     = filepath.Join(t.TempDir(), "out")
		written []string
		data    []byte
		err     error
	)
	if written, err = Write(dir, map[string][]byte{
		"manifest.json":        []byte("{}"),
		"component.js":         []byte("export default {};"),
		"adl/ui_cust_comp.adl": []byte("module ui_cust_comp {};"),
	}); err != nil {
		t.Fatalf("Write: %v", err)
	}
	if strings.Join(written, " ") != "adl/ui_cust_comp.adl component.js manifest.json" {
		t.Errorf("Write answered %v, want the paths sorted", written)
	}
	if data, err = os.ReadFile(filepath.Join(dir, "adl", "ui_cust_comp.adl")); err != nil {
		t.Fatalf("the nested member: %v", err)
	}
	if string(data) != "module ui_cust_comp {};" {
		t.Errorf("the nested member holds %q", data)
	}
}

// TestWriteRefusesAPathThatClimbs is prd section 13.7, through the one
// guard: a fetch joins a member's name onto a directory on the person's
// own machine, so a name that climbs or is absolute writes outside it.
//
// The guard is [registry.CheckPath], the check the registry reads an
// upload with. This case is the proof that the fetch holds no second,
// weaker copy of it.
func TestWriteRefusesAPathThatClimbs(t *testing.T) {
	for _, member := range []string{
		"../escaped.js",
		"adl/../../escaped.adl",
		"/etc/passwd",
		"./component.js",
		`adl\component.js`,
		"",
	} {
		t.Run(member, func(t *testing.T) {
			var (
				dir = filepath.Join(t.TempDir(), "out")
				err error
			)
			if _, err = Write(dir, map[string][]byte{
				member: []byte("x"),
			}); err == nil {
				t.Fatalf("Write took the member %q", member)
			}
			// Nothing at all is written: a package with one bad member
			// leaves no file behind.
			if _, err = os.Stat(dir); !os.IsNotExist(err) {
				t.Errorf("Write made %s for a package it refused", dir)
			}
		})
	}
}

// TestWriteRefusesAFileThatIsThere is the rule that a fetch writes over
// nothing. A fetch that overwrites a person's work is worse than one
// that stops.
func TestWriteRefusesAFileThatIsThere(t *testing.T) {
	var (
		dir = t.TempDir()
		err error
	)
	if err = os.WriteFile(filepath.Join(dir, "component.js"), []byte("mine"), 0o644); err != nil {
		t.Fatalf("WriteFile: %v", err)
	}
	if _, err = Write(dir, map[string][]byte{
		"component.js":  []byte("theirs"),
		"manifest.json": []byte("{}"),
	}); err == nil {
		t.Fatalf("Write wrote over the file that was there")
	}
	// The second member is not written either: the check runs over every
	// path before anything is written.
	if _, err = os.Stat(filepath.Join(dir, "manifest.json")); !os.IsNotExist(err) {
		t.Errorf("Write wrote manifest.json for a fetch it refused")
	}
}

// TestUnpackIsTheRegistrysOwnReader is the second reuse: a local package
// is read with [registry.Unpack], so the caps and the refusals of prd
// section 13.7 are the registry's own.
func TestUnpackIsTheRegistrysOwnReader(t *testing.T) {
	var (
		dir     = filepath.Join(t.TempDir(), "out")
		written []string
		err     error
	)
	if written, err = Unpack(
		bytes.NewReader(tarball(t, map[string][]byte{
			"manifest.json": []byte("{}"),
			"component.js":  []byte("export default {};"),
		})),
		Limits(server.DefaultMaxUpload),
		dir,
	); err != nil {
		t.Fatalf("Unpack: %v", err)
	}
	if len(written) != 2 {
		t.Errorf("Unpack wrote %v", written)
	}
	// A member that climbs is refused by the reader, before the write.
	if _, err = Unpack(
		bytes.NewReader(tarball(t, map[string][]byte{
			"../escaped.js": []byte("x"),
		})),
		Limits(server.DefaultMaxUpload),
		filepath.Join(t.TempDir(), "out"),
	); err == nil {
		t.Errorf("Unpack took a member that climbs out of the package")
	}
}

// tarball writes one gzipped tar of the members given.
func tarball(t *testing.T, members map[string][]byte) []byte {
	t.Helper()
	var (
		buf bytes.Buffer
		gz  = gzip.NewWriter(&buf)
		tw  = tar.NewWriter(gz)
		err error
	)
	for name, data := range members {
		if err = tw.WriteHeader(&tar.Header{
			Name:     name,
			Typeflag: tar.TypeReg,
			Mode:     0o644,
			Size:     int64(len(data)),
		}); err != nil {
			t.Fatalf("WriteHeader %s: %v", name, err)
		}
		if _, err = tw.Write(data); err != nil {
			t.Fatalf("Write %s: %v", name, err)
		}
	}
	if err = tw.Close(); err != nil {
		t.Fatalf("closing the tar: %v", err)
	}
	if err = gz.Close(); err != nil {
		t.Fatalf("closing the gzip: %v", err)
	}
	return buf.Bytes()
}
