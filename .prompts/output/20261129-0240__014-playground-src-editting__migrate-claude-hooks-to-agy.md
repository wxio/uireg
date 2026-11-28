Migrated the `.claude` hooks to `agy` hooks in [.agents/hooks.json](file:///home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service/.agents/hooks.json) and left [.claude/settings.json](file:///home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service/.claude/settings.json) untouched.

### Files changed

- [.agents/hooks.json](file:///home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service/.agents/hooks.json): registers the `prompt-history` (`Stop`) and `notify` (`PreInvocation` and `Stop`) hooks for `agy`.
- [.agents/hooks/agy-hook.mjs](file:///home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service/.agents/hooks/agy-hook.mjs): translates `agy` camelCase hook payloads and `transcript.jsonl` into the snake_case JSON and Claude transcript format that `repo-tools` expects, then prints the JSON object `agy` requires.
- [docs/antigravity.md](file:///home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service/docs/antigravity.md#L130-L162): replaces the old "prompt-history hook does not fire" gotcha with the `.agents/hooks.json` setup.
- [AGENTS.md](file:///home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service/AGENTS.md#L193-L199): notes `.agents/hooks.json` alongside `.claude/settings.json`.
- [flake.nix](file:///home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service/flake.nix#L8-L10): mentions `.agents/hooks.json` in the `repo-tools` and `direnv` comments.

### How the hooks map

| Claude hook                                   | `agy` hook                                    | Behavior                                                |
|-----------------------------------------------|-----------------------------------------------|---------------------------------------------------------|
| `UserPromptSubmit` (`notify --mark-start`)    | `PreInvocation` (`notify-mark-start`)         | Marks turn start once; skips until `Stop` deletes mark. |
| `Stop` (`prompt-history-record --meta=false`) | `Stop` (`prompt-history-record --meta=false`) | Translates `agy` transcript for `repo-tools`.           |
| `Stop` (`notify`, async)                      | `Stop` (`notify`, sync)                       | Runs synchronously (`agy` has no async hooks).          |

### Checks

- Tested `notify-mark-start`, `notify`, and `prompt-history-record --meta=false` through `direnv exec ..` from `.agents/` against a temp git repo and sample `agy` transcript: `PreInvocation` wrote the mark once without overwriting on call 2, `Stop` deleted the mark, and `prompt-history-record` wrote a full history entry with phases, files, commands, and summary.
- Ran `jq empty .agents/hooks.json`, `node --check .agents/hooks/agy-hook.mjs`, and `prek run` across all changed files; all checks passed.
- Confirmed `git diff -- .claude/settings.json` is empty.

All edits are in the working tree, and nothing is staged or committed.

20261129 - 02:40 **Next**: start a fresh `agy` turn in this repo and check `.prompts/history/014-playground-src-editting/` to verify the hooks fire live.
