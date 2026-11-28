Created the Antigravity `/acc` skill and wired the `acc` command into the dev shell. Nothing is staged or committed.

## What changed

- [SKILL.md](file:///home/garym/devel/sheafdb-workspace/uireg/.agents/skills/acc/SKILL.md) — new Antigravity skill mirroring [.claude/skills/commit/SKILL.md](file:///home/garym/devel/sheafdb-workspace/uireg/.claude/skills/commit/SKILL.md). It reads the staged index, separates `.prompts/history/`, handles hook rewrites, and reports left-out files. Each commit ends with `Co-Authored-By: Antigravity <model> <noreply@google.com>`.
- [flake.nix](file:///home/garym/devel/sheafdb-workspace/uireg/flake.nix#L226-L232) — added `acc` to `devAliases` as `agy -p "/acc" --mode auto --effort low`. Direnv discards raw `alias` lines in `.envrc`, so this repository builds every alias as a `PATH` script in `flake.nix` via `use flake`.
- [.envrc](file:///home/garym/devel/sheafdb-workspace/uireg/.envrc#L1-L3), [docs/dev-shell.md](file:///home/garym/devel/sheafdb-workspace/uireg/docs/dev-shell.md#L1-L36), [docs/antigravity.md](file:///home/garym/devel/sheafdb-workspace/uireg/docs/antigravity.md#L156-L165), and [AGENTS.md](file:///home/garym/devel/sheafdb-workspace/uireg/AGENTS.md#L108-L138) — documented `acc` and `.agents/skills/acc/SKILL.md` beside `cc`.

Note: `acc` forwards `"$@"`, so you can override flags at run time (for example, `acc --model <id>`).

20261129 - 08:27 **Next**: Run `direnv reload` in your shell, stage a change, and run `acc`.
