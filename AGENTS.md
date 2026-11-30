# uireg

**One Go binary that is a component registry, and everything around
it.** `serve` runs the registry and its pages, `new` writes a
component's starting directory, `publish` ships a version, and `bind`
points a scope key at it. A page asks the registry which component
answers a type, then fetches it, checks its hash, and runs it from a
blob URL. A version is immutable; a binding is not.
[docs/overview.md](docs/overview.md) is the discussion, and
[README.md](README.md) is the findings page the registry was built
from.

**This is not a sandbox.** A component runs with the page's full
authority, and the service has no auth. Read README.md, "This is not a
sandbox", before you run anything or publish anything.

## The layout

| path            | what it holds                                         |
|-----------------|-------------------------------------------------------|
| `go.mod`        | the one module, `github.com/wxio/uireg`, at the root  |
| `registry/`     | the library: the `registry` package and its parts     |
| `cmd/`          | the four mains and the opts subcommand packages       |
| `adl/uireg.adl` | the protocol, generated to Go and to TypeScript       |
| `web/`          | the page workspace: the runtime, adl-ui, two pages    |
| `example/`      | three component packages, each a pnpm workspace       |
| `proof/`        | the loader proof: a page, with no registry behind it  |
| `proof-wasm/`   | the wasm proof: the module in a page, no registry     |
| `docs/`         | this repository's docs tree                           |
| `deploy/`       | the image and a compose file; `README.md` is its page |

**`web/` holds four packages, and two of them are pages.**
`adl-runtime` is the generated ADL runtime, `adl-ui` draws a form
from a type, `playground` is the page that shows the two, and `ide`
is the builder page of feature 010. `cmd/uireg-playground` serves
the playground's build by `go:embed`, and `cmd/uireg-ide` serves
the IDE's the same way; `task playground:site` and `task ide:site`
build each page into its embed directory. The page that first showed
the two was a host repository's testing ground, at `/adl-ui/`; it
retired on 2026-11-27, and the playground, feature 008, takes its
place.

`registry/` is the library, one package per part: **the `registry`
package at its root** — the `Store` and `Writer` interfaces, the
resolution rule, the built-in and dynamic stores, and the resolver
that composes stores in a host's order — with `store`, `server`,
`client`, `keys`, `pack`, `fetch`, `scaffold`, `seed` and `feedback`
beneath it. `registry/upstream` is a read-only store over
another instance's `/v1/` routes; `uireg serve --upstream <url>`
composes it behind the database store.
`docs/features/005-embeddable-library/prd.md` is the argument.
**`cmd/` holds four of the five mains**: `uireg`, the CLI;
`uireg-registry`, the registry as its own service — `serve`'s routes
with HTTPS by default, and no tutorial; `uireg-playground`, which
serves the playground page and nothing else; and `uireg-ide`,
the web IDE and the MCP server. `cmd/servecmd` holds
the registry's two assemblies over one set of flags, and
`cmd/playgroundcmd` holds the playground's; one `*cmd` package per
subcommand sits beside them. The fifth main, `uireg-wasm`, is the
registry compiled to WebAssembly for a host page, and it stays with
the library at `registry/cmd/uireg-wasm`. `task wasm` builds the
wasm module and its glue into `registry/cmd/uireg-wasm/dist/`, which
`.gitignore` holds; `task wasm:test` runs its tests under Node, and
`proof-wasm/` is its proof page.
**`cmd/idecmd` is the IDE service**: the builder page from `web/ide`,
the build route over esbuild in the binary, the drafts under
`--root`, the publish flow through the service's registry client, the
agent surface with release behind `--allow-release`, and `/mcp`,
eleven MCP tools over streamable HTTP. It builds and runs what a
caller sends, so it is loopback-only by default; README.md's "This is
not a sandbox" carries its lines.
`docs/features/007-registry-service/prd.md`,
`docs/features/008-playground/prd.md`,
`docs/features/009-wasm-registry/prd.md` and
`docs/features/010-ide-mcp/prd.md` are the arguments.
**`registry/feedback` is the feedback recording**: the typed
value, the Markdown report, and the replay that applies a recording to
a fresh root. `cmd/feedbackcmd` is `uireg feedback render`, and
`registry/server/feedback/` holds the recorder module and the reader
page.
`uireg serve --feedback-dir <dir>` turns the routes on;
`docs/features/004-feedback-recording/prd.md` is the argument.

Each directory has its own `AGENTS.md`, beside a `CLAUDE.md` that
imports it. Read it before you edit there. `deploy/` is the one
without: `deploy/README.md` is its page.
[docs/AGENTS.md](docs/AGENTS.md) is the docs root: who reads each
page, and the three rules the tree follows.

## This directory is a whole repository

**No file here names a path above this directory.** `uireg` is
published as a repository of its own, and only this directory
crosses. A page that needs a fact from above restates the fact here.
A link out is not debt; it is a defect.

**No file here names a closed-source project.** A host repository may
be private, and its name must not travel with these files. Write "the
host repository", "the host page" or "the host package" instead.

**`prek.toml`, `.claude/` and the `include.path` of `.envrc` are
inert where this directory is nested, and they run in a clone.** A
host repository runs its own hooks, its own skills and its own git
config, so these do nothing there. They are here so that a clone of
the published repository works on its first day.

## Development environment

`flake.nix` pins the whole toolchain. Enter the shell with
`direnv allow` (`.envrc` is `use flake`) or `nix develop`. A git
worktree needs its own `direnv allow`.

| in the shell                       | why                                                 |
|------------------------------------|-----------------------------------------------------|
| `go` (1.27)                        | the module at the root                              |
| `task` (go-task)                   | every command below; `task --list-all` is the index |
| `adlc`                             | `adl/uireg.adl`; absent on `aarch64-linux`          |
| `node` (24) and `pnpm` (12)        | `web/` and `example/`                               |
| `prek`                             | the git hook runner                                 |
| `repo-tools`                       | the hooks and the prompt history                    |
| `agy`                              | the Antigravity CLI; `docs/antigravity.md`          |
| `st`, `lg`, `d`, `ds`, `cc`, `acc` | the shell's aliases; "The shell's aliases" below    |

**If `task` or `pnpm` is not found, you are not in the shell.** Enter
it rather than running `go build` or a system `pnpm` by hand; a
different toolchain fails later and further away.

```sh
task generate     # registry/adl/uireg from adl/uireg.adl
task test         # the Go side
task build        # the binary
task serve        # the registry on 127.0.0.1:8099
```

**The shell carries six aliases**, `st`, `lg`, `d`, `ds`, `cc` and
`acc`, the tab completion of `task`, `repo-tools` and `agy`, and the
git aliases of `.gitshared`. [docs/dev-shell.md](docs/dev-shell.md) is
the page: what each one is, why `flake.nix` holds the aliases as
scripts, and the one `~/.zshrc` block the completions need. `cc` is
`claude -p "/commit"`, the `commit` skill, with git as its only tool;
`acc` is `agy -p "/acc" --mode auto --model gemini-4-hydrogen --effort low`,
the Antigravity `acc` skill.

## Go style

Read [docs/go-style.md](docs/go-style.md) before writing Go here:
locals in a `var (...)` block at the top of the scope, assigned with
`=` inside `if`; every struct literal multi-line with a trailing
comma.

## Git

**Do not run `git add` or `git commit` until I say "commit".** Edit,
test and report. On "commit", stage only the files changed for the
task, then commit. One request is one commit.

**Permission to commit lasts one prompt, and does not carry over.** A
prompt that says "commit each phase" authorises the work of that
prompt and nothing after it. So the default at the end of every
prompt is: the work is in the working tree, nothing is staged, and
the reply says so.

**A `prd.md`, a `plan.md` and a mockup are never staged unless I say
so for them.** The one exception is a plan's tick and a PRD's status
paragraph, which land in the commit that lands the code they
describe.

**A tag is annotated**, and its message is the change log since the
last tag: the first line names the module and the version, then one
line per commit as `- <subject> (<short hash>)`, newest first. Let the
command write the message:

```sh
git tag --annotate uireg/v0.2.0 --file <(
  printf 'uireg v0.2.0\n\n'
  git log --format='- %s (%h)' uireg/v0.1.0..HEAD
)
```

Push a tag by name, not `--tags`.

## The git hooks

`prek.toml` wires up two commands from
[wxio/repo-tools](https://github.com/wxio/repo-tools), pinned in
`flake.lock`. Install once per clone and per worktree:

```sh
prek install           # writes .git/hooks/pre-commit
prek run               # over what is staged
prek run --all-files
```

The guard unstages the transcripts from a commit of anything else,
and refuses the commit if the mix is still there. By hand:
`git restore --staged .prompts`, commit the code, then commit the
transcripts.

`.claude/settings.json` registers two `Stop` hooks,
`prompt-history-record` and `repo-tools notify`, and a
`UserPromptSubmit` hook. `.agents/hooks.json` mirrors those hooks for
`agy`, using `PreInvocation` and `Stop` through
`.agents/hooks/agy-hook.mjs`. The transcripts land in
`.prompts/history/<branch>/`. They are generated; do not read or edit
them.

## Prompt output

**Copy your final reply to
`.prompts/output/YYYYMMDD-HHMM__<branch>__<prompt-descr>.md` at the
end of every prompt**, relative to this repository root — a reply-only
turn included. The one exception is a prompt that asks for a commit
and no other work.

- `YYYYMMDD-HHMM` is the local time at the end of the prompt;
  `date +%Y%m%d-%H%M`.
- `<branch>` is `git branch --show-current`, each `/` replaced by `-`.
- `<prompt-descr>` is the request in 2 to 5 words, in kebab-case.
- Copy the reply as it is. Do not summarise it.

## How to work with me

### Simplified Technical English

Write to the ASD-STE100 writing rules. Use the rules, not the approved
word list: 900 words cannot carry Go or ADL, and technical names and
technical verbs are exempt in STE itself.

- One idea per sentence. One instruction per sentence.
- 20 words maximum in an instruction, 25 in a description.
- Active voice. Imperative mood for an instruction.
- Present tense, unless the past is the point.
- One word, one meaning. Repeat a term; do not vary it for style.
- Keep articles and helping verbs. 3 words maximum in a noun cluster.
- Say the thing. Cut the preamble and the hedge.

These rules cover replies, plans, commit messages and code comments.
They do not cover prose in a page that has its own voice — there,
match the file you are editing.

### Executive function support

I have ADHD. Working memory and task switching are the expensive
parts. Carry that load for me.

- Lead with the answer, or with the next action. Put a blocker in the
  first line, never at the end.
- Give me one next action, not a menu. Where there is a choice, choose
  it, then say what you chose and why in one line.
- Before a long task, repeat my request back in one sentence.
- Work in chunks. After each chunk, write one line: what changed, what
  is next.
- When the work grows past what I asked, stop and name it.
- Say the size before you start: minutes, or an afternoon.
- Summarise long output. Quote the 5 lines that matter.
- End every turn with one line that starts
  "YYYYMMDD - HH:MM **Next**:".

## Markdown style

A page is read in the raw file as often as in a viewer, so **align
every table**: pad each cell to the width of the widest cell in its
column. Do not do this by hand. `md-table-fmt` does it, and a prek
hook runs it over the Markdown files a commit stages.

```sh
md-table-fmt docs/overview.md
md-table-fmt -n $(git ls-files '*.md')   # report only
```

**Keep a cell short.** A cell cannot wrap, so one long cell makes
every row long. Cut a cell that runs past about 70 characters, or
split the row.
