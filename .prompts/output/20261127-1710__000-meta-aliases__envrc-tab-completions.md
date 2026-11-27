**Done. `cd` out of this directory and back in, and `task <tab>` and
`repo-tools <tab>` work.** Your `/etc/zshrc` already holds the hook
block, so no shell file changed. Nothing is staged.

I read `../sheafdb/.envrc` and took its split: direnv writes a
completion script, one `~/.zshrc` block sources it. I added the part
that repository does not have — the file clears itself on the way
out.

## What changed

| file                     | the change                                 |
|--------------------------|--------------------------------------------|
| `.envrc`                 | writes `.direnv/completions.zsh`, exports it |
| `docs/dev-shell.md`      | the "Tab completion" section, with the block |
| `docs/AGENTS.md`         | the map row names the completions          |
| `AGENTS.md`              | the dev-shell line names them              |
| `000-meta/prd.md`        | status, and the parts list in section 1    |
| `000-meta/prd-dev-shell.md` | new: the part PRD                       |
| `000-meta/plan-dev-shell.md` | new: its checklist                     |

## How it works

`.envrc` writes `.direnv/completions.zsh`: `task --completion zsh`,
then `bashcompinit` and `complete -o nospace -C 'repo-tools'
repo-tools`. It exports `ENVRC_COMPLETIONS` with that path. The
`precmd` block in your zshrc sources the named file when the path
changes.

**The clearing is the new part.** The generated file ends with a hook
of its own:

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

- The hook goes at the **front** of `precmd_functions`. The zshrc
  hook was registered at start-up and runs first by default. A `cd`
  from here straight into another such directory would then load that
  directory's completions, and this hook would delete them one line
  later.
- It unsets `_ENVRC_COMPLETIONS_LOADED`, so a return to this
  directory reads the file again. The zshrc block sources only on a
  path change, and the path is the same on the way back.
- `.envrc` collects one undo line per tool it actually wrote, so the
  hook removes nothing it did not load.

## The tests

A zsh subshell with your zshrc block, driving `precmd` by hand:

```
1 entered: task=_task repo-tools=1 hooks=_uireg_completions_unload _envrc_completions
2 inside : task=_task repo-tools=1 hooks=_uireg_completions_unload _envrc_completions
3 left   : task=none  repo-tools=0 hooks=_envrc_completions  loaded=unset
4 back   : task=_task repo-tools=1 hooks=_uireg_completions_unload _envrc_completions
```

The hand-off case passes too: `cd` from here to a directory with its
own `ENVRC_COMPLETIONS` keeps that directory's completions.

`direnv allow` was needed, and I ran it — `.envrc` changed, so the
old approval was void.

## The docs choice

`000-meta` has no `plan.md`, and its `prd.md` says each workflow task
is a `prd-<part>.md`. So this work is `prd-dev-shell.md` with
`plan-dev-shell.md` beside it, and `prd.md` gained a status sentence
and the parts list. I named the part for the dev shell, not for the
aliases, because it holds the aliases, the completions and the git
config together.

One known hole, in the PRD: a `nix flake update` in an open shell
leaves the old `task` completion until you `cd` out and back in. An
mtime check would cost a `stat` on every prompt. Not worth it.

20261127 - 17:10 **Next**: say "commit" and I stage the six files,
or name what to change first.
