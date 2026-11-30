// Package fetch writes the members of one package into a directory.
//
// **It writes no guard of its own.** Every path goes through
// [registry.CheckPath], the check `uireg serve` reads an upload with,
// and a local package goes through [registry.Unpack], the reader that
// holds the caps of docs/features/071-spike-uireg prd section 13.7. A
// fetch joins a member's name onto a directory on the person's own
// machine, so it is the caller the guards were written for: one set of
// rules, in one place, for the registry and for the CLI.
package fetch

import (
	"fmt"
	"io"
	"os"
	"path/filepath"
	"slices"

	"github.com/wxio/uireg/go/registry"
)

// Limits is the caps a local package is read with. They are the
// registry's own, for one upload cap: a package a registry would refuse
// is a package a fetch refuses too.
func Limits(maxUpload int64) registry.Limits {
	return registry.LimitsFor(maxUpload)
}

// Unpack reads one gzipped tar and writes its members into dir. It is
// [registry.Unpack], then [Write].
func Unpack(r io.Reader, lim registry.Limits, dir string) ([]string, error) {
	var (
		files map[string][]byte
		err   error
	)
	if files, err = registry.Unpack(r, lim); err != nil {
		return nil, err
	}
	return Write(dir, files)
}

// Write puts every member under dir and answers the paths it wrote,
// sorted, each relative to dir and with forward slashes.
//
// It refuses a file that is there already: a fetch that writes over a
// person's work is worse than one that stops. The directory is made
// where it is absent.
func Write(dir string, files map[string][]byte) ([]string, error) {
	var (
		written = make([]string, 0, len(files))
		members = make([]string, 0, len(files))
		full    string
		err     error
	)
	if dir == "" {
		return nil, fmt.Errorf("the fetch names no directory")
	}
	for member := range files {
		// Every path, before anything is made: a package with one bad
		// member writes no file at all.
		if err = registry.CheckPath(member); err != nil {
			return nil, err
		}
		members = append(members, member)
	}
	slices.Sort(members)
	for _, member := range members {
		full = filepath.Join(dir, filepath.FromSlash(member))
		if _, err = os.Stat(full); err == nil {
			return nil, fmt.Errorf("%s is there already, and uireg fetch writes no file over another", full)
		} else if !os.IsNotExist(err) {
			return nil, err
		}
	}
	if err = os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	for _, member := range members {
		full = filepath.Join(dir, filepath.FromSlash(member))
		if err = os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
			return nil, err
		}
		if err = os.WriteFile(full, files[member], 0o644); err != nil {
			return nil, err
		}
		written = append(written, member)
	}
	return written, nil
}
