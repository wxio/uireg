package main

import (
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

// cliPackages is each CLI package, as a directory relative to this
// one. The list is explicit on purpose: a new subcommand package must
// add its directory here, so the audit reads it from its first day.
//
// `servecmd` is not in the list. `serve` is the local registry, and
// opening the disk store is its job (docs/features/011-cli prd
// section 1).
var cliPackages = []string{
	".",
	"../../bindcmd",
	"../../feedbackcmd",
	"../../listcmd",
	"../../newcmd",
	"../../packcmd",
	"../../publishcmd",
}

// forbiddenImports is each package a CLI package must not import.
// `uireg/store` is the disk store, and `uireg/server` is the HTTP
// service. A registry word crosses `/v1/` through `uireg/client`, and
// the value rules live in `uireg/registry`
// (docs/features/011-cli prd section 2).
var forbiddenImports = []string{
	"github.com/wxio/uireg/go/store",
	"github.com/wxio/uireg/go/server",
}

// TestCLIPackagesAreClientOnly walks the import block of every
// non-test file of the CLI packages, and refuses a disk-store or a
// service import.
//
// A _test.go file is not walked: a test builds the registry it speaks
// to, so a test imports both sides on purpose.
func TestCLIPackagesAreClientOnly(t *testing.T) {
	for _, dir := range cliPackages {
		var (
			entries []os.DirEntry
			err     error
		)
		if entries, err = os.ReadDir(dir); err != nil {
			t.Fatal(err)
		}
		for _, entry := range entries {
			var name = entry.Name()
			if entry.IsDir() ||
				!strings.HasSuffix(name, ".go") ||
				strings.HasSuffix(name, "_test.go") {
				continue
			}
			checkImports(t, filepath.Join(dir, name))
		}
	}
}

// checkImports parses one file's import block and reports each
// forbidden import, with the rule the import breaks.
func checkImports(t *testing.T, path string) {
	var (
		fset = token.NewFileSet()
		file *ast.File
		err  error
	)
	if file, err = parser.ParseFile(fset, path, nil, parser.ImportsOnly); err != nil {
		t.Fatal(err)
	}
	for _, imp := range file.Imports {
		var got string
		if got, err = strconv.Unquote(imp.Path.Value); err != nil {
			t.Fatal(err)
		}
		for _, bad := range forbiddenImports {
			if got != bad && !strings.HasPrefix(got, bad+"/") {
				continue
			}
			t.Errorf(
				"%s imports %s; a CLI package speaks /v1/ through uireg/client, "+
					"and reads the value rules from uireg/registry "+
					"(docs/features/011-cli prd section 2)",
				path, got,
			)
		}
	}
}
