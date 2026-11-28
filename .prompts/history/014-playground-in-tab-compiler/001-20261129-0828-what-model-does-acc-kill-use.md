# 001 — what model does acc kill use?

- **When:** 2026-11-29 08:28:52 AEDT
- **Branch:** `014-playground-in-tab-compiler`  ·  **HEAD:** `5dc9c18`
- **Model:** `gemini-4-neon-high`
- **Wall clock:** 30s
- **Tokens:** 1,428 output  ·  ~289,665 peak context
- **Agents:** 0
- **Session:** `94b6aabd-1153-429b-8761-231a833e087b`

## Phases

| # | Phase | Duration | Assistant steps | Tool calls | Output tokens |
|---|-------|---------:|----------------:|-----------:|--------------:|
| 1 | Editing | 19s | 1 | 1 | 1,160 |
| 2 | Thinking | 10s | 1 | 0 | 268 |
| | **Total** | **30s** | **2** | **1** | **1,428** |

## Prompt

```
what model does acc kill use?
```

## What was done

**Files written/edited this turn:**

- `.prompts/output/20261129-0828__plan__acc-skill-model.md`

**Worktree status after turn:**

```
 M .envrc
 M AGENTS.md
 M docs/antigravity.md
 M docs/dev-shell.md
A  docs/features/014-playground-in-tab-compiler/plan.md
A  docs/features/014-playground-in-tab-compiler/prd.md
M  docs/features/README.md
 M flake.nix
```

**Summary:**

**`acc` uses your `agy` default model.** It does not pin `--model` yet.

- [flake.nix](file:///home/garym/devel/sheafdb-workspace/uireg/flake.nix#L230-L232) runs `agy -p "/acc" --mode auto --effort low` and forwards extra arguments.
- [docs/antigravity.md](file:///home/garym/devel/sheafdb-workspace/uireg/docs/antigravity.md#L101-L106) notes that model IDs depend on your account, so pinning an unverified ID could break `acc`.
- Override for one run with `acc --model <id>`. To pin a fast model (like `cc` pins `haiku`), send me the ID from `agy models` and I will update [flake.nix](file:///home/garym/devel/sheafdb-workspace/uireg/flake.nix#L232).

20261129 - 08:28 **Next**: Run `agy models` and tell me which model ID you want `acc` to pin.
