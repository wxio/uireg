# 002 — create a task for standing up uireg in docker compose with tailscale ingress, ch

- **When:** 2026-11-28 23:42:00 AEDT
- **Branch:** `013-tailscale-service`  ·  **HEAD:** `623e8ce`
- **Model:** `claude-opus-5`
- **Wall clock:** 2m 56s
- **Tokens:** 11,931 output  ·  ~118,866 peak context
- **Agents:** 0
- **Session:** `8bd9fcd4-135a-488a-8b84-373126623cc9`

## Phases

| # | Phase | Duration | Assistant steps | Tool calls | Output tokens |
|---|-------|---------:|----------------:|-----------:|--------------:|
| 1 | Executing | 8s | 1 | 2 | 3,103 |
| 2 | Researching | 1m 14s | 2 | 4 | 2,114 |
| 3 | Tooling | 29s | 2 | 2 | 3,379 |
| 4 | Executing | 20s | 1 | 1 | 435 |
| 5 | Editing | 12s | 1 | 1 | 1,535 |
| 6 | Thinking | 0s | 1 | 0 | 1,365 |
| | **Total** | **2m 56s** | **8** | **10** | **11,931** |

## Prompt

```
create a task for standing up uireg in docker compose with tailscale ingress, check for the correct env vars
```

## What was done

**Files written/edited this turn:**

- `.prompts/output/20261128-2341__013-tailscale-service__tailscale-standup-task-env-check.md`

**Commands run:**

- `echo "=== .envrc.local.example ===" && cat .envrc.local.example && echo "=== ts service env ===" && `
- `date +%Y%m%d-%H%M && git branch --show-current`

**Worktree status after turn:**

```
M  docs/features/013-tailscale-service/plan.md
M  docs/features/013-tailscale-service/prd.md
M  docs/features/README.md
M  docs/overview.md
 M web/adl-ui/README.md
M  web/adl-ui/src/model/astJson.ts
M  web/adl-ui/src/model/factory.ts
M  web/adl-ui/src/model/index.ts
A  web/adl-ui/src/model/mappedVector.ts
MM web/adl-ui/src/solid/SolidFactory.tsx
M  web/adl-ui/src/solid/adlui.module.css
A  web/adl-ui/test/astJson.test.ts
A  web/adl-ui/test/mappedVector.test.ts
```

**Summary:**

**The env var check found one defect: `TS_AUTH_ONCE` is missing, and without it the first restart of the stack fails.** Task #1 carries the stand-up, and the fix is its step 0. I changed no code — you asked for a task and a check.

## The defect

`containerboot` v1.104.1 documents `TS_AUTH_ONCE` as: "if true, only attempt to log in if not already logged in. If false (the default, for backwards compatibility), forcibly log in every time the container starts."

`deploy/compose.yaml` does not set it, so the default holds. Your `TS_AUTHKEY` stays exported in `.envrc.local`, so every `restart` runs `tailscale up` again with a key that is single-use or expired. Worse, the compose comment and `deploy/README.md` both already promise the key is "read at the first start only" — that promise needs `TS_AUTH_ONCE: "true"` to be true. One line in the `ts` service environment closes it.

## The audit

| variable          | status                                    |
|-------------------|-------------------------------------------|
| `TS_AUTHKEY`      | correct                                   |
| `TS_HOSTNAME`     | correct                                   |
| `TS_STATE_DIR`    | correct; the cert cache sits under it     |
| `TS_SERVE_CONFIG` | correct                                   |
| `TS_USERSPACE`    | correct, and required — the default is on |
| `TS_AUTH_ONCE`    | **missing** — the defect above            |
| `TS_DOMAIN`       | not Tailscale's; ours, compose-side only  |

`TS_USERSPACE="false"` is load-bearing, not decoration: userspace is the image's default, and kernel mode is what keeps Serve's ports the only doors. The certificate cache lives at `TS_STATE_DIR/certs`, which the `ts-state` volume persists, so the certificate survives a `down` and `up` — that part of the design is right.

`TS_DOMAIN` is not a Tailscale variable. It is ours, read only by compose interpolation for `--public-url`, and never passed to the `ts` container. I left the name alone: it matches the convention the reference stack uses. Do not expect `containerboot` to read it.

Not wired, and neither blocks the stand-up: `TS_EXTRA_ARGS`, for `--advertise-tags`; and `TS_ENABLE_HEALTH_CHECK` with `TS_LOCAL_ADDR_PORT`, which would let `depends_on` wait on a healthy node rather than a started one.

## Two traps the task names

- **HTTPS must be on for the tailnet.** With it off, `containerboot` skips an HTTPS Serve entry with only a log line. The stack comes up and serves nothing, with no error. This is the likeliest first-run failure, and it is an admin console setting, not an env var.
- **A malformed `serve.json` kills the `ts` container**, and the two registry services share its namespace, so the whole stack dies with it. Read `logs ts` first on any failure.

One wrinkle: `containerboot` watches the serve config's parent directory, and compose bind-mounts the single file. An edit to `deploy/serve.json` needs a container restart, not a reload.

## The tree

Phase 5's edits are **uncommitted** — `docs/overview.md`, `docs/features/README.md`, and 013's `prd.md` and `plan.md`. Nothing is staged. Permission to commit does not carry over, so they wait on the word. The `web/adl-ui/` modifications in the tree are not mine and I did not touch them.

Sources: [containerboot v1.104.1](https://github.com/tailscale/tailscale/blob/v1.104.1/cmd/containerboot/main.go), [Tailscale Docker](https://tailscale.com/kb/1282/docker)

20261128 - 23:41 **Next**: say "commit" to land phase 5 and the `TS_AUTH_ONCE` fix, or run task #1's step 0 and the hand pass yourself.
