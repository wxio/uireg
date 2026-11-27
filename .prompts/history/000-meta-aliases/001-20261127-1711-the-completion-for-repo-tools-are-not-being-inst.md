# 001 — the completion for repo-tools are not being installed by direnv or nix

- **When:** 2026-11-27 17:11:12 AEDT
- **Branch:** `000-meta-aliases`  ·  **HEAD:** `f10c09d`
- **Model:** `claude-opus-5`
- **Wall clock:** 6m 40s
- **Tokens:** 29,696 output  ·  ~80,963 peak context
- **Agents:** 0
- **Session:** `f83b5f59-d4ce-4693-af64-5d065f9fa402`

## Phases

| # | Phase | Duration | Assistant steps | Tool calls | Output tokens |
|---|-------|---------:|----------------:|-----------:|--------------:|
| 1 | Executing | 3m 13s | 10 | 14 | 13,540 |
| 2 | Researching | 13s | 1 | 1 | 172 |
| 3 | Editing | 7s | 1 | 1 | 1,140 |
| 4 | Executing | 31s | 4 | 4 | 2,263 |
| 5 | Researching | 4s | 1 | 1 | 277 |
| 6 | Editing | 1m 28s | 8 | 8 | 7,209 |
| 7 | Executing | 10s | 1 | 1 | 564 |
| 8 | Editing | 4s | 1 | 1 | 595 |
| 9 | Executing | 34s | 3 | 3 | 889 |
| 10 | Editing | 13s | 1 | 1 | 1,601 |
| 11 | Thinking | 0s | 1 | 0 | 1,446 |
| | **Total** | **6m 40s** | **32** | **35** | **29,696** |

## Prompt

```
the completion for repo-tools are not being installed by direnv or nix
look at ../sheafdb at the .envrc and flake
get the completion for repo-tools and task to work.
ensure they are cleared by direnv when a cd is done that leave the directory.
update 000 prd and plan
implement
```

## What was done

**Files written/edited this turn:**

- `.envrc`
- `docs/dev-shell.md`
- `docs/AGENTS.md`
- `AGENTS.md`
- `docs/features/000-meta/prd-dev-shell.md`
- `docs/features/000-meta/plan-dev-shell.md`
- `docs/features/000-meta/prd.md`
- `.prompts/output/20261127-1710__000-meta-aliases__envrc-tab-completions.md`

**Commands run:**

- `pwd && git branch --show-current && ls -a && ls docs/features/`
- `cd /home/garym/devel/sheafdb-workspace/sheafdb 2>/dev/null && ls -a | head -40 && echo "=== .envrc =`
- `cat .envrc && echo "=== flake.nix ===" && cat flake.nix`
- `ls docs/features/000-meta/ && cat docs/features/000-meta/*.md | head -200`
- `git log --oneline -5 && git status --short && ls docs/ && echo "=== dev-shell ===" && cat docs/dev-s`
- `grep -n "ENVRC_COMPLETIONS" -A6 -B4 ~/.zshrc 2>/dev/null | head -40; echo "---"; ls /home/garym/deve`
- `grep -n "direnv\|compinit\|bashcompinit\|completion" ~/.zshrc | head -40; echo "=== shell tools ==="`
- `cat ~/.zshrc`
- `grep -n "ENVRC_COMPLETIONS\|_envrc" -B6 -A12 /etc/zshrc`
- `find docs/features -type f | sort && echo "=== AGENTS ===" && cat docs/features/AGENTS.md`
- `task --completion zsh | head -30 && echo "...TAIL..." && task --completion zsh | tail -10; echo "===`
- `zsh -fc '`
- `zsh -fc '`
- `git worktree list; git branch -a; cat .gitignore`
- `direnv exec . true 2>&1 | tail -5; echo "--- rc=$? ---"; cat .direnv/completions.zsh | tail -20; ech`
- `direnv allow && direnv exec . true && echo OK && ls -l .direnv/completions.zsh && tail -22 .direnv/c`
- `zsh -fc '`
- `zsh -fc '`
- `md-table-fmt $(git ls-files '*.md') docs/features/000-meta/prd-dev-shell.md docs/features/000-meta/p`
- `repo-tools md-table-fmt -n $(git ls-files '*.md') docs/features/000-meta/*.md 2>&1 | tail -10; echo `
- … and 2 more

**Worktree status after turn:**

```
 M .envrc
 M AGENTS.md
 M docs/AGENTS.md
 M docs/dev-shell.md
 M docs/features/000-meta/prd.md
```

**Summary:**

**Done. `cd` out of this directory and back in, and `task <tab>` and `repo-tools <tab>` work.** Your `/etc/zshrc` already holds the hook block, so no shell file changed. Nothing is staged.

I read `../sheafdb/.envrc` and took its split: direnv writes a completion script, one `~/.zshrc` block sources it. I added the part that repository does not have — the file clears itself on the way out.

## What changed

| file                         | the change                                   |
|------------------------------|----------------------------------------------|
| `.envrc`                     | writes `.direnv/completions.zsh`, exports it |
| `docs/dev-shell.md`          | the "Tab completion" section, with the block |
| `docs/AGENTS.md`             | the map row names the completions            |
| `AGENTS.md`                  | the dev-shell line names them                |
| `000-meta/prd.md`            | status, and the parts list in section 1      |
| `000-meta/prd-dev-shell.md`  | new: the part PRD                            |
| `000-meta/plan-dev-shell.md` | new: its checklist                           |

## How it works

`.envrc` writes `.direnv/completions.zsh`: `task --completion zsh`, then `bashcompinit` and `complete -o nospace -C 'repo-tools' repo-tools`. It exports `ENVRC_COMPLETIONS` with that path. The `precmd` block in your zshrc sources the named file when the path changes.

**The clearing is the new part.** The generated file ends with a hook of its own:

```zsh
_uireg_completions_unload() {
  [[ "$ENVRC_COMPLETIONS" == "$_uireg_completions_want" ]] && return
  compdef -d task 2>/dev/null
  complete -r repo-tools 2>/dev/null
  unset _ENVRC_COMPLETIONS_LOADED _uireg_completions_want
  precmd_functions=(${precmd_functions:#_uireg_completions_unload})
  unfunction _uireg_completions_unload
}
precmd_functions=(_uireg_completions_unload ${precmd_functions:#...})
```

Three points decide the shape:

- The hook goes at the **front** of `precmd_functions`. The zshrc hook was registered at start-up and runs first by default. A `cd` from here straight into another such directory would then load that directory's completions, and this hook would delete them one line later.
- It unsets `_ENVRC_COMPLETIONS_LOADED`, so a return to this directory reads the file again. The zshrc block sources only on a path change, and the path is the same on the way back.
- `.envrc` collects one undo line per tool it actually wrote, so the hook removes nothing it did not load.

## The tests

A zsh subshell with your zshrc block, driving `precmd` by hand:

```
1 entered: task=_task repo-tools=1 hooks=_uireg_completions_unload _envrc_completions
2 inside : task=_task repo-tools=1 hooks=_uireg_completions_unload _envrc_completions
3 left   : task=none  repo-tools=0 hooks=_envrc_completions  loaded=unset
4 back   : task=_task repo-tools=1 hooks=_uireg_completions_unload _envrc_completions
```

The hand-off case passes too: `cd` from here to a directory with its own `ENVRC_COMPLETIONS` keeps that directory's completions.

`direnv allow` was needed, and I ran it — `.envrc` changed, so the old approval was void.

## The docs choice

`000-meta` has no `plan.md`, and its `prd.md` says each workflow task is a `prd-<part>.md`. So this work is `prd-dev-shell.md` with `plan-dev-shell.md` beside it, and `prd.md` gained a status sentence and the parts list. I named the part for the dev shell, not for the aliases, because it holds the aliases, the completions and the git config together.

One known hole, in the PRD: a `nix flake update` in an open shell leaves the old `task` completion until you `cd` out and back in. An mtime check would cost a `stat` on every prompt. Not worth it.

20261127 - 17:10 **Next**: say "commit" and I stage the six files, or name what to change first.
