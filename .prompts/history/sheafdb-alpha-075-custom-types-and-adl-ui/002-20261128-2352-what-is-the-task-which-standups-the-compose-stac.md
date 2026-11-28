# 002 — what is the task which standups the compose stack with ts

- **When:** 2026-11-28 23:52:30 AEDT
- **Branch:** `sheafdb-alpha-075-custom-types-and-adl-ui`  ·  **HEAD:** `623e8ce`
- **Model:** `claude-opus-5`
- **Wall clock:** 41s
- **Tokens:** 3,479 output  ·  ~149,128 peak context
- **Agents:** 0
- **Session:** `8453fb75-94f3-4bcf-b9f9-b7c873ea1aa0`

## Phases

| # | Phase | Duration | Assistant steps | Tool calls | Output tokens |
|---|-------|---------:|----------------:|-----------:|--------------:|
| 1 | Researching | 2s | 1 | 1 | 180 |
| 2 | Tooling | 5s | 1 | 1 | 51 |
| 3 | Executing | 3s | 1 | 1 | 294 |
| 4 | Editing | 26s | 1 | 1 | 1,599 |
| 5 | Thinking | 3s | 1 | 0 | 1,355 |
| | **Total** | **41s** | **5** | **4** | **3,479** |

## Prompt

```
what is the task which standups the compose stack with ts
```

## What was done

**Files written/edited this turn:**

- `.prompts/output/20261128-2352__alpha-075-custom-types-and-adl-ui__the-standup-task.md`

**Commands run:**

- `date +%Y%m%d-%H%M`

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

**Task #1, "Stand up uireg in docker compose behind Tailscale ingress"**, status pending. It is the only task in the list. Here it is in full.

## Step 0 — fix first (the blocker)

Add `TS_AUTH_ONCE: "true"` to the `ts` service environment in `deploy/compose.yaml`. `containerboot` v1.104.1 documents the default as false "for backwards compatibility", which "forcibly log[s] in every time the container starts". `TS_AUTHKEY` stays exported in `.envrc.local`, so every restart re-runs `tailscale up` with a key that is single-use or expired. The compose comment and `deploy/README.md` both already claim the key is "read at the first start only" — true only with this set.

## Step 1 — the tailnet prerequisites

Not env vars, and the likeliest silent failure:

- **Enable MagicDNS and HTTPS certificates** in the admin console. With HTTPS off, `containerboot` skips an HTTPS Serve entry with only a log line: the stack comes up and serves nothing, with no error.
- Mint the auth key. If it is tagged, the tag needs ACL permission to serve.
- `TS_AUTHKEY` also accepts a `file:` prefix, which keeps the key out of the shell environment. Optional.

## Step 2 — the variables

Copy `.envrc.local.example` to `.envrc.local`, fill `TS_AUTHKEY` and `TS_DOMAIN`, run `direnv allow`. `TS_DOMAIN` is the domain only, with no node name and no scheme — compose builds the origin as `https://${UIREG_NODE:-uireg}.${TS_DOMAIN}`.

## Step 3 — up, and the checks

- `docker compose -f deploy/compose.yaml up --build -d`
- The node appears in the admin console as `uireg`, or `$UIREG_NODE`.
- `logs ts` shows the Serve config applied and a cert issued. **A malformed `serve.json` kills the `ts` container**, and the registry services share its namespace, so the stack dies with it — read `ts` first on any failure.
- The landing page answers at `https://<node>.<tailnet-domain>/` **from a second tailnet device**, not from the host alone.
- The registry service answers at the same origin on `:8448`.
- One publish lands: `bin/uireg publish --dir example/geoloc --registry https://<node>.<tailnet-domain>`. No `--ca` — the tailnet certificate is publicly trusted.
- Resolve a member URL and confirm its origin is the tailnet origin, not `127.0.0.1`. That is what `--public-url` is for.
- `restart`: the node keeps its identity and both stores. **This is the check that fails without step 0.**

## Step 4 — tick the plan

`plan.md`, "The hand pass", four bullets.

## The env var audit it carries

Correct as written: `TS_AUTHKEY`, `TS_HOSTNAME`, `TS_STATE_DIR`, `TS_SERVE_CONFIG`. `TS_USERSPACE="false"` is correct and required. Missing: `TS_AUTH_ONCE`. Not Tailscale's at all: `TS_DOMAIN`, which is ours and compose-side only. Unwired and optional: `TS_EXTRA_ARGS`, `TS_ENABLE_HEALTH_CHECK` with `TS_LOCAL_ADDR_PORT`.

## One caveat about where this lives

**The task list is this session's, not a file.** `plan.md` has the four hand-pass bullets, but step 0, the HTTPS prerequisite and the audit exist only here. If you want them to survive the session, they belong in `plan.md` or the PRD — say so and I will write them in.

20261128 - 23:52 **Next**: say "reapply" for phase 5's close into the 013 worktree, or "write the task into the plan" to make step 0 and the prerequisites durable.
