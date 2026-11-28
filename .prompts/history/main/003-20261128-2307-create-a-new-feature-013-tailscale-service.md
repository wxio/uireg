# 003 — create a new feature 013-tailscale-service

- **When:** 2026-11-28 23:07:28 AEDT
- **Branch:** `main`  ·  **HEAD:** `1d64c50`
- **Model:** `claude-fable-5`
- **Wall clock:** 4m 31s
- **Tokens:** 19,474 output  ·  ~78,360 peak context
- **Agents:** 0
- **Session:** `8bd9fcd4-135a-488a-8b84-373126623cc9`

## Phases

| # | Phase | Duration | Assistant steps | Tool calls | Output tokens |
|---|-------|---------:|----------------:|-----------:|--------------:|
| 1 | Executing | 9s | 2 | 2 | 1,620 |
| 2 | Researching | 4s | 1 | 2 | 162 |
| 3 | Executing | 9s | 2 | 4 | 749 |
| 4 | Researching | 1m 11s | 1 | 2 | 169 |
| 5 | Executing | 1m 40s | 2 | 2 | 8,524 |
| 6 | Editing | 25s | 3 | 3 | 5,714 |
| 7 | Executing | 28s | 5 | 5 | 796 |
| 8 | Editing | 7s | 1 | 1 | 946 |
| 9 | Thinking | 0s | 1 | 0 | 794 |
| | **Total** | **4m 31s** | **18** | **21** | **19,474** |

## Prompt

```
create a new feature 013-tailscale-service
don't touch the network

look at ../sheafdb, specifically ../sheafdb/deploy/compose

write the prd and plan specifying;
- make a .envrc.local.example
- edit compose to proxy all traffic via a ts service
- etc.
```

## What was done

**Files written/edited this turn:**

- `docs/features/013-tailscale-service/prd.md`
- `docs/features/013-tailscale-service/plan.md`
- `docs/features/README.md`
- `.prompts/output/20261128-2307__main__feature-013-tailscale-service.md`

**Commands run:**

- `pwd && git branch --show-current && ls docs/features/ && ls deploy/ && ls ../../sheafdb/deploy/compo`
- `ls ../sheafdb/deploy/compose/ && ls deploy/`
- `cat /home/garym/devel/sheafdb-workspace/uireg/.envrc 2>/dev/null; ls /home/garym/devel/sheafdb-works`
- `ls docs/features/007-registry-service/ docs/features/010-ide-mcp/ docs/features/011-cli/ && head -60`
- `cat docs/features/README.md && grep -n envrc .gitignore && grep -rn "X-Forwarded-Proto" go/ --includ`
- `mkdir -p docs/features/013-tailscale-service`
- `md-table-fmt docs/features/README.md docs/features/013-tailscale-service/prd.md docs/features/013-ta`
- `direnv exec . md-table-fmt docs/features/README.md docs/features/013-tailscale-service/prd.md docs/f`
- `direnv exec . repo-tools --help 2>&1 | head -30`
- `direnv exec . repo-tools md-table-fmt docs/features/README.md docs/features/013-tailscale-service/pr`
- `date +%Y%m%d-%H%M`

**Worktree status after turn:**

```
 M docs/features/README.md
```

**Summary:**

Feature 013-tailscale-service is written: the PRD, the plan and the index line. No network was touched, and nothing is staged.

**The files:**

- `docs/features/013-tailscale-service/prd.md` — the argument: a `ts` sidecar joins the tailnet, both registry services share its namespace by `network_mode: service:ts`, no port is published, and Tailscale Serve routes the tailnet to each loopback port.
- `docs/features/013-tailscale-service/plan.md` — five phases, all offline, plus the operator's hand pass on a real tailnet.
- `docs/features/README.md` — the 013 row in the index table.

**The decisions I took, one line each:**

- A `ts` sidecar, not `tsnet` in the binaries: the deploy concern stays in the compose file.
- Edit `deploy/compose.yaml` in place, as you asked: the loopback-publish run retires; a reader without a tailnet uses `task serve`.
- Serve ends TLS for both services; `uireg-registry` runs `--http` behind it, and `--public-url` names the tailnet origin.
- Kernel mode (`TS_USERSPACE=false`, `/dev/net/tun`, `NET_ADMIN`): in userspace mode every loopback listener would answer the tailnet.
- `.envrc.local.example` at the repository root: `TS_AUTHKEY`, `TS_DOMAIN`, `UIREG_NODE`, `UIREG_HOST_PACKAGE`. The `.envrc` → `.envrc.local` plumbing exists already.
- The listens move `0.0.0.0` → `127.0.0.1`, and `--insecure-anyone-may-publish` stays as the honest record: every device the tailnet admits may publish.
- Serve's `443` fronts `uireg`, `8448` fronts `uireg-registry`.

The security section says both halves: the tailnet buys device authentication and no open port anywhere; it does not buy registry auth — 007 section 4 stays deferred.

The PRD names no closed project and no path above the repository; the reference stack is restated in the PRD's own terms.

Size of the implementation when you start it: an afternoon, most of it the compose edit and the README rewrite.

20261128 - 23:07 **Next**: review the two files; say "commit" to land the reservation, or name a decision to flip.
