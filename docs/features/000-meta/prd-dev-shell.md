# 000 — meta: the dev shell

The part of `000-meta` that specifies what the shell of this
directory gives a person beyond the toolchain: the five command
aliases, the tab completion of `task` and `repo-tools`, and the git
aliases of `.gitshared`. [prd.md](prd.md) beside it holds the
decisions the workflow parts share.
[../../dev-shell.md](../../dev-shell.md) is the page a person reads;
this page is the argument behind it, and
[plan-dev-shell.md](plan-dev-shell.md) is its checklist.

**Status, 2026-11-27.** The aliases shipped with the first commit.
The tab completion is written and works: `.envrc` generates
`.direnv/completions.zsh`, exports `ENVRC_COMPLETIONS`, and the
generated file clears itself when you leave the directory.
`docs/dev-shell.md` holds the `~/.zshrc` block. Nothing is committed.

## Decisions at a glance

### where the aliases live

- [x] **`flake.nix`, as one script each, on the front of `PATH`**
      (section 1)
- [ ] `.envrc`, written into `.direnv/aliases` on every load
- [ ] a shell alias; a flake cannot export one

### how a completion reaches the shell

- [x] **`.envrc` writes a file, and one `~/.zshrc` block sources it**
      (section 2)
- [ ] `repo-tools --install`, which writes a store path into
      `~/.zshrc`
- [ ] a `fpath` directory in the flake; `nix develop` cannot add to
      the interactive shell's `fpath` after start-up

### what clears a completion on the way out

- [x] **the generated file itself**: it ends with a `precmd` hook
      that watches `ENVRC_COMPLETIONS` (section 3)
- [ ] the `~/.zshrc` block; it is one block for every project, and
      this repository does not own it
- [ ] nothing: the completion of the last directory stays until the
      shell ends

### which shells are served

- [x] **zsh for the completion, every shell for the aliases**
      (section 4)
- [ ] zsh and bash, with a second generated file
- [ ] zsh only, aliases included

## 1. The aliases

`st`, `lg`, `d`, `ds` and `cc`, one script each, from `mkAliases` in
`flake.nix`. A shell alias cannot come out of a flake: `nix develop`
runs the shellHook in bash, and direnv keeps the variables the hook
left and throws that shell away. A script on `PATH` survives both,
and works in zsh, bash and fish alike.

The directory goes at the **front** of `PATH`, in the shellHook of
the default shell. `cc` is this stdenv's C compiler, so a package
added the usual way loses to it. The `ci` shell gets no alias, and a
build there calls the compiler it means.

## 2. The completion

direnv exports variables. A completion is shell state, so `.envrc`
cannot install one. The split is:

1. `.envrc` writes `.direnv/completions.zsh`: `task --completion zsh`
   for `task`, and `bashcompinit` with `complete -o nospace -C
   'repo-tools' repo-tools` for `repo-tools`.
2. `.envrc` exports `ENVRC_COMPLETIONS`, the path of that file.
3. One `precmd` block in `~/.zshrc` sources the named file when the
   variable changes. The block is per machine, not per clone, and it
   serves every project that exports the variable.

The file is rewritten on every load, so the `task` completion follows
the `task` of the shell. `repo-tools` is named without a path, so zsh
resolves it through `PATH` at the moment of the `<tab>`: the pinned
build, or a local one.

`repo-tools --install` is rejected. It writes an absolute store path
into `~/.zshrc`, which freezes one build of `repo-tools` for every
directory on the machine.

## 3. The way out

A completion that stays after you leave the directory is worse than
none: it answers `<tab>` with the targets of a `Taskfile.yml` you are
not in. So the generated file ends with a hook that removes it.

The hook watches `ENVRC_COMPLETIONS`. When the variable stops naming
this file, the hook runs `compdef -d task` and `complete -r
repo-tools`, unsets the `~/.zshrc` block's loaded marker, drops
itself from `precmd_functions`, and unfunctions itself.

**The hook goes at the front of `precmd_functions`.** The `~/.zshrc`
block registered its hook at shell start-up, so it runs first by
default. A `cd` straight from here into another such directory would
then load that directory's completions and this hook would delete
them one line later. At the front, this hook clears first and the
other file is read after it.

Unsetting the loaded marker is what makes a return work. The
`~/.zshrc` block sources the file only when the path changes, and the
path is the same on the way back in.

## 4. The shells

The aliases are scripts, so every shell gets them. The completion is
zsh only: the `~/.zshrc` block and the generated file are zsh. A
bash or fish user gets the toolchain and the aliases, and no
completion. `docs/dev-shell.md` says so.

## 5. The holes

- **The `~/.zshrc` block is not installed by anything here.** A
  person adds it once, by hand, from `docs/dev-shell.md`. No command
  of this repository writes to a file above this directory, and none
  should.
- **A stale completion inside the directory.** The `~/.zshrc` block
  reads the file only when the path changes, so a `nix flake update`
  in an open shell leaves the old `task` completion until a `cd` out
  and back in. A hook that compared the file's mtime would cost a
  `stat` on every prompt; it is not worth it.
- **bash and fish have no completion.** `task --completion bash`
  exists, and a second generated file would serve it. No one has
  asked.
- **`prek`, `go` and `pnpm` get no completion from here**, though
  each ships one. The two commands a person types all day are the two
  the file holds.
