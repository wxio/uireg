package main

import (
	"strings"
	"testing"
)

// TestArgs parses one argv per case, through the real builder, and runs
// none of them. It is the check on the flag names: `serve`'s, minus
// `--host-package`, 007 prd section 1.
func TestArgs(t *testing.T) {
	for _, c := range []struct {
		name string
		args []string
	}{
		{
			name: "the defaults",
			args: []string{},
		},
		{
			name: "the address and the root",
			args: []string{"--addr", "127.0.0.1:8099", "--root", "./.registry"},
		},
		{
			name: "every shared flag",
			args: []string{
				"--addr", "0.0.0.0:8099",
				"--root", "./.registry",
				"--max-upload", "1048576",
				"--insecure-anyone-may-publish",
				"--no-pages",
				"--components", "./components",
				"--feedback-dir", "./feedback",
				"--public-url", "https://host:8448",
				"--upstream", "http://host:8099",
			},
		},
		{
			name: "a real TLS pair",
			args: []string{"--cert", "./cert.pem", "--key", "./key.pem"},
		},
		{
			name: "plain HTTP, behind a terminating proxy",
			args: []string{"--http"},
		},
	} {
		t.Run(c.name, func(t *testing.T) {
			var (
				args = append([]string{"uireg-registry"}, c.args...)
				err  error
			)
			// A fresh builder per parse: one builder holds one command
			// struct, and a second parse would read the first parse's
			// values.
			if _, err = newBuilder().ParseArgsError(args); err != nil {
				t.Errorf("uireg-registry %s: %v", strings.Join(c.args, " "), err)
			}
		})
	}
}

// TestNoHostPackageFlag: `--host-package` is not on board, 007 prd
// section 1. A deployed registry scaffolds nothing.
func TestNoHostPackageFlag(t *testing.T) {
	var _, err = newBuilder().ParseArgsError([]string{
		"uireg-registry", "--host-package", "@acme/adl-ui",
	})
	if err == nil {
		t.Fatal("the parse took --host-package, which is uireg serve's alone")
	}
}
