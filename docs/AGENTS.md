# uireg/docs

`uireg`'s own docs root. The project-wide rules are in the root
`AGENTS.md` beside `README.md`; read them first. Everything `uireg`
needs to explain itself lives under this directory, beside the code
it explains.

**Reader.** A person or an agent who works on `uireg` itself: the
registry, the CLI, the scaffold, and the builder this tree argues for.
A reader of the host repository's docs is not the reader here.

**The map.**

| path             | what it holds                                             |
|------------------|-----------------------------------------------------------|
| `overview.md`    | the discussion: what `uireg` is, and what comes next      |
| `go-style.md`    | the house Go conventions; the root `CLAUDE.md` imports it |
| `dev-shell.md`   | the shell's aliases, its completions, and its git config  |
| `antigravity.md` | the Antigravity CLI (`agy`): login, print mode, gotchas   |
| `tutorial.md`    | how to write a component and publish it                   |
| `kb/`            | research into external sources; decides nothing           |
| `features/`      | one directory per feature of `uireg` itself               |

**Three rules.**

- **A page names no path above this project.** `uireg` is published
  as a repository of its own, and only this directory crosses. There
  is no link out. Restate the fact here, or link a page in this tree.
- **The host repository's name stays out.** This tree is published.
  Say "the host page", "the host repository" or "the host package".
  A closed project's name never appears in a page here.
- **`uireg`'s feature numbers are its own.** `features/` here counts
  from `000`, and the host repository's `docs/features/` numbering
  does not apply. `features/AGENTS.md` holds the rule.

**Voice.** STE on, answer first, as the root `AGENTS.md` asks. A kb
page and a feature directory each follow their own `AGENTS.md` beside
them.
