# 001 — create a task for standing up the compose stack. check TS_AUTHKEY is set.

- **When:** 2026-11-28 23:55:14 AEDT
- **Branch:** `013-tailscale-service-wt`  ·  **HEAD:** `623e8ce`
- **Model:** `claude-opus-5`
- **Wall clock:** 1m 15s
- **Tokens:** 5,178 output  ·  ~48,738 peak context
- **Agents:** 0
- **Session:** `f4eb918b-db98-409a-a44b-8f23aae9b906`

## Phases

| # | Phase | Duration | Assistant steps | Tool calls | Output tokens |
|---|-------|---------:|----------------:|-----------:|--------------:|
| 1 | Executing | 21s | 2 | 4 | 431 |
| 2 | Researching | 6s | 1 | 1 | 1,234 |
| 3 | Editing | 16s | 2 | 2 | 1,605 |
| 4 | Executing | 15s | 2 | 2 | 628 |
| 5 | Editing | 7s | 1 | 1 | 584 |
| 6 | Executing | 7s | 1 | 1 | 138 |
| 7 | Thinking | 0s | 1 | 0 | 558 |
| | **Total** | **1m 15s** | **10** | **11** | **5,178** |

## Prompt

```
create a task for standing up the compose stack. check TS_AUTHKEY is set.
```

## What was done

**Files written/edited this turn:**

- `Taskfile.yml`
- `deploy/README.md`

**Commands run:**

- `ls deploy/ && git log --oneline -1 && ls Taskfile*`
- `cat .envrc.local.example 2>/dev/null; echo ---; cat deploy/compose.yaml 2>/dev/null || cat deploy/do`
- `cat Taskfile.yml`
- `sed -n 1,200p deploy/README.md`
- `task --list-all 2>&1 | grep -i deploy; echo '--- dry:'; task deploy:up --dry 2>&1 | tail -20`
- `cd /home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service`
- `git grep -n -i -E 'sheafdb|mcomp|mstate|mproj|stagecraft' -- Taskfile.yml deploy/README.md; git stat`

**Worktree status after turn:**

```
 M Taskfile.yml
 M deploy/README.md
```

**Summary:**

**Done: `task deploy:up`.** It builds and starts the stack, and it refuses an unset `TS_AUTHKEY` on the first `up`.

The check, in `Taskfile.yml:538`:

```sh
if ! docker volume inspect deploy_ts-state >/dev/null 2>&1; then
  if [ -z "${TS_AUTHKEY:-}" ]; then
    echo "deploy:up: TS_AUTHKEY is not set, and this is the first up." >&2
    ...
    exit 1
  fi
fi
```

Two decisions, and why:

- **The check is skipped when the `ts-state` volume exists.** The node's identity lives there, so a restart rejoins the tailnet with no key. A key required on every run would refuse the plain restart that `deploy/README.md` documents.
- **`TS_DOMAIN` is not checked here.** `compose.yaml` already checks it, with `:?` and the same message. One check in one place.

`{{.CLI_ARGS}}` goes to compose, so `task deploy:up -- --force-recreate` works.

Verified: `task --list-all` shows the task, `task deploy:up --dry` renders both commands, and the guard refuses with an unset key and passes with one set. I did not run the real `up` — that needs your `TS_AUTHKEY` and a tailnet.

Also edited `deploy/README.md`: its command block now names the task, and one paragraph says what the check is and why compose cannot make it.

Both files are in the working tree. Nothing is staged.

20261128 - 14:32 **Next**: run `task deploy:up` with `.envrc.local` filled, then say "commit".
