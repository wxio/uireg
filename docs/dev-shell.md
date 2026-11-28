# The dev shell: the aliases, the completions and the git config

`flake.nix` pins the toolchain, and `.envrc` enters it. This page is
the rest of what the shell gives you: six command aliases, the tab
completion of `task`, `repo-tools` and `agy`, and the git aliases of
`.gitshared`.

## The command aliases

| alias | the command                                                        |
|-------|--------------------------------------------------------------------|
| `st`  | `git status --short --branch`                                      |
| `lg`  | `git log --oneline --graph -20`                                    |
| `d`   | `git diff`                                                         |
| `ds`  | `git diff --staged`                                                |
| `cc`  | `claude -p "/commit"`, with git alone                              |
| `acc` | `agy -p "/acc" --mode auto --model gemini-4-hydrogen --effort low` |

**They are scripts, not aliases, and `flake.nix` holds them.** A
shell alias cannot come out of a flake: `nix develop` runs the
shellHook in bash, and direnv keeps the variables the hook left and
throws the shell away. A script on PATH survives both, and works in
zsh, bash and fish alike. `devAliases` writes them; the default
shell's shellHook puts the directory at the **front** of PATH,
because `cc` is this stdenv's C compiler and a package added the
usual way loses to it. The `ci` shell gets none of them.

A command an alias names is resolved at run time, from your own PATH.
`git` and `agy` are in the shell. **`claude` is not**: `cc` needs
your own install.

`cc` runs the `commit` skill, `.claude/skills/commit/SKILL.md`, over
the index as you left it. `acc` is its Antigravity equivalent and runs
`.agents/skills/acc/SKILL.md`. Both stage nothing, and both report
every file they left out.

A new alias is a line in `devAliases`, then `direnv reload`.

## Tab completion

`task <tab>` lists the targets of `Taskfile.yml`. `repo-tools <tab>`
lists its commands, and `repo-tools tmux <tab>` lists the sessions.
`agy <tab>` lists the Antigravity CLI's flags and subcommands; `agy`
ships no completion generator, so `.envrc` writes its zsh completion
directly. All three work in the shell of this directory, and nowhere
else.

**One block in your `~/.zshrc` turns them on.** Add it once per
machine, not once per clone:

```zsh
autoload -Uz add-zsh-hook
_envrc_completions() {
  [[ -n $ENVRC_COMPLETIONS ]] || return
  [[ $ENVRC_COMPLETIONS != $_ENVRC_COMPLETIONS_LOADED ]] || return
  _ENVRC_COMPLETIONS_LOADED=$ENVRC_COMPLETIONS
  [[ -r $ENVRC_COMPLETIONS ]] && source $ENVRC_COMPLETIONS
}
add-zsh-hook precmd _envrc_completions
```

**Why the block is needed.** direnv gives the shell environment
variables, and a completion is shell state, so `.envrc` cannot
install one. `.envrc` writes the completion script of each tool the
shell holds to `.direnv/completions.zsh`, and names that file in
`ENVRC_COMPLETIONS`. The block sources the named file, once per
directory you enter. The same block serves every directory that
exports the variable.

**The completions leave when you do.** The generated file ends with
a `precmd` hook of its own. The hook watches `ENVRC_COMPLETIONS`:
when the variable stops naming this file, you have left the
directory, so the hook removes each completion the file loaded,
forgets the load, and removes itself. The hook goes at the **front**
of `precmd_functions`, before the `~/.zshrc` one, so a `cd` straight
from here into another such directory clears these completions first
and reads that directory's next.

Three results follow:

- `task <tab>` outside the shell falls back to the shell's default,
  and completes a file name. It does not offer this project's
  targets.
- A `cd` out and back in rereads the file, so the completion follows
  the `task` of the shell after a `nix flake update`.
- `repo-tools` is named in the file without a path, so zsh resolves
  it through `PATH` when you press `<tab>`.

**Do not run `repo-tools --install`.** It writes an absolute store
path into `~/.zshrc`, which freezes one build of `repo-tools` for
every directory. The block above is the replacement.

zsh only. A bash or fish shell gets the aliases and the toolchain,
and no completion.

## The git aliases

`.gitshared` holds them, and `git config --get-regexp ^alias` lists
them. `.envrc` adds the file to the clone's config as an
`include.path`, with an absolute path: a relative `include.path` is
read from the directory of the config file, which is not this one.

**The include is written only where this directory is the clone's
root.** Nested in a host repository, this directory is one of many,
and the config belongs to the host. The test asks git where the root
is, and compares; it names no path above.

A new git alias is a line in `.gitshared`. It needs no reload:
`watch_file` only brings a changed file back, and git reads the file
on every command.
