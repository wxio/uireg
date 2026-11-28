# Agent — 011 phase 1: the audit

- **When:** 2026-11-28 22:48:14 AEDT
- **Branch:** `011-cli`  ·  **HEAD:** `1470dfe`
- **Model:** `claude-fable-5`
- **Agent:** `a59a1efe20aee0246`  ·  **Type:** `general-purpose`  ·  **Status:** `completed`
- **Parent:** `001-20261128-2255-resume.md`
- **Wall clock:** 5m 2s
- **Tokens:** 18,979 output  ·  ~71,590 peak context
- **Session:** `ef07464d-1d59-476c-b1a2-a51ce9ee1351`

## Phases

| # | Phase | Duration | Assistant steps | Tool calls | Output tokens |
|---|-------|---------:|----------------:|-----------:|--------------:|
| 1 | Executing | 4s | 1 | 1 | 142 |
| 2 | Researching | 3s | 1 | 2 | 165 |
| 3 | Executing | 40s | 4 | 5 | 2,535 |
| 4 | Researching | 35s | 1 | 2 | 159 |
| 5 | Executing | 25s | 2 | 2 | 3,358 |
| 6 | Researching | 14s | 1 | 2 | 955 |
| 7 | Executing | 42s | 2 | 3 | 1,245 |
| 8 | Editing | 34s | 5 | 6 | 5,475 |
| 9 | Executing | 1m 2s | 6 | 6 | 1,932 |
| 10 | Editing | 17s | 1 | 2 | 1,035 |
| 11 | Executing | 16s | 1 | 1 | 504 |
| 12 | Thinking | 7s | 1 | 0 | 1,474 |
| | **Total** | **5m 2s** | **26** | **32** | **18,979** |

## Task

```
You are implementing phase 1 of feature 011 (the CLI) in the repository at /home/garym/devel/sheafdb-workspace/uireg. Branch must be 011-cli — verify with `git branch --show-current`.

Context: features 005/007/008/009/010 are built on this branch's ancestry. `go/registry` is the library home of the value rules (CheckName, CheckVersion, KeyOf, BindingOf, SelectorOf, etc. — 005 phase 1 moved them). `go/client` is the HTTP client over /v1/ (with --ca/UIREG_CA from 007). The CLI packages: go/cmd/uireg (main), go/newcmd, go/packcmd, go/publishcmd, go/bindcmd, go/listcmd, go/feedbackcmd, go/servecmd (serve is the local registry, allowed to read disk — check the PRD for which packages count as "the CLI packages" for the audit; serve/feedback are likely exempt as the service side).

Setup:
- Gates: `task test`.
- Read before editing: docs/features/011-cli/prd.md (whole — section 2 argues this phase; note the settled decisions: /v1/-only through go/client; the go/store imports were value helpers, rehomed by 005 phase 1), docs/features/011-cli/plan.md (Phase 1), the import graphs (go list or grep imports) of the CLI packages, docs/go-style.md.
- Go style: var blocks, `=` inside `if`, multi-line literals. STE comments. Never write sheafdb, mcomp, mstate, mproj, or stagecraft. Do NOT git add/commit.

The phase, from the plan ("Phase 1 — the audit"):
- Verify: no CLI subcommand reads a store root from disk; every registry word crosses /v1/ through go/client. Audit the actual imports (go list -deps or parse imports) — report what you find; if a violation exists, fix it the smallest way the PRD argues.
- The CLI packages import the value rules from their 005 home (go/registry), not from the disk store (go/store). Fix any that still import go/store.
- The rule written where it is checked: a line in go/cmd's package comment (go/cmd/uireg/main.go — check where the package comment lives), and a test that walks the CLI packages' imports and refuses a new disk dependency (a Go test using go/parser or golang.org/x/tools/go/packages or just runtime/debug build info — simplest honest: parse the import blocks of the CLI packages' source with go/parser and assert go/store (and os-level store access packages per the PRD) are absent; make the package list explicit so a new subcommand package must be added to the test).
- Done when: `task test` passes with the import test in; the grep over the CLI packages shows client-only.

Also tick plan Before-starting (005 phase 1 is done) and phase 1 + Done-when; one-line PRD status update.

Report back: files created/changed; what the audit found (violations fixed or none); gate results; decisions to review (which packages the audit covers, exemptions); anything deferred.
```

## What was done

**Files written/edited this turn:**

- `go/registry/unpack.go`
- `go/server/server.go`
- `go/listcmd/fetch.go`
- `go/cmd/uireg/main.go`
- `go/cmd/uireg/imports_test.go`
- `docs/features/011-cli/plan.md`
- `docs/features/011-cli/prd.md`

**Commands run:**

- `pwd && git branch --show-current && git worktree list`
- `ls /home/garym/devel/sheafdb-workspace/uireg/go/ && cat /home/garym/devel/sheafdb-workspace/uireg/go`
- `grep -rn '"' /home/garym/devel/sheafdb-workspace/uireg/go/newcmd/*.go /home/garym/devel/sheafdb-work`
- `cd /home/garym/devel/sheafdb-workspace/uireg/go && for p in uireg/cmd/uireg uireg/newcmd uireg/packc`
- `cd /home/garym/devel/sheafdb-workspace/uireg/go && grep -n 'server\.' listcmd/*.go && echo "---- dep`
- `cd /home/garym/devel/sheafdb-workspace/uireg/go && grep -rn 'DefaultMaxUpload' --include='*.go' . | `
- `cd /home/garym/devel/sheafdb-workspace/uireg/go && ls registry/ && grep -n 'func Limits' fetch/*.go `
- `cd /home/garym/devel/sheafdb-workspace/uireg/go && head -40 registry/fsstore.go registry/dynstore.go`
- `cd /home/garym/devel/sheafdb-workspace/uireg/go && grep -l 'uireg/server\|uireg/store' newcmd/*_test`
- `cd /home/garym/devel/sheafdb-workspace/uireg/go && grep -rln 'uireg/server"\|uireg/store"' packcmd p`
- `task test 2>&1 | tail -30`
- `cd /home/garym/devel/sheafdb-workspace/uireg/go && go test -run TestCLIPackagesAreClientOnly -v uire`
- `cd /home/garym/devel/sheafdb-workspace/uireg/go && sed -i 's|"uireg/registry"|"uireg/registry"\n\t"u`
- `cd /home/garym/devel/sheafdb-workspace/uireg/go && sed -n '28,36p' bindcmd/bind.go && go test -run T`
- `cd /home/garym/devel/sheafdb-workspace/uireg/go && sed -i 's|\t"uireg/registry"|\t"uireg/registry"\n`
- `cd /home/garym/devel/sheafdb-workspace/uireg/go && grep -n 'func CheckName\|func CheckVersion\|func `
- `task test 2>&1 | tail -5 && git status --short`

**Report:**

Phase 1 of feature 011 is done on branch `011-cli`. `task test` passes (go test + go vet, all packages), nothing staged, nothing committed.

**The audit found one violation, fixed the smallest way**

- `go/listcmd` imported `uireg/server` for one constant, `server.DefaultMaxUpload`, which dragged `uireg/store` (the disk store) into a client-only package's dependency graph. Fix: the constant now lives in `go/registry/unpack.go` beside `LimitsFor` (the caps it feeds), `go/server/server.go` forwards to it (`const DefaultMaxUpload = registry.DefaultMaxUpload`), and `go/listcmd/fetch.go` reads `registry.DefaultMaxUpload` and no longer imports `uireg/server`.
- No CLI package imported `uireg/store` directly; the value rules (CheckName, CheckVersion, KeyOf, BindingOf, SelectorOf) are all read from their 005 home, `go/registry/rules.go`. Verified with `go list -f '{{join .Imports}}'` per package and a grep — the CLI packages are client-only.

**Files changed**

- `/home/garym/devel/sheafdb-workspace/uireg/go/registry/unpack.go` — `DefaultMaxUpload` moved in, with a comment naming why it lives there.
- `/home/garym/devel/sheafdb-workspace/uireg/go/server/server.go` — the constant forwards to `registry.DefaultMaxUpload`.
- `/home/garym/devel/sheafdb-workspace/uireg/go/listcmd/fetch.go` — `uireg/server` import dropped.
- `/home/garym/devel/sheafdb-workspace/uireg/go/cmd/uireg/main.go` — the rule added to the package comment: every registry word crosses `/v1/` through package client; no subcommand but `serve` reads a store root; `imports_test.go` holds the rule.
- `/home/garym/devel/sheafdb-workspace/uireg/go/cmd/uireg/imports_test.go` — new. `TestCLIPackagesAreClientOnly` parses the import blocks (go/parser, ImportsOnly) of an explicit package list and refuses `uireg/store` and `uireg/server` (exact or prefix, so `uireg/servecmd` is not a false hit). Verified it catches a planted `_ "uireg/store"` import, then reverted the plant.
- `/home/garym/devel/sheafdb-workspace/uireg/docs/features/011-cli/plan.md` — Before-starting (005 phase 1 confirmed done), all three Phase 1 bullets, and Done-when ticked.
- `/home/garym/devel/sheafdb-workspace/uireg/docs/features/011-cli/prd.md` — one status line: phase 1 landed 2026-11-28.

**Decisions to review**

- Audit scope: `cmd/uireg`, `bindcmd`, `feedbackcmd`, `listcmd`, `newcmd`, `packcmd`, `publishcmd`. Exempt: `servecmd` (the local registry, PRD section 1) — and `idecmd`/`playgroundcmd`/`cmd/uireg-*`, which are other binaries per the PRD.
- The test walks direct imports of non-test files only. Test files import both sides on purpose (`main_test.go` builds the registry it speaks to); the test says so in its comment.
- `uireg/registry` is allowed everywhere: it is the 005 value-rules home (its FSStore/DynStore are the embeddable in-memory stores, not the disk tree — `uireg/store` is).

**Noted, not changed**: `feedbackcmd` links `uireg/store` transitively through `go/feedback`, whose `Replay` opens a store over a fresh root by 004's design. `feedback render` itself reads only a feedback.json; the direct-import rule the plan asked for passes it, and splitting replay out of `go/feedback` would be a 004-shaped change, so I left it. Worth a line in your review if you want the transitive rule too.

Per the workspace rule I did not write the `.prompts/output/` file — as a subagent my reply goes to you, not the user; the turn's final reply is yours to record.

## Transcript

**22:43:14 · assistant**

→ **Bash** `pwd && git branch --show-current && git worktree list`

**22:43:15 · tool result**

```
/home/garym/devel/sheafdb-workspace/uireg
011-cli
/home/garym/devel/sheafdb-workspace/uireg 7f4aaa5 [011-cli]
```

**22:43:18 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/docs/features/011-cli/prd.md`

**22:43:18 · tool result**

```
1	# 011-cli: one CLI for the component's whole loop
2	
3	This feature specifies **the CLI**: generate a component from a
4	template, build it, test it, publish it, bind it — one command-line
5	tool that works against any registry, local or remote, service or
6	embedded. `uireg new`, `publish` and `bind` exist today inside the
7	one binary; this feature is their home once the services split (the
8	2026-11-27 breakup of the proof-of-concept host): the CLI is its own
9	deliverable, and a person who never runs a service still scaffolds,
10	tests and ships a component with it.
11	
12	**Status.** Reserved 2026-11-27, as a stub, in the breakup of the
13	proof-of-concept host; the host-package decision below moved in from
14	the host repository's feature docs the same day, already landed. The
15	PRD and [plan.md](plan.md) were written later that day. Not started,
16	and not scheduled: the implementation order is 005, then 009, then
17	the host repository's embedding work; this feature follows on
18	demand — and most of it holds today, so the plan is mainly the audit
19	that keeps it true. The decisions below are defaults to review, not
20	settled.
21	
22	## Decisions at a glance
23	
24 …
```

**22:43:18 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/docs/features/011-cli/plan.md`

**22:43:18 · tool result**

```
1	# The CLI: implementation plan
2	
3	The checklist for [prd.md](prd.md). A bullet is ticked in the commit
4	that lands it. **Most of this feature holds today**; the plan is
5	small on purpose, and the audit is its spine.
6	
7	## Legend
8	
9	- `[ ]` not started
10	- `[~]` in progress — the bullet says what is missing
11	- `[x]` done and tested
12	
13	## Before starting
14	
15	- [ ] 005 phase 1 moves the shared value rules into the library's
16	      home; phase 1 below reads them from there.
17	
18	## Phase 1 — the audit [2]
19	
20	- [ ] No CLI subcommand reads a store root from disk; every registry
21	      word crosses `/v1/` through `go/client`.
22	- [ ] The CLI packages import the value rules from their 005 home,
23	      not from the disk store.
24	- [ ] The rule is written where it is checked: a line in
25	      `go/cmd`'s package comment, and a test that walks the CLI
26	      packages' imports and refuses a new disk dependency.
27	
28	**Done when**
29	
30	- [ ] `task test` passes with the import test in; the grep over the
31	      CLI packages shows client-only.
32	
33	## Phase 2 — the docs [1, 3]
34	
35	- [ ] `docs/tutorial.md` and `README.md` name the CLI as the
36 …
```

**22:43:23 · assistant**

→ **Bash** `ls /home/garym/devel/sheafdb-workspace/uireg/go/ && cat /home/garym/devel/sheafdb-workspace/uireg/go/go.work 2>/dev/null; ls /home/garym/devel/sheafdb-workspace …`

**22:43:23 · tool result**

```
adl
adl.cfg.json
bindcmd
client
cmd
feedback
feedbackcmd
fetch
go.mod
go.sum
idecmd
keys
listcmd
newcmd
pack
packcmd
playgroundcmd
publishcmd
registry
scaffold
seed
servecmd
server
store
main.go
main_test.go
```

**22:43:25 · assistant**

→ **Bash** `grep -rn '"' /home/garym/devel/sheafdb-workspace/uireg/go/newcmd/*.go /home/garym/devel/sheafdb-workspace/uireg/go/packcmd/*.go /home/garym/devel/sheafdb-worksp …`

**22:43:25 · tool result**

```
/home/garym/devel/sheafdb-workspace/uireg/go/cmd/uireg/main.go:41:	"fmt"
/home/garym/devel/sheafdb-workspace/uireg/go/cmd/uireg/main.go:42:	"os"
/home/garym/devel/sheafdb-workspace/uireg/go/cmd/uireg/main.go:44:	"github.com/jpillora/opts"
/home/garym/devel/sheafdb-workspace/uireg/go/cmd/uireg/main.go:46:	"uireg/bindcmd"
/home/garym/devel/sheafdb-workspace/uireg/go/cmd/uireg/main.go:47:	"uireg/feedbackcmd"
/home/garym/devel/sheafdb-workspace/uireg/go/cmd/uireg/main.go:48:	"uireg/listcmd"
/home/garym/devel/sheafdb-workspace/uireg/go/cmd/uireg/main.go:49:	"uireg/newcmd"
/home/garym/devel/sheafdb-workspace/uireg/go/cmd/uireg/main.go:50:	"uireg/packcmd"
/home/garym/devel/sheafdb-workspace/uireg/go/cmd/uireg/main.go:51:	"uireg/publishcmd"
/home/garym/devel/sheafdb-workspace/uireg/go/cmd/uireg/main.go:52:	"uireg/servecmd"
/home/garym/devel/sheafdb-workspace/uireg/go/cmd/uireg/main.go:64:		Name("uireg").
/home/garym/devel/sheafdb-workspace/uireg/go/cmd/uireg/main.go:68:	builder.AddCommand(opts.New(servecmd.NewServeCmd()).Name("serve").
/home/garym/devel/sheafdb-workspace/uireg/go/cmd/uireg/main.go:69:		Summary("Serve one registry over a root directory: the index, the bindings, a resolve, a …
```

**22:43:33 · assistant**

`listcmd/fetch.go` imports `uireg/server` — that needs a look. Let me run a full import audit.

**22:43:35 · assistant**

→ **Bash** `cd /home/garym/devel/sheafdb-workspace/uireg/go && for p in uireg/cmd/uireg uireg/newcmd uireg/packcmd uireg/publishcmd uireg/bindcmd uireg/listcmd uireg/feedba …`

**22:43:36 · tool result**

```
== uireg/cmd/uireg ==
uireg/bindcmd
uireg/feedbackcmd
uireg/listcmd
uireg/newcmd
uireg/packcmd
uireg/publishcmd
uireg/servecmd
== uireg/newcmd ==
uireg/scaffold
== uireg/packcmd ==
uireg/adl/uireg
uireg/client
uireg/fetch
uireg/pack
== uireg/publishcmd ==
uireg/adl/uireg
uireg/client
uireg/keys
uireg/pack
uireg/registry
== uireg/bindcmd ==
uireg/adl/uireg
uireg/client
uireg/keys
uireg/registry
== uireg/listcmd ==
uireg/adl/uireg
uireg/client
uireg/fetch
uireg/keys
uireg/pack
uireg/registry
uireg/server
== uireg/feedbackcmd ==
uireg/adl/feedback
uireg/feedback
```

**22:43:40 · assistant**

No direct `uireg/store` imports — good. But `listcmd` imports `uireg/server`. Let me see why, and whether that drags the disk store in transitively.

**22:43:43 · assistant**

→ **Bash** `cd /home/garym/devel/sheafdb-workspace/uireg/go && grep -n 'server\.' listcmd/*.go && echo "---- deps ----" && for p in uireg/newcmd uireg/packcmd uireg/publish …`

**22:43:44 · tool result**

```
listcmd/fetch.go:48:		MaxUpload: server.DefaultMaxUpload,
---- deps ----
== uireg/newcmd ==
== uireg/packcmd ==
== uireg/publishcmd ==
== uireg/bindcmd ==
== uireg/listcmd ==
uireg/store
uireg/server
== uireg/feedbackcmd ==
uireg/store
done
```

**22:43:55 · assistant**

Two findings. Let me dig into each.

**22:43:57 · assistant**

→ **Bash** `cd /home/garym/devel/sheafdb-workspace/uireg/go && grep -rn 'DefaultMaxUpload' --include='*.go' . | grep -v _test && echo ---- && ls feedback/ feedbackcmd/ && g …`

**22:43:57 · tool result**

```
listcmd/fetch.go:48:		MaxUpload: server.DefaultMaxUpload,
servecmd/serve.go:72:		MaxUpload:  server.DefaultMaxUpload,
server/server.go:65:// DefaultMaxUpload is the bytes POST /v1/publish reads from a body, prd
server/server.go:68:const DefaultMaxUpload = 8 << 20
server/server.go:95:	// is DefaultMaxUpload.
server/server.go:173:		cfg.MaxUpload = DefaultMaxUpload
----
feedback/:
feedback.go
feedback_test.go
replay.go
replay_test.go
report.go
report_test.go
testdata

feedbackcmd/:
render.go
render_test.go
feedback/replay.go
```

**22:44:01 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/go/feedback/replay.go`

**22:44:01 · tool result**

```
1	package feedback
2	
3	import (
4		"fmt"
5		"net/url"
6		"sort"
7		"strings"
8	
9		"github.com/adl-lang/adl-go/adl/gojson"
10		"github.com/adl-lang/adl-go/adl/sys/types"
11	
12		adlfb "uireg/adl/feedback"
13		"uireg/adl/uireg"
14		"uireg/keys"
15		"uireg/registry"
16		"uireg/store"
17	)
18	
19	// Result is what one replay found, prd section 10.
20	type Result struct {
21		// Applied is the write steps the replay applied: a bind and an
22		// unbind, the ones the registry refused included.
23		Applied int
24		// Skipped is one line per write step the replay could not apply.
25		// A publish is such a step: a recording names a blob and never
26		// carries it, prd section 4.3.
27		Skipped []string
28		// Compared says whether there was an ending to compare with. A
29		// recording whose finish could not read the registry has nothing
30		// to compare. That is a recording with a hole, not a failure.
31		Compared bool
32		// Matched says whether the replayed registry is the one the
33		// recording ended with, through the generated equality function.
34		Matched bool
35		// Differences names each thing that differs, in words a person can
36		// act on. The first line is the first fiel …
```

**22:44:01 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/go/listcmd/fetch.go`

**22:44:01 · tool result**

```
1	package listcmd
2	
3	import (
4		"bytes"
5		"fmt"
6		"io"
7		"os"
8		"path/filepath"
9	
10		"uireg/adl/uireg"
11		"uireg/client"
12		"uireg/fetch"
13		"uireg/pack"
14		"uireg/registry"
15		"uireg/server"
16	)
17	
18	// FetchCmd is the flags of `uireg fetch`: one version, unpacked into a
19	// directory.
20	//
21	// It reads a published version from a registry, or, with `--file`, a
22	// local package. Either way the bytes are written through package fetch,
23	// which holds no guard of its own: the paths go through
24	// [registry.CheckPath] and a local package through [registry.Unpack],
25	// the guards of prd section 13.7 that `uireg serve` reads an upload
26	// with.
27	type FetchCmd struct {
28		// Component is a slice so that it may be left out: with --file there
29		// is nothing to name. opts takes a non-slice argument as required.
30		Component []string `opts:"mode=arg,name=component,min=0,max=1" help:"The component, as <name>[@<version>]. A version that is left out is the highest the registry holds. With --file it is not read."`
31		Dir       string   `opts:"short=d" help:"Where to unpack. It defaults to <name>-<version> in the working directory. A file that is there alr …
```

**22:44:36 · assistant**

Now let me check `registry.Unpack`, `fetch.Limits`, and whether `server` imports `registry`, plus who uses `feedback.Replay`.

**22:44:38 · assistant**

→ **Bash** `cd /home/garym/devel/sheafdb-workspace/uireg/go && ls registry/ && grep -n 'func Limits' fetch/*.go && grep -n 'func Unpack' registry/*.go && go list -f '{{join …`

**22:44:40 · tool result**

```
dynstore.go
dynstore_test.go
fsstore.go
fsstore_test.go
genfixture.go
registry.go
resolve.go
resolver.go
resolver_test.go
resolve_test.go
rules.go
rules_test.go
semver.go
semver_test.go
testdata
unpack.go
upstream
verify.go
fetch/fetch.go:25:func Limits(maxUpload int64) registry.Limits {
registry/unpack.go:93:func Unpack(r io.Reader, lim Limits) (map[string][]byte, error) {
uireg/adl/feedback
uireg/adl/uireg
uireg/feedback
uireg/feedbackcmd
uireg/keys
uireg/registry
---replay-users---
```

**22:44:46 · assistant**

`uireg/registry` holds fsstore/dynstore files — I need to see what those are before deciding the forbidden set.

**22:44:48 · assistant**

→ **Bash** `cd /home/garym/devel/sheafdb-workspace/uireg/go && head -40 registry/fsstore.go registry/dynstore.go registry/registry.go && grep -rn 'Replay(' --include='*.go' …`

**22:44:48 · tool result**

```
==> registry/fsstore.go <==
package registry

import (
	"errors"
	"fmt"
	"io/fs"
	"path"
	"slices"
	"strings"

	"github.com/adl-lang/adl-go/adl/gojson"

	"uireg/adl/uireg"
	"uireg/keys"
)

const (
	// manifestMember is the member that makes a directory a package.
	// A directory without one is not a package, and the open refuses
	// the tree.
	manifestMember = "manifest.json"
	// bindingsFile is the optional table beside the packages. When it
	// is there, it replaces the derived table whole.
	bindingsFile = "bindings.json"
)

// FSStore is the built-in store of
// docs/features/005-embeddable-library prd section 2: a read-only
// [Store] over an fs.FS a host fixes at build time, with go:embed.
//
// The layout is the `--components` convention of `uireg serve`: one
// unpacked package per directory, `manifest.json` beside the members.
// The bindings are the bare keys the manifests render, with the range
// `^<major>.0.0`, as the seed binds them. A `bindings.json` beside
// the packages replaces that table whole, for a host that wants
// ranges or scoped keys.
//
// [OpenFS] reads the tree once and checks every member's digest, so a
// broken embed fails in the host's tests, not at …
```

**22:45:02 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/go/registry/unpack.go`

**22:45:02 · tool result**

```
1	package registry
2	
3	import (
4		"archive/tar"
5		"compress/gzip"
6		"errors"
7		"fmt"
8		"io"
9		"path"
10		"strings"
11	)
12	
13	// Limits caps what [Unpack] reads out of one package.
14	// docs/features/071-spike-uireg prd section 13.7 names each: the total
15	// it reads, the size of one member, and the count of members.
16	//
17	// The caps are on the **decompressed** bytes. A gzip of one million
18	// zeros is a few kilobytes, so a cap on the body is not a cap on the
19	// tar, and the two are separate numbers for that reason.
20	type Limits struct {
21		// MaxTotal is the bytes Unpack reads out of the gzip stream, over
22		// every member. The tar reader never sees more, however small the
23		// compressed bytes were, which is the cap on a decompression bomb.
24		MaxTotal int64
25		// MaxMember is the bytes of one member.
26		MaxMember int64
27		// MaxMembers is the count of members a package may hold. A package
28		// of a million empty files costs almost no bytes and still costs
29		// the memory of a million map entries.
30		MaxMembers int
31	}
32	
33	// LimitsFor is the caps that go with one upload cap. A package of real
34	// text — one ES module, a stylesheet and …
```

**22:45:03 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/go/server/server.go`

**22:45:03 · tool result**

```
1	// Package server is the HTTP half of uireg: the eight routes of
2	// docs/features/071-spike-uireg prd section 5.2 over one
3	// [registry.Store] and its [registry.Writer].
4	//
5	// It is a thin adapter, and it mounts on a caller's mux: `uireg
6	// serve` is one assembly of it over the database store, and an
7	// embedding host is another (docs/features/005-embeddable-library prd
8	// section 1). The store holds the resolution rule, the name check and
9	// the member lookup; this package reads a request, calls one method,
10	// and writes the answer. The one thing it adds is the URL: a store
11	// does not know the address it is served at, so the server fills in
12	// `Answer.base` ([baseURL]) before it encodes an answer.
13	//
14	//	GET    /v1/index.json                  every component, and its versions
15	//	GET    /v1/bindings.json               every binding
16	//	POST   /v1/resolve                     an Ask, and an Answer back
17	//	GET    /v1/resolve?type=…&flag=…       the same, for a browser or a curl
18	//	GET    /v1/c/{name}/{version}/{file}   a member of a version, manifest.json included
19	//	POST   /v1/publish                     the tarball; 201, or 409
20	/ …
```

**22:45:14 · assistant**

Now I'll read `main.go`'s package comment area and the existing `main_test.go`, and check which CLI package tests import server/store (to decide whether the audit test skips `_test.go` files).

**22:45:15 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/go/cmd/uireg/main.go`

**22:45:15 · tool result**

```
1	// Command uireg is the registry of custom UI components: one binary
2	// that publishes a component once per version, binds a scope key to a
3	// version, and answers the page's resolve.
4	// docs/features/071-spike-uireg/prd.md is the argument and
5	// uireg/README.md is the page.
6	//
7	//	$ uireg serve
8	//	$ uireg serve --addr 127.0.0.1:8099 --root ./registry
9	//
10	// **Read prd section 13 before you run it.** The service has no auth,
11	// and a component runs with the page's full authority. `serve` refuses
12	// an address that is not loopback unless
13	// `--insecure-anyone-may-publish` is given.
14	//
15	//	$ uireg new ui_cust_comp.Geoloc
16	//	$ cd geoloc && task build
17	//	$ uireg publish --dir .
18	//	$ uireg resolve ui_cust_comp.Geoloc
19	//
20	// The ten subcommands of prd section 7 are `serve`, `new`, `pack`,
21	// `publish`, `bind`, `unbind`, `list`, `show`, `fetch` and `resolve`.
22	// Each one that speaks to a registry takes `--registry`, and reads
23	// `UIREG_URL` where the flag is absent; each takes `--ca`, a PEM file
24	// that trusts an HTTPS registry's self-signed pair, and reads `UIREG_CA`
25	// where the flag is absent. **Every one but `serve` takes
2 …
```

**22:45:17 · assistant**

→ **Bash** `cd /home/garym/devel/sheafdb-workspace/uireg/go && grep -l 'uireg/server\|uireg/store' newcmd/*_test.go packcmd/*_test.go publishcmd/*_test.go bindcmd/*_test.go …`

**22:45:17 · tool result**

```
Exit code 1
(eval):1: no matches found: newcmd/*_test.go
```

**22:45:22 · assistant**

→ **Bash** `cd /home/garym/devel/sheafdb-workspace/uireg/go && grep -rln 'uireg/server"\|uireg/store"' packcmd publishcmd bindcmd listcmd feedbackcmd cmd/uireg newcmd 2>/de …`

**22:45:22 · tool result**

```
listcmd/fetch.go
cmd/uireg/main_test.go
---
package main

import (
	"bytes"
	"encoding/json"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"uireg/adl/uireg"
	"uireg/bindcmd"
	"uireg/listcmd"
	"uireg/newcmd"
	"uireg/pack"
	"uireg/packcmd"
	"uireg/publishcmd"
	"uireg/registry"
	"uireg/server"
	"uireg/store"
)

// theComponent is the component every case here publishes, and theType
// the ADL type it draws, prd section 12.1.
const (
	theComponent = "ui_cust_comp.Geoloc"
	theType      = "ui_cust_comp.Geoloc"
)
```

**22:46:00 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/go/registry/unpack.go`

**22:46:00 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/go/registry/unpack.go has been updated successfully. (file state is current in your context — no need to Read it back)
```

**22:46:02 · assistant**

**Edit 2** — `server` forwards to the home, so the service side reads unchanged.

**22:46:05 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/go/server/server.go`

**22:46:05 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/go/server/server.go has been updated successfully. (file state is current in your context — no need to Read it back)
```

**22:46:08 · assistant**

**Edit 3** — `listcmd` drops the service import.

**22:46:09 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/go/listcmd/fetch.go`

**22:46:09 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/go/listcmd/fetch.go has been updated successfully. (file state is current in your context — no need to Read it back)
```

**22:46:11 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/go/listcmd/fetch.go`

**22:46:11 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/go/listcmd/fetch.go has been updated successfully. (file state is current in your context — no need to Read it back)
```

**22:46:13 · assistant**

**Edit 4** — the rule in `go/cmd/uireg`'s package comment.

**22:46:16 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/go/cmd/uireg/main.go`

**22:46:16 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/go/cmd/uireg/main.go has been updated successfully. (file state is current in your context — no need to Read it back)
```

**22:46:18 · assistant**

**Edit 5** — the import test.

**22:46:29 · assistant**

→ **Write** `/home/garym/devel/sheafdb-workspace/uireg/go/cmd/uireg/imports_test.go`

**22:46:29 · tool result**

```
File created successfully at: /home/garym/devel/sheafdb-workspace/uireg/go/cmd/uireg/imports_test.go (file state is current in your context — no need to Read it back)
```

**22:46:31 · assistant**

Now run the gate and the verifying grep.

**22:46:32 · assistant**

→ **Bash** `task test 2>&1 | tail -30`

**22:46:38 · tool result**

```
task: [test] go test ./...
?   	uireg/adl/feedback	[no test files]
?   	uireg/adl/uireg	[no test files]
?   	uireg/bindcmd	[no test files]
ok  	uireg/client	(cached)
ok  	uireg/cmd/uireg	0.060s
?   	uireg/cmd/uireg-ide	[no test files]
?   	uireg/cmd/uireg-playground	[no test files]
ok  	uireg/cmd/uireg-registry	0.016s
ok  	uireg/feedback	(cached)
ok  	uireg/feedbackcmd	(cached)
ok  	uireg/fetch	0.015s
ok  	uireg/idecmd	1.131s
ok  	uireg/keys	(cached)
?   	uireg/listcmd	[no test files]
?   	uireg/newcmd	[no test files]
ok  	uireg/pack	0.018s
?   	uireg/packcmd	[no test files]
ok  	uireg/playgroundcmd	(cached)
?   	uireg/publishcmd	[no test files]
ok  	uireg/registry	0.028s
ok  	uireg/registry/upstream	0.015s
ok  	uireg/scaffold	(cached)
ok  	uireg/seed	(cached)
ok  	uireg/servecmd	0.128s
ok  	uireg/server	0.291s
ok  	uireg/store	(cached)
task: [test] go vet ./...
```

**22:46:42 · assistant**

Gate passes. Sanity-check the new test runs and actually catches a violation.

**22:46:45 · assistant**

→ **Bash** `cd /home/garym/devel/sheafdb-workspace/uireg/go && go test -run TestCLIPackagesAreClientOnly -v uireg/cmd/uireg 2>&1 | head -5 && echo '---- grep: expect nothin …`

**22:46:46 · tool result**

```
=== RUN   TestCLIPackagesAreClientOnly
--- PASS: TestCLIPackagesAreClientOnly (0.00s)
PASS
ok  	uireg/cmd/uireg	0.010s
---- grep: expect nothing ----
grep exit: 1
```

**22:46:50 · assistant**

→ **Bash** `cd /home/garym/devel/sheafdb-workspace/uireg/go && sed -i 's|"uireg/registry"|"uireg/registry"\n\t"uireg/store"|' bindcmd/bind.go 2>/dev/null; grep -rn 'uireg/r …`

**22:47:07 · tool result**

```
bindcmd/bind.go:31:	"uireg/registry"
```

**22:47:12 · assistant**

→ **Bash** `cd /home/garym/devel/sheafdb-workspace/uireg/go && sed -n '28,36p' bindcmd/bind.go && go test -run TestCLIPackagesAreClientOnly uireg/cmd/uireg 2>&1 | tail -4; …`

**22:47:13 · tool result**

```
"uireg/adl/uireg"
	"uireg/client"
	"uireg/keys"
	"uireg/registry"
	"uireg/store"
)

// Selector is the three flags that name a key's selector, and the type
// they are for. A command embeds it, so `bind` and `unbind` read a key
# uireg/bindcmd
bindcmd/bind.go:32:2: "uireg/store" imported and not used
FAIL	uireg/cmd/uireg [build failed]
FAIL
```

**22:47:19 · assistant**

The build failed before my test ran (unused import). Prove the parser catches a blank import that compiles.

**22:47:21 · assistant**

→ **Bash** `cd /home/garym/devel/sheafdb-workspace/uireg/go && sed -i 's|\t"uireg/registry"|\t"uireg/registry"\n\t_ "uireg/store"|' bindcmd/bind.go && go test -run TestCLIP …`

**22:47:24 · tool result**

```
imports_test.go:88: ../../bindcmd/bind.go imports uireg/store; a CLI package speaks /v1/ through uireg/client, and reads the value rules from uireg/registry (docs/features/011-cli prd section 2)
FAIL
FAIL	uireg/cmd/uireg	0.008s
FAIL
ok  	uireg/cmd/uireg	0.010s
```

**22:47:29 · assistant**

The test catches a violation and passes clean. Confirm 005 phase 1 (the value rules in `go/registry`) before ticking.

**22:47:31 · assistant**

→ **Bash** `cd /home/garym/devel/sheafdb-workspace/uireg/go && grep -n 'func CheckName\|func CheckVersion\|func KeyOf\|func BindingOf\|func SelectorOf' registry/rules.go | …`

**22:47:31 · tool result**

```
21:func CheckName(name string) error {
33:func CheckVersion(v string) error {
82:func KeyOf(b uireg.Binding) keys.Key {
118:func SelectorOf(k keys.Key) uireg.Selector {
131:func BindingOf(k keys.Key, component, versionRange string) uireg.Binding {
25:## Phase 1 — the seam [1]
```

**22:47:33 · assistant**

Confirmed. Now the plan ticks and the PRD status line.

**22:47:40 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/docs/features/011-cli/plan.md`

**22:47:40 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/docs/features/011-cli/plan.md has been updated successfully. (file state is current in your context — no need to Read it back)
```

**22:47:43 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/docs/features/011-cli/prd.md`

**22:47:43 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/docs/features/011-cli/prd.md has been updated successfully. (file state is current in your context — no need to Read it back)
```

**22:47:51 · assistant**

Final gate run over everything.

**22:47:52 · assistant**

→ **Bash** `task test 2>&1 | tail -5 && git status --short`

**22:47:54 · tool result**

```
ok  	uireg/seed	(cached)
ok  	uireg/servecmd	(cached)
ok  	uireg/server	(cached)
ok  	uireg/store	(cached)
task: [test] go vet ./...
 M docs/features/011-cli/plan.md
 M docs/features/011-cli/prd.md
 M go/cmd/uireg/main.go
 M go/listcmd/fetch.go
 M go/registry/unpack.go
 M go/server/server.go
?? .prompts/history/main/
?? .prompts/output/20261127-1721__000-meta-aliases__feature-order-prd-readiness.md
?? .prompts/output/20261127-1914__000-meta-aliases__ready-feature-prds-plans.md
?? .prompts/output/20261127-2039__005-embeddable-library__implement-feature-005.md
?? .prompts/output/20261127-2122__007-registry-service__implement-feature-007.md
?? .prompts/output/20261127-2204__008-playground__implement-feature-008.md
?? .prompts/output/20261128-2051__009-wasm-registry__implement-feature-009.md
?? .prompts/output/20261128-2242__010-ide-mcp__implement-feature-010.md
?? go/cmd/uireg/imports_test.go
```

**22:48:14 · assistant**

Phase 1 of feature 011 is done on branch `011-cli`. `task test` passes (go test + go vet, all packages), nothing staged, nothing committed.

**The audit found one violation, fixed the smallest way**

- `go/listcmd` imported `uireg/server` for one constant, `server.DefaultMaxUpload`, which dragged `uireg/store` (the disk store) into a client-only package's dependency graph. Fix: the constant now lives in `go/registry/unpack.go` beside `LimitsFor` (the caps it feeds), `go/server/server.go` forwards to it (`const DefaultMaxUpload = registry.DefaultMaxUpload`), and `go/listcmd/fetch.go` reads `registry.DefaultMaxUpload` and no longer imports `uireg/server`.
- No CLI package imported `uireg/store` directly; the value rules (CheckName, CheckVersion, KeyOf, BindingOf, SelectorOf) are all read from their 005 home, `go/registry/rules.go`. Verified with `go list -f '{{join .Imports}}'` per package and a grep — the CLI packages are client-only.

**Files changed**

- `/home/garym/devel/sheafdb-workspace/uireg/go/registry/unpack.go` — `DefaultMaxUpload` moved in, with a comment naming why it lives there.
- `/home/garym/devel/sheafdb-workspace/uireg/go/server/server.go` — the constant forwards to `registry.DefaultMaxUpload`.
- `/home/garym/devel/sheafdb-workspace/uireg/go/listcmd/fetch.go` — `uireg/server` import dropped.
- `/home/garym/devel/sheafdb-workspace/uireg/go/cmd/uireg/main.go` — the rule added to the package comment: every registry word crosses `/v1/` through package client; no subcommand but `serve` reads a store root; `imports_test.go` holds the rule.
- `/home/garym/devel/sheafdb-workspace/uireg/go/cmd/uireg/imports_test.go` — new. `TestCLIPackagesAreClientOnly` parses the import blocks (go/parser, ImportsOnly) of an explicit package list and refuses `uireg/store` and `uireg/server` (exact or prefix, so `uireg/servecmd` is not a false hit). Verified it catches a planted `_ "uireg/store"` import, then reverted the plant.
- `/home/garym/devel/sheafdb-workspace/uireg/docs/features/011-cli/plan.md` — Before-starting (005 phase 1 confirmed done), all three Phase 1 bullets, and Done-when ticked.
- `/home/garym/devel/sheafdb-workspace/uireg/docs/features/011-cli/prd.md` — one status line: phase 1 landed 2026-11-28.

**Decisions to review**

- Audit scope: `cmd/uireg`, `bindcmd`, `feedbackcmd`, `listcmd`, `newcmd`, `packcmd`, `publishcmd`. Exempt: `servecmd` (the local registry, PRD section 1) — and `idecmd`/`playgroundcmd`/`cmd/uireg-*`, which are other binaries per the PRD.
- The test walks direct imports of non-test files only. Test files import both sides on purpose (`main_test.go` builds the registry it speaks to); the test says so in its comment.
- `uireg/registry` is allowed everywhere: it is the 005 value-rules home (its FSStore/DynStore are the embeddable in-memory stores, not the disk tree — `uireg/store` is).

**Noted, not changed**: `feedbackcmd` links `uireg/store` transitively through `go/feedback`, whose `Replay` opens a store over a fresh root by 004's design. `feedback render` itself reads only a feedback.json; the direct-import rule the plan asked for passes it, and splitting replay out of `go/feedback` would be a 004-shaped change, so I left it. Worth a line in your review if you want the transitive rule too.

Per the workspace rule I did not write the `.prompts/output/` file — as a subagent my reply goes to you, not the user; the turn's final reply is yours to record.
