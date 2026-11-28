**Blocker:** I cannot run `agy models` from this session, so I need the exact Hydrogen model ID before updating `acc`.

- Assuming `gcc` meant `acc` and `in hydrogen` meant `is hydrogen`.
- Antigravity `SKILL.md` frontmatter supports only `name` and `description`. Like `cc` (`--model haiku`), `acc` sets `--model` in [flake.nix](file:///home/garym/devel/sheafdb-workspace/uireg/flake.nix#L232), then [SKILL.md](file:///home/garym/devel/sheafdb-workspace/uireg/.agents/skills/acc/SKILL.md), [docs/dev-shell.md](file:///home/garym/devel/sheafdb-workspace/uireg/docs/dev-shell.md), and [AGENTS.md](file:///home/garym/devel/sheafdb-workspace/uireg/AGENTS.md) mirror it.
- Pinning an unconfirmed ID (such as `hydrogen` vs `gemini-4-hydrogen`) risks breaking `acc`.

20261129 - 08:30 **Next**: Run `agy models` and paste the Hydrogen model ID here so I can pin it in `flake.nix`.
