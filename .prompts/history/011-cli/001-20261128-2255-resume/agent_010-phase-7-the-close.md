# Agent — 010 phase 7: the close

- **When:** 2026-11-28 22:42:24 AEDT
- **Branch:** `011-cli`  ·  **HEAD:** `1470dfe`
- **Model:** `claude-fable-5`
- **Agent:** `a1105c9c69b55d5d2`  ·  **Type:** `general-purpose`  ·  **Status:** `completed`
- **Parent:** `001-20261128-2255-resume.md`
- **Wall clock:** 5m 57s
- **Tokens:** 23,922 output  ·  ~116,714 peak context
- **Session:** `ef07464d-1d59-476c-b1a2-a51ce9ee1351`

## Phases

| # | Phase | Duration | Assistant steps | Tool calls | Output tokens |
|---|-------|---------:|----------------:|-----------:|--------------:|
| 1 | Executing | 9s | 2 | 3 | 405 |
| 2 | Researching | 17s | 2 | 4 | 376 |
| 3 | Executing | 2m 29s | 9 | 14 | 11,426 |
| 4 | Editing | 1m 34s | 11 | 14 | 7,263 |
| 5 | Executing | 1m 17s | 9 | 9 | 2,843 |
| 6 | Thinking | 10s | 1 | 0 | 1,609 |
| | **Total** | **5m 57s** | **34** | **44** | **23,922** |

## Task

```
You are implementing phase 7 (the close) of feature 010 (the IDE and MCP server) in the repository at /home/garym/devel/sheafdb-workspace/uireg. Branch must be 010-ide-mcp — verify with `git branch --show-current`.

Context: phases 1-6 landed. The IDE service: `go/cmd/uireg-ide` + `go/idecmd` (loopback-only; registry server-side via go/client; esbuild build route; draft store under --root in pack layout; publish door; agent surface — errors/render/checks/context/rules, release 403 unless --allow-release; /mcp streamable HTTP, 11 tools, official Go SDK). `web/ide`: the builder page (editor+doors, preview over the standard loader, manifest form, build output, publish button). Features 001 (harness: Solid transform on the page + esbuild in Go), 002 (builder: drafts under the service root — the tick the user still moves), 003 (agent surface; q1 scripted, q2 open — no DOM, q3 measured) carried the arguments.

This phase is documentation only. From the plan ("Phase 7 — the close"):
- The security lines of 010 PRD section 4 land in README.md's list — read PRD section 4 and README.md's security/"This is not a sandbox" list, and add the IDE's lines in that list's voice (loopback-only, release denied by default, the agent runs with the service's authority, etc. — whatever section 4 actually says).
- `docs/overview.md`, `README.md`, `AGENTS.md`: the service and the `web/ide` rows — follow the close pattern of 005/007/008/009 (overview section-1 paragraph beside the others + features-table row; README: the mains count (five now: uireg, uireg-registry, uireg-playground, uireg-wasm... note uireg-wasm is not a server; count what the docs call mains — check the current text "four mains" and extend), the web/ packages count (four now), a built-paragraph in the library section; AGENTS.md: layout rows for web/ide and go/idecmd, the mains line).
- `docs/features/README.md`: 010's line still right; status paragraph (built, phases 1-7, phases 1-6 landed 2026-11-28, phase 7 today 2026-11-28); note 001/002/003's statuses too if the index speaks of them (they are now built-through-010 — their PRDs already say so; keep the index consistent).
- 010 PRD status: built (all seven phases, landed 2026-11-28), keeping the open notes (002's draft tick with the user; 003 q2 open; the browser hand passes).
- plan.md phase 7 ticks; also reconcile the plan's "Not in any phase" / Before-starting notes if any now read stale.

Rules: match each page's voice; STE where the page is STE; no path above this repo; never write sheafdb, mcomp, mstate, mproj, or stagecraft; align tables (md-table-fmt); run `task test` and `task web:typecheck` once at the end. Do NOT git add or commit.

Report back: files changed, test results, anything to review.
```

## What was done

**Files written/edited this turn:**

- `README.md`
- `docs/overview.md`
- `AGENTS.md`
- `docs/features/README.md`
- `docs/features/010-ide-mcp/prd.md`
- `docs/features/010-ide-mcp/plan.md`

**Commands run:**

- `git branch --show-current && pwd`
- `ls /home/garym/devel/sheafdb-workspace/uireg/docs/features/010-ide-mcp/ 2>/dev/null; ls /home/garym/`
- `git log --oneline -15 && git log --oneline --all | head -30`
- `ls /home/garym/devel/sheafdb-workspace/uireg/go/cmd /home/garym/devel/sheafdb-workspace/uireg/go/ide`
- `grep -n "ide" /home/garym/devel/sheafdb-workspace/uireg/Taskfile.yml | head -30`
- `grep -n "flag\.\|Flag(" /home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide.go | head -20; echo `
- `sed -n 1,80p /home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide.go`
- `git show 3c63061 --stat; echo =====; git show 70f64c1 --stat`
- `git show 70f64c1 --stat | head -30`
- `git show 70f64c1 -- docs/overview.md | head -80`
- `for f in 001-embed-coding-harness 002-component-builder 003-agent-harness; do echo "=== $f ==="; sed`
- `sed -n '95,135p' /home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide.go`
- `grep -n "AddTool\|mcp.NewServer\|toolName\|name:" /home/garym/devel/sheafdb-workspace/uireg/go/idecm`
- `sed -n '/Phase 5/,$p' /home/garym/devel/sheafdb-workspace/uireg/docs/features/009-wasm-registry/plan`
- `grep -m1 '"name"' /home/garym/devel/sheafdb-workspace/uireg/web/ide/package.json /home/garym/devel/s`
- `md-table-fmt README.md AGENTS.md docs/overview.md docs/features/README.md docs/features/010-ide-mcp/`
- `direnv exec . md-table-fmt README.md AGENTS.md docs/overview.md docs/features/README.md docs/feature`
- `direnv exec . repo-tools --help 2>&1 | head -30; ls /nix/store/lsna8fkjqr90ijby10hq602rfdnizfjb-repo`
- `direnv exec . repo-tools md-table-fmt README.md AGENTS.md docs/overview.md docs/features/README.md d`
- `git grep -n -i -E 'sheafdb|mcomp|mstate|mproj|stagecraft'; echo "grep exit: $?"`
- … and 4 more

**Report:**

Phase 7 (the close) of feature 010 is done: documentation only, six files edited, both checks green, nothing staged or committed.

**Branch verified**: `010-ide-mcp` in `/home/garym/devel/sheafdb-workspace/uireg`.

**Files changed**

- `/home/garym/devel/sheafdb-workspace/uireg/README.md`
  - "This is not a sandbox" gains the IDE's paragraph: four bullets, one per hole of PRD section 4 (builds-and-runs-what-a-caller-sends; preview on the IDE's origin, release only through the client; agent input is attacker content, with the 403-unless-`--allow-release` split; MCP as a new caller, loopback refusal as the whole defence).
  - "The fourth is built too: `uireg-ide`" paragraph beside the 007/008/009 ones in "The registry as a library": port 8101, `--registry`, drafts under `--root` (`./drafts`) in pack layout with the change counter, the publish walk, the agent surface, `/mcp` with eleven tools over the official SDK's streamable HTTP, `task ide:site`, the 503 placeholder.
  - "the four mains" is now "the five mains"; the parts table's `web/` row and the web-workspace paragraph now count four packages (`adl-runtime`, `adl-ui`, `playground`, `ide`).
- `/home/garym/devel/sheafdb-workspace/uireg/AGENTS.md` — layout row for `web/` ("two pages"), "`web/` holds four packages, and two of them are pages" with `go/cmd/uireg-ide` and `task ide:site`, "`go/cmd` holds the five mains" with `uireg-ide` added, a new "**`go/idecmd` is the IDE service**" paragraph, and 010's PRD added to the arguments list.
- `/home/garym/devel/sheafdb-workspace/uireg/docs/overview.md` — section-1 paragraph "The builder exists now, as a service of its own, and section 2's gap is closed for it" beside the other assemblies; 010 row in the section-5 table; "001, 002 and 003 are built, as the phases of feature 010" replaces the stale "001 can start as soon as…"; the closing line now counts four assemblies built.
- `/home/garym/devel/sheafdb-workspace/uireg/docs/features/README.md` — status paragraph: 010 built, all seven phases 2026-11-28 (1–6 the work, 7 the close), carrying 001/002/003 as its phases; browser hand pass of the preview named as the one open check; "011 and 012 follow on demand". 010's index line was already right and stands.
- `/home/garym/devel/sheafdb-workspace/uireg/docs/features/010-ide-mcp/prd.md` — status: phase 7 sentence, "**Built: all seven phases landed 2026-11-28.**", open notes kept (002's draft tick with the user; 003's questions 2 and 4; the browser hand pass of the preview).
- `/home/garym/devel/sheafdb-workspace/uireg/docs/features/010-ide-mcp/plan.md` — phase 7's three bullets ticked with landing notes; "Not in any phase" reconciled ("phase 4's evidence is in, and the tick still moves with the user").

**Checks**

- `task test` (go test + go vet, all packages): pass.
- `task web:typecheck` (all four web packages, `ide` included): pass.
- Tables aligned with `repo-tools md-table-fmt` (the shell has no bare `md-table-fmt`; it is a `repo-tools` subcommand).
- `git grep -i 'sheafdb|mcomp|mstate|mproj|stagecraft'`: no hit in any edited line. The matches that do exist are pre-existing false positives (`valueFromState`/`FormState` contain "mstate" case-insensitively) and tracked generated transcripts under `.prompts/history/` — worth the user's eye before the repo goes public, but outside this task.

**To review**

- The README sandbox section's IDE entry is a paragraph-plus-bullets rather than rows in the 13.x table, since the table enumerates the host PRD's numbered holes and the IDE's four lines come from 010's own PRD section 4.
- I called `uireg-ide` "the fourth assembly" in README/overview for symmetry with 007–009, with the qualifier that it is the one service that is a client of a registry rather than a registry.
- Per the subagent rules I did not write a `.prompts/output/` file; the top-level reply should carry that.

Nothing is staged; all work is in the working tree.

## Transcript

**22:36:30 · assistant**

→ **Bash** `git branch --show-current && pwd`

**22:36:30 · tool result**

```
010-ide-mcp
/home/garym/devel/sheafdb-workspace/uireg
```

**22:36:35 · assistant**

→ **Bash** `ls /home/garym/devel/sheafdb-workspace/uireg/docs/features/010-ide-mcp/ 2>/dev/null; ls /home/garym/devel/sheafdb-workspace/uireg/docs/features/`

**22:36:35 · tool result**

```
plan.md
prd.md
000-meta
001-embed-coding-harness
002-component-builder
003-agent-harness
004-feedback-recording
005-embeddable-library
007-registry-service
008-playground
009-wasm-registry
010-ide-mcp
011-cli
012-source-modules
AGENTS.md
CLAUDE.md
README.md
```

**22:36:35 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/README.md`

**22:36:35 · tool result**

```
1	# uireg
2	
3	**This repository is `uireg`: one Go binary that publishes a
4	component once per version, binds a scope key to a version, and
5	answers a page's resolve.** It began as a spike, and this page is the
6	findings that spike produced. The question it asked: can a page draw a
7	form with a component it fetches from a service it was told about by
8	URL? A page that draws a form from an ADL type at run time asks a
9	`CustomRegistry` before every recursion, and that registry was a table
10	in the page's own source. `uireg` replaces the table with a service.
11	[`docs/features/000-meta/prd-origin.md`](docs/features/000-meta/prd-origin.md)
12	records where the code came from.
13	
14	**All six findings are in.** "The six findings" below answers each
15	question of PRD section 14, and "What it would cost to take further"
16	ends the page.
17	
18	**The PRD this page cites is not in this repository.** The code began
19	as a spike in a private host repository, and its argument and its
20	checklist stay there;
21	[`docs/features/000-meta/prd-origin.md`](docs/features/000-meta/prd-origin.md)
22	says so. A citation below names a section of that PRD, and this page
23	restates every fac …
```

**22:36:39 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/docs/features/010-ide-mcp/prd.md`

**22:36:39 · tool result**

```
1	# 010-ide-mcp: the web IDE, and the MCP server
2	
3	This feature specifies **the IDE service**: a web-based place to
4	develop a component end to end — files, build, preview, publish — and
5	**an MCP server over the same operations**, so an agent develops a
6	component through the tools a person uses through the page.
7	
8	**It stands on three features that predate the breakup**, and is
9	their service: [001](../001-embed-coding-harness/prd.md) chose the
10	editor and the build that run inside the app,
11	[002](../002-component-builder/prd.md) is the builder page over them,
12	and [003](../003-agent-harness/prd.md) is the agent's tool surface.
13	This feature packages the three as one service of its own — beside
14	the registry service ([007](../007-registry-service/prd.md)) and the
15	playground ([008](../008-playground/prd.md)) — and adds the MCP
16	transport over 003's tools. Their arguments are settled there, not
17	here; their work lands here, as this plan's phases.
18	
19	**Status.** Reserved 2026-11-27, as a stub, in the breakup of the
20	proof-of-concept host; the PRD and [plan.md](plan.md) written later
21	the same day. The implementation
22	order is 005, then 00 …
```

**22:36:39 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/docs/features/010-ide-mcp/plan.md`

**22:36:40 · tool result**

```
1	# The IDE and the MCP server: implementation plan
2	
3	The checklist for [prd.md](prd.md). A bullet is ticked in the commit
4	that lands it. Each phase names the PRD that argues it: 001, 002 and
5	003 hold the arguments; this plan holds their work.
6	
7	## Legend
8	
9	- `[ ]` not started
10	- `[~]` in progress — the bullet says what is missing
11	- `[x]` done and tested
12	
13	## Before starting
14	
15	- [x] Read 001, 002 and 003 whole: their decisions are this plan's
16	      inputs, and two of 001's are open. Read whole 2026-11-28, before
17	      phase 1; their ticks stand as written.
18	- [x] 001's Solid-transform open (its section 3.2) is settled inside
19	      phase 2, in its order to try — done 2026-11-28, on the first
20	      rung. Tests-in-the-loop settled 2026-11-28, in phase 5, one
21	      phase after the door it was to precede: no test runner in the
22	      edit loop; the checks route and the preview carry the contract.
23	      001's tick holds the reasons, marked "(settled in the 010 run;
24	      review)".
25	
26	## Phase 1 — the skeleton [prd 1]
27	
28	- [x] `go/cmd/uireg-ide`: flags, the loopback refusal, the embedded
29	      page shell from `web/ide`, …
```

**22:36:43 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/docs/features/README.md`

**22:36:43 · tool result**

```
1	# The features of uireg
2	
3	One line per feature, in reading order, which is the dependency
4	order. A new feature adds its line here in the same change that
5	creates its directory. Read [`../overview.md`](../overview.md) first;
6	it is the argument that connects them.
7	
8	**The implementation order was 005, then 009, and both are built.**
9	005's seven phases landed 2026-11-27, and so did 007, the registry
10	service, all five phases, and 008, the playground, all four, the same
11	day. 009, the wasm registry, is built too: phases 1 to 4 landed
12	2026-11-27 and phase 5, the measurements and the close, on
13	2026-11-28; the browser hand pass of its proof page is the one open
14	check. The work now moves to the host repository, whose page embeds
15	the wasm module; 010 to 012 follow on demand, in no set order. The
16	features are flat — no feature is an umbrella over others. 006 was the one
17	proof-of-concept host — an HTTPS server, an adl-ui editor and
18	playground, four store gestures in one binary — split on 2026-11-27
19	into a feature per piece, 007 to 012; its directory is gone and its
20	number is retired.
21	
22	| nnn | feature …
```

**22:36:43 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/docs/overview.md`

**22:36:43 · tool result**

```
1	# uireg, cradle to grave
2	
3	This page is the discussion: what `uireg` is today, what "cradle to
4	grave" would mean, and which parts a builder inside the app would add.
5	It **decides nothing** — each decision it raises belongs to a feature
6	under [features/](features/), and the research behind the new parts is
7	under [kb/](kb/). Written 2026-11-26.
8	
9	## 1. What uireg is today
10	
11	One Go binary that is a **component registry** and everything around
12	it: `serve` runs the registry and its pages, `new` writes a
13	component's starting directory, `publish` ships a version, `bind`
14	points a scope key at it, and the page resolves, fetches, hash-checks
15	and runs the component from a blob URL. A version is immutable; a
16	binding is not; the scope keys fall back from `user:` through `role:`
17	and `flag:` to the bare type. The host repository's feature
18	`071-spike-uireg` built it and measured it; `uireg/README.md`
19	is the findings page.
20	
21	The lifecycle it covers, and where each step runs:
22	
23	| step    | what happens                                | where it runs        |
24	|---------|---------------------------------------------|----------------------|
25 …
```

**22:36:55 · assistant**

Now let me read the current AGENTS.md on this branch (the system-reminder copy may be stale) and check the 009 close commit for the pattern.

**22:36:56 · assistant**

→ **Read** `/home/garym/devel/sheafdb-workspace/uireg/AGENTS.md`

**22:36:56 · tool result**

```
1	# uireg
2	
3	**One Go binary that is a component registry, and everything around
4	it.** `serve` runs the registry and its pages, `new` writes a
5	component's starting directory, `publish` ships a version, and `bind`
6	points a scope key at it. A page asks the registry which component
7	answers a type, then fetches it, checks its hash, and runs it from a
8	blob URL. A version is immutable; a binding is not.
9	[docs/overview.md](docs/overview.md) is the discussion, and
10	[README.md](README.md) is the findings page the registry was built
11	from.
12	
13	**This is not a sandbox.** A component runs with the page's full
14	authority, and the service has no auth. Read README.md, "This is not a
15	sandbox", before you run anything or publish anything.
16	
17	## The layout
18	
19	| path            | what it holds                                           |
20	|-----------------|---------------------------------------------------------|
21	| `go/`           | the registry, the CLI, the scaffold; its own `go.work`  |
22	| `adl/uireg.adl` | the protocol, generated to Go and to TypeScript         |
23	| `web/`          | the page workspace: the runtime, adl-ui, the playground |
24	| `exampl …
```

**22:36:57 · assistant**

→ **Bash** `git log --oneline -15 && git log --oneline --all | head -30`

**22:36:57 · tool result**

```
14c49ec feature 010 phase 6: the MCP transport
0f090c6 feature 010 phase 5: the agent surface
8f31704 feature 010 phase 4: the drafts and the publish flow
d42ce8a feature 010 phase 3: the builder page
f994af6 feature 010 phase 2: the harness — editor and build route
b95abfc feature 010 phase 1: the IDE skeleton
70f64c1 feature 009 phase 5: the measurements and the close
a2b2f26 feature 009 phase 4: the glue and the proof page
96dabaf feature 009 phase 3: the upstream slot
75f1861 feature 009 phase 2: the wasm API
eaf62f7 feature 009 phase 1: the wasm build
3c63061 feature 008 phase 4: the close — the playground in the docs
63c2879 feature 008 phase 3: the loader and the registry bar
6efaa28 feature 008 phase 2: the uireg-playground service
295187e feature 008 phase 1: the playground page
14c49ec feature 010 phase 6: the MCP transport
0f090c6 feature 010 phase 5: the agent surface
8f31704 feature 010 phase 4: the drafts and the publish flow
d42ce8a feature 010 phase 3: the builder page
f994af6 feature 010 phase 2: the harness — editor and build route
b95abfc feature 010 phase 1: the IDE skeleton
70f64c1 feature 009 phase 5: the measurements and the close
a2b2f26 feature 009 ph …
```

**22:37:07 · assistant**

→ **Bash** `ls /home/garym/devel/sheafdb-workspace/uireg/go/cmd /home/garym/devel/sheafdb-workspace/uireg/go/idecmd /home/garym/devel/sheafdb-workspace/uireg/web /home/gary …`

**22:37:07 · tool result**

```
/home/garym/devel/sheafdb-workspace/uireg/go/cmd:
uireg
uireg-ide
uireg-playground
uireg-registry
uireg-wasm

/home/garym/devel/sheafdb-workspace/uireg/go/idecmd:
agent.go
agent_test.go
build.go
build_test.go
drafts.go
drafts_test.go
ide.go
ide_test.go
mcp.go
mcp_test.go
publish.go
publish_test.go
scaffold.go
scaffold_test.go
site
testdata

/home/garym/devel/sheafdb-workspace/uireg/web:
adl-runtime
adl-ui
ide
node_modules
playground
pnpm-lock.yaml
pnpm-workspace.yaml
tsconfig.base.json

/home/garym/devel/sheafdb-workspace/uireg/web/ide:
dist
index.html
node_modules
package.json
samples
scripts
src
test
tsconfig.json
vite.config.ts
vitest.config.ts
```

**22:37:08 · assistant**

→ **Bash** `grep -n "ide" /home/garym/devel/sheafdb-workspace/uireg/Taskfile.yml | head -30`

**22:37:08 · tool result**

```
4:# time. README.md beside this file is the page, and the prd sections
29:  BIN_IDE: ../bin/uireg-ide
47:  # placeholder.html beside it is committed.
59:  # pattern as PLAYGROUND_SITE, built by the ide:site task. This path
61:  IDE_SITE: go/idecmd/site
68:  # project. A host repository that includes this Taskfile overrides
72:  # **The `default` function is what makes the override work.** A var
93:    # **It writes the Go side alone.** A host page that reads this
108:    desc: "The Go side: go test and go vet"
174:    # go/registry's fixture with its bindings beside it, and a tampered
195:    # component is built the way a person outside this project builds
242:    # which path serves them. The copy lands beside the committed
257:  ide:site:
258:    desc: Build web/ide into the IDE binary's embedded site
261:    # care which path serves them. The copy lands beside the committed
269:      - pnpm --dir web/ide build
272:      - cp -R web/ide/dist/. {{.IDE_SITE}}/page/
274:        echo "ide:site: the page is in {{.IDE_SITE}}/page; the build task puts it in the binary"
277:    desc: Build the uireg, uireg-registry, uireg-playground and uireg-ide binaries into uireg/bin
292:    # uireg- …
```

**22:37:12 · assistant**

→ **Bash** `grep -n "flag\.\|Flag(" /home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide.go | head -20; echo ---; grep -rn "insecure" /home/garym/devel/sheafdb-workspace …`

**22:37:13 · tool result**

```
106:	AllowRelease             bool   `opts:"name=allow-release,short=-" help:"Open the agent surface's release door: POST /v1/drafts/{id}/release may then publish and bind through the service's client. Without the flag the route answers 403 — release is a right the agent's edit loop does not hold (003's publish-rights decision). The page's own publish door does not read this flag."`
---
/home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide_test.go:201:// or localhost, or the insecure flag.
/home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide_test.go:206:		insecure bool
/home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide_test.go:217:		{name: "every interface, with the flag", addr: "0.0.0.0:8101", insecure: true, ok: true},
/home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide_test.go:218:		{name: "a name, with the flag", addr: "uireg.example:8101", insecure: true, ok: true},
/home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide_test.go:222:			var err = checkAddr("uireg-ide", c.addr, c.insecure)
/home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide_test.go:224:				t.Fatalf("checkAddr(%q, %v) refused it: %v", c.addr, c.insecure, err)
/home/garym/devel/sheafdb-workspac …
```

**22:37:13 · assistant**

→ **Bash** `sed -n 1,80p /home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide.go`

**22:37:13 · tool result**

```
// Package idecmd is `uireg-ide`: the IDE service's skeleton — the
// page shell, served from the binary, and the registry client behind
// it. docs/features/010-ide-mcp/prd.md section 1 is the argument.
//
// The page is `web/ide`'s build, embedded as the playground's page is
// (go/playgroundcmd): the built sub-directory is gitignored, and the
// committed placeholder.html answers 503 where the binary was built
// without it.
//
// The page learns its registry from GET /config.json, which carries
// `--registry`. The page does not ask the registry itself: the
// service holds the one registry client, and the page asks the
// service. GET /v1/bindings.json here answers the registry's binding
// table, read through that client, so the type picker knows what a
// component could answer. PRD section 4 is why the client sits
// server-side: release and registry traffic cross through the
// service's client, not through the page.
//
// **The loopback refusal applies**, PRD section 1: the service will
// build and run what a caller sends, and it holds a client that can
// publish, so a non-loopback listen needs
// `--insecure-anyone-may-publish` — same name, same warning as
// `uire …
```

**22:37:30 · assistant**

Let me look at how the 008 and 009 closes edited the docs, to match the pattern.

**22:37:31 · assistant**

→ **Bash** `git show 3c63061 --stat; echo =====; git show 70f64c1 --stat`

**22:37:31 · tool result**

```
Exit code 1
commit 3c63061a68c6bdafdd169eee5ad58323af32b2ae
Author: Gary Millers <gm@wx.io>
Date:   Fri Nov 27 22:04:14 2026 +1100

    feature 008 phase 4: the close — the playground in the docs
    
    The playground beside the services in overview.md, README.md and
    AGENTS.md; web/ holds three packages. The PRD status says built;
    all four phases landed.
    
    Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>

 AGENTS.md                            | 45 +++++++++++++++++--------------
 README.md                            | 52 +++++++++++++++++++++++++-----------
 docs/features/008-playground/plan.md | 10 ++++---
 docs/features/008-playground/prd.md  | 38 +++++++++++++-------------
 docs/features/README.md              |  9 ++++---
 docs/overview.md                     | 14 +++++++++-
 6 files changed, 104 insertions(+), 64 deletions(-)
(eval):1: ==== not found
```

**22:37:34 · assistant**

→ **Bash** `git show 70f64c1 --stat | head -30`

**22:37:34 · tool result**

```
commit 70f64c12f0adff7bc8b22037bb83cd03700fd600
Author: Gary Millers <gm@wx.io>
Date:   Sat Nov 28 20:51:54 2026 +1100

    feature 009 phase 5: the measurements and the close
    
    The four numbers of PRD section 5, measured on the widget fixture
    under Node 24: 13.4 MB raw / 3.45 MB gzip -9; ~147 ms cold init;
    0.40 ms warm resolve (the service answers 0.93 over loopback);
    codec parity byte-for-byte. TinyGo stays closed. The module in the
    docs beside the assemblies.
    
    Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>

 AGENTS.md                               | 20 +++++----
 README.md                               | 32 +++++++++++++--
 docs/features/009-wasm-registry/plan.md | 17 +++++---
 docs/features/009-wasm-registry/prd.md  | 73 +++++++++++++++++++++++++--------
 docs/features/README.md                 | 14 ++++---
 docs/overview.md                        | 17 +++++++-
 6 files changed, 134 insertions(+), 39 deletions(-)
```

**22:37:34 · assistant**

→ **Bash** `git show 70f64c1 -- docs/overview.md | head -80`

**22:37:34 · tool result**

```
commit 70f64c12f0adff7bc8b22037bb83cd03700fd600
Author: Gary Millers <gm@wx.io>
Date:   Sat Nov 28 20:51:54 2026 +1100

    feature 009 phase 5: the measurements and the close
    
    The four numbers of PRD section 5, measured on the widget fixture
    under Node 24: 13.4 MB raw / 3.45 MB gzip -9; ~147 ms cold init;
    0.40 ms warm resolve (the service answers 0.93 over loopback);
    codec parity byte-for-byte. TinyGo stays closed. The module in the
    docs beside the assemblies.
    
    Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>

diff --git a/docs/overview.md b/docs/overview.md
index ec08a21..741337a 100644
--- a/docs/overview.md
+++ b/docs/overview.md
@@ -67,6 +67,19 @@ the page's own URL, and the bar names each loaded component with the
 store that answered. The in-tab compiler waits on the adl-go release
 of `adlc`; until then the source pane is read-only.
 
+**The registry runs in the page now, with no server behind it.**
+Feature 009 built the third assembly: `uireg.wasm`, the same library
+compiled to WebAssembly, loaded by a page beside two files of glue —
+`task wasm` builds the three into `go/cmd/uireg-wasm/dist/`. The page
+feeds it stores as data: ar …
```

**22:37:40 · assistant**

→ **Bash** `for f in 001-embed-coding-harness 002-component-builder 003-agent-harness; do echo "=== $f ==="; sed -n '1,40p' /home/garym/devel/sheafdb-workspace/uireg/docs/f …`

**22:37:41 · tool result**

```
=== 001-embed-coding-harness ===
18:**Status.** Written 2026-11-26, as a stub: the concerns are named and
19-the defaults ticked where the research supports one; the open
20-decisions say what would move them. Built 2026-11-28, as phase 2 of
21-[010-ide-mcp](../010-ide-mcp/plan.md): the editor is
22-`web/ide/src/Editor.tsx`, the transform is `web/ide/src/transform.ts`,
23-and the build route is `go/idecmd/build.go`. The Solid-transform open
24-of section 3.2 settled on its first rung (the evidence is there), and
25-questions 1 and 2 are answered under section 1. Tests in the loop
26-settled 2026-11-28, in 010's phase 5: no test runner in the edit loop;
27-the checks route and the preview carry the contract, and the tick
28-under "tests in the loop" holds the reasons.
29-
30-## Decisions at a glance
=== 002-component-builder ===
15:**Status.** Written 2026-11-26, as a stub. Sections 1 to 3 — the
16-panes, the doors, the preview — were built in the 010 run (its phase
17-3), 2026-11-28, on the IDE service's own page rather than a
18-`/builder/` route of the registry binary; the annotated ticks below
19-say what moved. The draft store (section 4) and the publish flow
20-(section 5) …
```

**22:37:51 · assistant**

→ **Bash** `sed -n '95,135p' /home/garym/devel/sheafdb-workspace/uireg/go/idecmd/ide.go`

**22:37:51 · tool result**

```
// is revalidate, not "do not store": a member with an ETag answers 304
// to If-None-Match, and the bytes stay where they are.
const pageCacheControl = "no-cache"

// Cmd is `uireg-ide`: the flags of 010 prd section 1.
type Cmd struct {
	Addr                     string `opts:"short=a,env=UIREG_IDE_ADDR" help:"Host:port to listen on. It must be loopback — 127.0.0.1, ::1 or localhost — unless --insecure-anyone-may-publish is given: the service will build and run what a caller sends, and it holds a client that can publish to its registry."`
	Registry                 string `opts:"short=r,env=UIREG_URL" help:"The /v1/ base the service's client speaks to. The page reads it at /config.json, and the service answers the registry's binding table at /v1/bindings.json through its own client."`
	Root                     string `opts:"short=-,env=UIREG_IDE_ROOT" help:"The drafts directory: one sub-directory per draft, the file set plus the last build (010 prd section 2). It is made by the first write. Each draft is inspectable, plain files in uireg pack's own layout."`
	HostPackage              string `opts:"name=host-package,short=-,env=UIREG_HOST_PACKAGE" help:"The host page's import map …
```

**22:37:52 · assistant**

→ **Bash** `grep -n "AddTool\|mcp.NewServer\|toolName\|name:" /home/garym/devel/sheafdb-workspace/uireg/go/idecmd/mcp.go | head -30`

**22:37:52 · tool result**

```
141:	var srv = mcp.NewServer(&mcp.Implementation{
145:	mcp.AddTool(srv, &mcp.Tool{
152:	mcp.AddTool(srv, &mcp.Tool{
186:	mcp.AddTool(srv, &mcp.Tool{
193:	mcp.AddTool(srv, &mcp.Tool{
210:	mcp.AddTool(srv, &mcp.Tool{
227:	mcp.AddTool(srv, &mcp.Tool{
234:	mcp.AddTool(srv, &mcp.Tool{
241:	mcp.AddTool(srv, &mcp.Tool{
248:	mcp.AddTool(srv, &mcp.Tool{
255:	mcp.AddTool(srv, &mcp.Tool{
262:	mcp.AddTool(srv, &mcp.Tool{
```

**22:38:16 · assistant**

I have the facts. Let me check how 009's plan ticked its close phase, and see README's library section lines I'll extend.

**22:38:18 · assistant**

→ **Bash** `sed -n '/Phase 5/,$p' /home/garym/devel/sheafdb-workspace/uireg/docs/features/009-wasm-registry/plan.md | head -50`

**22:38:19 · tool result**

```
## Phase 5 — the measurements and the close

- [x] The four numbers of PRD section 5, measured on the public
      examples, recorded in the PRD. Measured 2026-11-28 on the
      widget fixture, under Node v24.22.2; PRD section 5 holds each
      number and its method. The trimming flags were measured and not
      applied: `-trimpath -ldflags="-s -w"` saves 2.3% raw, which
      does not pay for a non-standard build line. The size does not
      open the TinyGo task.
- [x] `docs/overview.md`: the module beside the assemblies.
- [x] `README.md` and `AGENTS.md`: the layout rows for `go/cmd` and
      the wasm output.
- [x] The feature's line in `docs/features/README.md` is still right.
      Checked 2026-11-28; the status paragraph now counts 009 among
      the built.

## Not in any phase

- The host page's embedding: the host repository's feature.
- TinyGo: opened only if phase 5's first number offends, as its own
  task.
- Write federation; a service; the IDE; the CLI.
```

**22:39:21 · assistant**

→ **Bash** `grep -m1 '"name"' /home/garym/devel/sheafdb-workspace/uireg/web/ide/package.json /home/garym/devel/sheafdb-workspace/uireg/web/playground/package.json`

**22:39:21 · tool result**

```
/home/garym/devel/sheafdb-workspace/uireg/web/playground/package.json:  "name": "@uireg/playground",
/home/garym/devel/sheafdb-workspace/uireg/web/ide/package.json:  "name": "@uireg/ide",
```

**22:39:24 · assistant**

All facts gathered. Now I edit README.md — the sandbox list first.

**22:39:31 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/README.md`

**22:39:31 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/README.md has been updated successfully. (file state is current in your context — no need to Read it back)
```

**22:39:35 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/README.md`

**22:39:35 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/README.md has been updated successfully. (file state is current in your context — no need to Read it back)
```

**22:39:38 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/README.md`

**22:39:38 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/README.md has been updated successfully. (file state is current in your context — no need to Read it back)
```

**22:39:40 · assistant**

Now the mains count and the fourth built paragraph in README's library section.

**22:39:42 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/README.md`

**22:39:42 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/README.md has been updated successfully. (file state is current in your context — no need to Read it back)
```

**22:39:50 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/README.md`

**22:39:50 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/README.md has been updated successfully. (file state is current in your context — no need to Read it back)
```

**22:39:53 · assistant**

README done. Now docs/overview.md — the section-1 paragraph, the features table row, and the closing paragraph.

**22:40:00 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/docs/overview.md`

**22:40:00 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/docs/overview.md has been updated successfully. (file state is current in your context — no need to Read it back)
```

**22:40:06 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/docs/overview.md`

**22:40:06 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/docs/overview.md has been updated successfully. (file state is current in your context — no need to Read it back)
```

**22:40:11 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/docs/overview.md`

**22:40:11 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/docs/overview.md has been updated successfully. (file state is current in your context — no need to Read it back)
```

**22:40:14 · assistant**

Now AGENTS.md — the layout row, the web packages paragraph, and the mains paragraph.

**22:40:15 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/AGENTS.md`

**22:40:16 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/AGENTS.md has been updated successfully. (file state is current in your context — no need to Read it back)
```

**22:40:20 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/AGENTS.md`

**22:40:20 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/AGENTS.md has been updated successfully. (file state is current in your context — no need to Read it back)
```

**22:40:31 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/AGENTS.md`

**22:40:31 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/AGENTS.md has been updated successfully. (file state is current in your context — no need to Read it back)
```

**22:40:33 · assistant**

Now docs/features/README.md — the status paragraph.

**22:40:38 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/docs/features/README.md`

**22:40:38 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/docs/features/README.md has been updated successfully. (file state is current in your context — no need to Read it back)
```

**22:40:41 · assistant**

Now the 010 PRD status paragraph and the plan's phase 7 ticks.

**22:40:45 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/docs/features/010-ide-mcp/prd.md`

**22:40:45 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/docs/features/010-ide-mcp/prd.md has been updated successfully. (file state is current in your context — no need to Read it back)
```

**22:40:53 · assistant**

→ **Edit** `/home/garym/devel/sheafdb-workspace/uireg/docs/features/010-ide-mcp/plan.md`

**22:40:53 · tool result**

```
The file /home/garym/devel/sheafdb-workspace/uireg/docs/features/010-ide-mcp/plan.md has been updated successfully. (file state is current in your context — no need to Read it back)
```

**22:40:58 · assistant**

Now align the tables and run the closed-source guard.

**22:41:00 · assistant**

→ **Bash** `md-table-fmt README.md AGENTS.md docs/overview.md docs/features/README.md docs/features/010-ide-mcp/prd.md docs/features/010-ide-mcp/plan.md && git grep -n -i - …`

**22:41:00 · tool result**

```
(eval):1: command not found: md-table-fmt
grep-exit=127
```

**22:41:06 · assistant**

→ **Bash** `direnv exec . md-table-fmt README.md AGENTS.md docs/overview.md docs/features/README.md docs/features/010-ide-mcp/prd.md docs/features/010-ide-mcp/plan.md`

**22:41:06 · tool result**

```
Exit code 1
[0mdirenv: loading ~/devel/sheafdb-workspace/uireg/.envrc
[0mdirenv: using flake
[0mdirenv: nix-direnv: Using cached dev shell
[31mdirenv: error command 'md-table-fmt' not found on PATH '/nix/store/5j9kcqrnk2si1629n09x46w1aq3jpyq1-uireg-aliases/bin:/nix/store/61x24n3w879ayzpcjzijqsg1pc2lvavy-patchelf-0.15.2/bin:/nix/store/ii6p6kc1brz3vycqg88q4zb4xd2dmqwp-gcc-wrapper-16.2.0/bin:/nix/store/rp1zq1p0rjfdg99rb2cfs14871y6cqaj-gcc-16.2.0/bin:/nix/store/53wag47axb3bjnwn0imzksh4c9w3mgx7-glibc-2.44-57-bin/bin:/nix/store/a50ml7za6h61m4mv4cdbvkl33c6sx5yn-coreutils-9.12/bin:/nix/store/vpk4jmp902lmp1jgv9k9265hvybh8b1p-binutils-wrapper-2.46/bin:/nix/store/45qppvrgigcmyjina7a6p82f2pf5kzmr-binutils-2.46/bin:/nix/store/1cp23sx5a9y5pdkl8qrdvqybrlyrygfd-adl-1.2.3/bin:/nix/store/6pavbn9myjkx0djx70hm7q4rdrv7q2iw-go-1.27.3/bin:/nix/store/r4j6r76czbmqqyslbpzcwbpqllg4cpf1-go-task-3.53.1/bin:/nix/store/3kfmdqn711fqcc2y1qnjssancqf7b36l-nodejs-24.22.2/bin:/nix/store/1j41hl0nswr4bddcf2xmpapn80crycsf-pnpm-12.9.0/bin:/nix/store/axixlkik2hbcy4n8xrmcpnj4aq48gxvb-prek-0.5.11/bin:/nix/store/xkhki4941v7nzqczl6z7h9h8va1pkax8-direnv-2.38.2/bin:/nix/store/lsna8fkjqr90ijby10hq602rfdnizfjb-repo-tools-0.1.0 …
```

**22:41:11 · assistant**

→ **Bash** `direnv exec . repo-tools --help 2>&1 | head -30; ls /nix/store/lsna8fkjqr90ijby10hq602rfdnizfjb-repo-tools-0.1.0/bin`

**22:41:13 · tool result**

```
[0mdirenv: loading ~/devel/sheafdb-workspace/uireg/.envrc
[0mdirenv: using flake
[0mdirenv: nix-direnv: Using cached dev shell

  Usage: repo-tools [options] <command>

  The small programs a repository runs on itself.

  Options:
  --help, -h       display help

  Completion options:
  --install, -i    install bash-completion
  --uninstall, -u  uninstall bash-completion

  Commands:
  · features               The feature loop over the standing worktrees; bare, it prints the loop.
  · md-table-fmt           Align the tables in Markdown files.
  · notify                 The Claude Code hook: turn the end of a turn into a chat message.
  · plan-report            Count the open and done tasks of the Markdown files under a directory,
                           per feature.
  · prompt-history-guard   The prek hook: keep .prompts/ and .prompt-history/ in commits of their
                           own.
  · prompt-history-meta    Rebuild .prompt-history/meta-info.csv from the entries on disk.
  · prompt-history-record  The Claude Code Stop hook: write a prompt-history entry for the last
                           turn.
  · tmux                   Make, attach to or kill a tmux s …
```

**22:41:16 · assistant**

→ **Bash** `direnv exec . repo-tools md-table-fmt README.md AGENTS.md docs/overview.md docs/features/README.md docs/features/010-ide-mcp/prd.md docs/features/010-ide-mcp/pl …`

**22:41:17 · tool result**

```
README.md: 23 tables aligned
AGENTS.md: 2 tables aligned
```

**22:41:20 · assistant**

Tables aligned. Now the closed-source grep and the two checks.

**22:41:21 · assistant**

→ **Bash** `git grep -n -i -E 'sheafdb|mcomp|mstate|mproj|stagecraft'; echo "grep exit: $?"`

**22:41:22 · tool result**

```
.prompts/history/000-meta-aliases/001-20261127-1711-the-completion-for-repo-tools-are-not-being-inst.md:32:look at ../sheafdb at the .envrc and flake
.prompts/history/000-meta-aliases/001-20261127-1711-the-completion-for-repo-tools-are-not-being-inst.md:55:- `cd /home/garym/devel/sheafdb-workspace/sheafdb 2>/dev/null && ls -a | head -40 && echo "=== .envrc =`
.prompts/history/000-meta-aliases/001-20261127-1711-the-completion-for-repo-tools-are-not-being-inst.md:90:I read `../sheafdb/.envrc` and took its split: direnv writes a completion script, one `~/.zshrc` block sources it. I added the part that repository does not have — the file clears itself on the way out.
.prompts/history/000-meta-aliases/002-20261127-1717-are-you-to-implement-005.md:37:- `cd /home/garym/devel/sheafdb-workspace && git worktree list 2>/dev/null; ls`
.prompts/output/20261127-1710__000-meta-aliases__envrc-tab-completions.md:5:I read `../sheafdb/.envrc` and took its split: direnv writes a
README.md:238:`valueFromState` says which box and what the bound is; it does not
README.md:1250:host's value pane shows what the component's `valueFromState`
docs/tutorial.md:256:      valueFromState: (s) => { /* each channe …
```

**22:41:31 · assistant**

→ **Bash** `direnv exec . task test 2>&1 | tail -15`

**22:41:34 · tool result**

```
ok  	uireg/keys	(cached)
?   	uireg/listcmd	[no test files]
?   	uireg/newcmd	[no test files]
ok  	uireg/pack	(cached)
?   	uireg/packcmd	[no test files]
ok  	uireg/playgroundcmd	(cached)
?   	uireg/publishcmd	[no test files]
ok  	uireg/registry	(cached)
ok  	uireg/registry/upstream	(cached)
ok  	uireg/scaffold	(cached)
ok  	uireg/seed	(cached)
ok  	uireg/servecmd	(cached)
ok  	uireg/server	(cached)
ok  	uireg/store	(cached)
task: [test] go vet ./...
```

**22:41:37 · assistant**

→ **Bash** `direnv exec . task web:typecheck 2>&1 | tail -8`

**22:41:45 · tool result**

```
adl-runtime typecheck$ tsc --noEmit -p tsconfig.json
adl-runtime typecheck: Done
adl-ui typecheck$ tsc --noEmit -p tsconfig.json
adl-ui typecheck: Done
playground typecheck$ tsc --noEmit -p tsconfig.json
ide typecheck$ tsc --noEmit -p tsconfig.json
playground typecheck: Done
ide typecheck: Done
```

**22:41:48 · assistant**

Both checks pass. Let me review the final diff.

**22:41:49 · assistant**

→ **Bash** `git diff --stat; echo ---; git diff docs/features/README.md docs/overview.md | head -120`

**22:41:49 · tool result**

```
AGENTS.md                         | 57 +++++++++++++++++++-------------
 README.md                         | 68 ++++++++++++++++++++++++++++++++++-----
 docs/features/010-ide-mcp/plan.md | 18 +++++++----
 docs/features/010-ide-mcp/prd.md  | 11 +++++--
 docs/features/README.md           |  9 ++++--
 docs/overview.md                  | 27 +++++++++++++---
 6 files changed, 145 insertions(+), 45 deletions(-)
---
diff --git a/docs/features/README.md b/docs/features/README.md
index 904c6ae..d0281d0 100644
--- a/docs/features/README.md
+++ b/docs/features/README.md
@@ -11,8 +11,13 @@ service, all five phases, and 008, the playground, all four, the same
 day. 009, the wasm registry, is built too: phases 1 to 4 landed
 2026-11-27 and phase 5, the measurements and the close, on
 2026-11-28; the browser hand pass of its proof page is the one open
-check. The work now moves to the host repository, whose page embeds
-the wasm module; 010 to 012 follow on demand, in no set order. The
+check. 010, the IDE and the MCP server, is built too: all seven
+phases landed 2026-11-28 — phases 1 to 6 the work, phase 7 the close
+— and it carried 001, 002 and 003 with it, so those three are built
+as it …
```

**22:42:01 · assistant**

→ **Bash** `git status --short`

**22:42:01 · tool result**

```
M AGENTS.md
 M README.md
 M docs/features/010-ide-mcp/plan.md
 M docs/features/010-ide-mcp/prd.md
 M docs/features/README.md
 M docs/overview.md
?? .prompts/history/main/
?? .prompts/output/20261127-1721__000-meta-aliases__feature-order-prd-readiness.md
?? .prompts/output/20261127-1914__000-meta-aliases__ready-feature-prds-plans.md
?? .prompts/output/20261127-2039__005-embeddable-library__implement-feature-005.md
?? .prompts/output/20261127-2122__007-registry-service__implement-feature-007.md
?? .prompts/output/20261127-2204__008-playground__implement-feature-008.md
?? .prompts/output/20261128-2051__009-wasm-registry__implement-feature-009.md
```

**22:42:24 · assistant**

Phase 7 (the close) of feature 010 is done: documentation only, six files edited, both checks green, nothing staged or committed.

**Branch verified**: `010-ide-mcp` in `/home/garym/devel/sheafdb-workspace/uireg`.

**Files changed**

- `/home/garym/devel/sheafdb-workspace/uireg/README.md`
  - "This is not a sandbox" gains the IDE's paragraph: four bullets, one per hole of PRD section 4 (builds-and-runs-what-a-caller-sends; preview on the IDE's origin, release only through the client; agent input is attacker content, with the 403-unless-`--allow-release` split; MCP as a new caller, loopback refusal as the whole defence).
  - "The fourth is built too: `uireg-ide`" paragraph beside the 007/008/009 ones in "The registry as a library": port 8101, `--registry`, drafts under `--root` (`./drafts`) in pack layout with the change counter, the publish walk, the agent surface, `/mcp` with eleven tools over the official SDK's streamable HTTP, `task ide:site`, the 503 placeholder.
  - "the four mains" is now "the five mains"; the parts table's `web/` row and the web-workspace paragraph now count four packages (`adl-runtime`, `adl-ui`, `playground`, `ide`).
- `/home/garym/devel/sheafdb-workspace/uireg/AGENTS.md` — layout row for `web/` ("two pages"), "`web/` holds four packages, and two of them are pages" with `go/cmd/uireg-ide` and `task ide:site`, "`go/cmd` holds the five mains" with `uireg-ide` added, a new "**`go/idecmd` is the IDE service**" paragraph, and 010's PRD added to the arguments list.
- `/home/garym/devel/sheafdb-workspace/uireg/docs/overview.md` — section-1 paragraph "The builder exists now, as a service of its own, and section 2's gap is closed for it" beside the other assemblies; 010 row in the section-5 table; "001, 002 and 003 are built, as the phases of feature 010" replaces the stale "001 can start as soon as…"; the closing line now counts four assemblies built.
- `/home/garym/devel/sheafdb-workspace/uireg/docs/features/README.md` — status paragraph: 010 built, all seven phases 2026-11-28 (1–6 the work, 7 the close), carrying 001/002/003 as its phases; browser hand pass of the preview named as the one open check; "011 and 012 follow on demand". 010's index line was already right and stands.
- `/home/garym/devel/sheafdb-workspace/uireg/docs/features/010-ide-mcp/prd.md` — status: phase 7 sentence, "**Built: all seven phases landed 2026-11-28.**", open notes kept (002's draft tick with the user; 003's questions 2 and 4; the browser hand pass of the preview).
- `/home/garym/devel/sheafdb-workspace/uireg/docs/features/010-ide-mcp/plan.md` — phase 7's three bullets ticked with landing notes; "Not in any phase" reconciled ("phase 4's evidence is in, and the tick still moves with the user").

**Checks**

- `task test` (go test + go vet, all packages): pass.
- `task web:typecheck` (all four web packages, `ide` included): pass.
- Tables aligned with `repo-tools md-table-fmt` (the shell has no bare `md-table-fmt`; it is a `repo-tools` subcommand).
- `git grep -i 'sheafdb|mcomp|mstate|mproj|stagecraft'`: no hit in any edited line. The matches that do exist are pre-existing false positives (`valueFromState`/`FormState` contain "mstate" case-insensitively) and tracked generated transcripts under `.prompts/history/` — worth the user's eye before the repo goes public, but outside this task.

**To review**

- The README sandbox section's IDE entry is a paragraph-plus-bullets rather than rows in the 13.x table, since the table enumerates the host PRD's numbered holes and the IDE's four lines come from 010's own PRD section 4.
- I called `uireg-ide` "the fourth assembly" in README/overview for symmetry with 007–009, with the qualifier that it is the one service that is a client of a registry rather than a registry.
- Per the subagent rules I did not write a `.prompts/output/` file; the top-level reply should carry that.

Nothing is staged; all work is in the working tree.
