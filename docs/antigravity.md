# antigravity: a second agent over this repository

The Google Antigravity CLI is in the dev shell. The command is **`agy`**,
not `antigravity`: the release's archive holds one file named
`antigravity`, and every line of the CLI's own help reads `agy`.
`flake.nix` pins release **1.5.19**, so a fresh clone and every worktree
get the same version with no install step.

Written against Antigravity CLI **1.5.19**, on 2026-11-28.

**Read section 1 before you run anything.**

## TL;DR

```sh
# In any worktree of this repository. Loads the dev shell, so that agy
# is on PATH. There is no install step.
direnv reload

# In the same shell. Prints the pinned CLI's path under /nix/store.
command -v agy

# In the same shell. Must print the version pinned in flake.nix.
agy --version

# In the worktree the agent is to read, on that worktree's branch.
# Signs in through a browser and writes the token under $HOME.
# Answer in the browser within 60 seconds, or the run fails.
agy

# In the same worktree, after the sign-in. Lists your account's models.
# This is the one command that gives the real id of Gemini 4 Neon.
agy models

# In the worktree the agent is to read, on that branch. Runs one prompt
# and prints the answer. Section 5 holds the model id.
agy -p "name the package that holds the registry store" --model gemini-4-neon
```

## 1. What leaves the machine

**A run sends the files it reads to Google.** The source of this
repository goes to a Google service, with your prompt, and Google keeps
what it receives. There is no local mode and no filter.

**The judgement is yours, per run.** Decide before you sign in, not
after. `--add-dir` widens what a run can read, so each extra directory
is a second decision.

## 2. The install: nothing

`flake.nix` carries the package in the default dev shell, so entering
the shell puts `agy` on `PATH`. The `ci` shell omits it.

```sh
direnv reload
command -v agy
agy --version
# 1.5.19
```

**`antigravityVersion` in `flake.nix` and `agy --version` must agree.**
A disagreement means the tool updated itself; section 7 holds that
gotcha.

Release 1.5.19 covers all four common macOS and Linux platforms
(`aarch64-darwin`, `x86_64-darwin`, `aarch64-linux` and `x86_64-linux`),
so no worktree loses the tool. On a platform a later release misses, the
shell still builds and every other tool works. Only `agy` is absent, and
`command -v agy` is the check.

## 3. The login

**The login is a browser flow.** Run `agy` with no arguments, in the
worktree you want to work in. The CLI prints an `accounts.google.com`
URL, waits 60 seconds, and fails when nothing answers. Open the URL,
approve the request, and the run continues. You can also paste the
authorization code at the prompt.

**The token lands outside this repository.** The CLI writes
`$HOME/.gemini/`, with `antigravity-cli/` and `config/` under it. No
credential reaches a tracked file, and no `.envrc.local` entry is
needed. On an SSH session the CLI logs
`Using file-based token storage because SSH session detected`.

**A cold run cannot authenticate itself.** Print mode, `agy -p`, asks
for the same browser when no token exists. Sign in once, interactively,
before any non-interactive use.

## 4. Print mode

`agy -p "<prompt>"` runs one prompt and prints the answer. Three flags
go with it:

| flag                       | what it does                         |
|----------------------------|--------------------------------------|
| `--output-format`          | `text`, `json` or `stream-json`      |
| `--print-timeout`          | a time limit; `0` waits for the turn |
| `--disable-slash-commands` | turns off slash and skill expansion  |

## 5. Gemini 4 Neon

**The model id is `gemini-4-neon`. This id is unconfirmed.** It comes
from the binary's string table, not from the CLI's own list. Confirm the
id after the sign-in of section 3 with `agy models`.

**The flag that selects a model is `--model`.** The reasoning effort is
a second flag, `--effort` (`low|medium|high|xhigh|max`).

```sh
agy -p "say hi" --model gemini-4-neon --effort low
```

**To see which model a run used, open `/model` in an interactive
session.** Whether print mode names the model is unconfirmed until
tested after sign-in.

## 6. One run over a worktree

The CLI reads the directory you start it in. Stand in the worktree whose
branch you want read, and check `pwd` and `git branch --show-current`
before the run:

```sh
pwd
git branch --show-current
agy -p "name the package that holds the registry store" --model gemini-4-neon
```

## 7. Gotchas

- **Hooks live in `.agents/hooks.json`.** It mirrors
  `.claude/settings.json`: `PreInvocation` calls
  `repo-tools notify --mark-start` once per turn, and `Stop` calls
  `repo-tools prompt-history-record --meta=false` and
  `repo-tools notify` through `.agents/hooks/agy-hook.mjs`. Because
  `agy` runs hooks synchronously, `notify` runs synchronously on `Stop`
  rather than in the background.
- **The commit rule is not enforced.** "Do not `git add` or
  `git commit` until I say commit" is a rule in `AGENTS.md`. Check
  `git status` after a turn.
- **The CLI self-updates, and the store path stops it.** A run from
  `/nix/store` finds its own directory read only and skips the update,
  writing no copy elsewhere. For a hand install outside Nix, the off
  switch is `AGY_CLI_DISABLE_AUTO_UPDATE=true`; the value must be
  `true`, and `1` does not work. The flake does not set it.
- **To bump the version**, update `antigravityVersion` and all four
  hashes in `flake.nix`. `nix store prefetch-file --json <url>` prints
  each hash.
- **`agy` reads `AGENTS.md`**, walking up from the working directory to
  the repository root, with a 24,000-byte limit per file and a
  20,000-token budget across all rules.
- **No task runs `agy`.** `.agents/hooks.json` wires up prompt history
  and notifications for turns you run; a person drives the CLI.

## 8. Beside Claude Code

Claude Code keeps `.claude/settings.json` and `.claude/skills/`
(including `/commit`, run by `cc`). `agy` reads `AGENTS.md`,
`.agents/hooks.json`, and `.agents/skills/` (including `/acc`, run by
`acc`), so both agents record prompt history, send turn notifications,
and commit the staged index by the same rules. **Reach for Claude Code
when you need the other `.claude/skills/` workflows.** **Reach for
`agy` for a second opinion**, or for work that uses `AGENTS.md`, the
hooks, and `/acc`.
