# The dev shell: the aliases and the git config

`flake.nix` pins the toolchain, and `.envrc` enters it. This page is
the rest of what the shell gives you: five command aliases, and the
git aliases of `.gitshared`.

## The command aliases

| alias | the command                           |
|-------|---------------------------------------|
| `st`  | `git status --short --branch`         |
| `lg`  | `git log --oneline --graph -20`       |
| `d`   | `git diff`                            |
| `ds`  | `git diff --staged`                   |
| `cc`  | `claude -p "/commit"`, with git alone |

**They are scripts, not aliases, and `flake.nix` holds them.** A
shell alias cannot come out of a flake: `nix develop` runs the
shellHook in bash, and direnv keeps the variables the hook left and
throws the shell away. A script on PATH survives both, and works in
zsh, bash and fish alike. `mkAliases` writes them; the default
shell's shellHook puts the directory at the **front** of PATH,
because `cc` is this stdenv's C compiler and a package added the
usual way loses to it. The `ci` shell gets none of them.

A command an alias names is resolved at run time, from your own PATH.
`git` is in the shell. **`claude` is not**: `cc` needs your own
install.

`cc` runs the `commit` skill, `.claude/skills/commit/SKILL.md`, over
the index as you left it. It stages nothing, and it reports every
file it left out.

A new alias is a line in `mkAliases`, then `direnv reload`.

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
