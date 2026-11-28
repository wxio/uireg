Pinned `gemini-4-hydrogen` as the default model for `acc`. Chose `gemini-4-hydrogen` over `hydrogen` to match the `gemini-4-neon` naming convention in [docs/antigravity.md](file:///home/garym/devel/sheafdb-workspace/uireg/docs/antigravity.md#L103). Nothing is staged or committed.

## What changed

- [SKILL.md](file:///home/garym/devel/sheafdb-workspace/uireg/.agents/skills/acc/SKILL.md#L6-L25) — updated the `acc` command to `--model gemini-4-hydrogen` and the example trailer to `Antigravity Gemini 4 Hydrogen`.
- [flake.nix](file:///home/garym/devel/sheafdb-workspace/uireg/flake.nix#L230-L232) — updated the `acc` alias to `agy -p "/acc" --mode auto --model gemini-4-hydrogen --effort low`.
- [docs/dev-shell.md](file:///home/garym/devel/sheafdb-workspace/uireg/docs/dev-shell.md#L10-L17) and [AGENTS.md](file:///home/garym/devel/sheafdb-workspace/uireg/AGENTS.md#L136-L137) — updated the documented `acc` command.

20261129 - 08:35 **Next**: Run `direnv reload` and test `acc` against a staged file to confirm `agy` accepts `gemini-4-hydrogen`.
