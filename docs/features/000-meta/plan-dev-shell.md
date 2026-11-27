# 000 — meta: the dev shell, the plan

The checklist for [prd-dev-shell.md](prd-dev-shell.md). One task per
line. A task is done when its file holds the change and the check
beside it passes.

**Status, 2026-11-27.** Part 1 shipped with the first commit. Part 2
and part 3 are written and tested, in the working tree. Nothing is
committed.

## Part 1 — the aliases (PRD section 1)

- [x] `mkAliases` in `flake.nix` writes `st`, `lg`, `d`, `ds`, `cc`.
- [x] The shellHook of the default shell puts the directory at the
      front of `PATH`.
- [x] The `ci` shell gets no alias.
- [x] `docs/dev-shell.md` holds the table and the reason.

## Part 2 — the completion (PRD section 2)

- [x] `.envrc` writes `.direnv/completions.zsh` on every load.
- [x] The file holds `task --completion zsh` when `task` is in the
      shell.
- [x] The file holds `bashcompinit` and `complete -o nospace -C
      'repo-tools' repo-tools` when `repo-tools` is in the shell.
- [x] `.envrc` exports `ENVRC_COMPLETIONS` with the file's path.
- [x] `.gitignore` holds `/.direnv/`, so the file is not committed.
- [x] `docs/dev-shell.md` holds the `~/.zshrc` block, and says to add
      it once per machine.
- [x] `docs/dev-shell.md` rejects `repo-tools --install`, and says
      why.

## Part 3 — the way out (PRD section 3)

- [x] The generated file ends with `_uireg_completions_unload`.
- [x] The hook returns at once while `ENVRC_COMPLETIONS` names this
      file.
- [x] The hook removes only the completions the file loaded. `.envrc`
      collects one undo line per tool it wrote.
- [x] The hook unsets `_ENVRC_COMPLETIONS_LOADED`, so a return reads
      the file again.
- [x] The hook drops itself from `precmd_functions` and unfunctions
      itself.
- [x] `.envrc` puts the hook at the front of `precmd_functions`.

## Part 4 — the pages (PRD sections 1 to 4)

- [x] `docs/dev-shell.md` has the "Tab completion" section.
- [x] `docs/dev-shell.md`'s title and opening name the completion.
- [x] `docs/AGENTS.md`'s map row for `dev-shell.md` names it.
- [x] The root `AGENTS.md` names it, and points at the page.
- [x] No page names a path above this directory.

## Done when

- [x] A new zsh shell in this directory completes `task <tab>` with
      the targets of `Taskfile.yml`.
- [x] The same shell completes `repo-tools <tab>` with its commands.
- [x] A `cd` out of the directory leaves neither completion.
- [x] A `cd` back in restores both.
- [x] A `cd` from here into another directory that exports
      `ENVRC_COMPLETIONS` keeps that directory's completions.
- [x] No new file names a host repository or a path above this
      directory.
