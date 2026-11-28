# 005 — add the playground to the compose stack.

- **When:** 2026-11-29 00:11:32 AEDT
- **Branch:** `013-tailscale-service-wt`  ·  **HEAD:** `dcd726a`
- **Model:** `claude-opus-5`
- **Wall clock:** 3m 51s
- **Tokens:** 15,556 output  ·  ~89,978 peak context
- **Agents:** 0
- **Session:** `f4eb918b-db98-409a-a44b-8f23aae9b906`

## Phases

| # | Phase | Duration | Assistant steps | Tool calls | Output tokens |
|---|-------|---------:|----------------:|-----------:|--------------:|
| 1 | Researching | 6s | 1 | 1 | 190 |
| 2 | Executing | 28s | 2 | 2 | 1,400 |
| 3 | Editing | 33s | 7 | 7 | 3,536 |
| 4 | Researching | 3s | 1 | 1 | 87 |
| 5 | Editing | 17s | 3 | 3 | 1,379 |
| 6 | Executing | 5s | 2 | 2 | 390 |
| 7 | Researching | 8s | 1 | 1 | 226 |
| 8 | Editing | 28s | 5 | 5 | 3,094 |
| 9 | Researching | 11s | 1 | 1 | 231 |
| 10 | Editing | 6s | 2 | 2 | 1,058 |
| 11 | Researching | 3s | 1 | 1 | 130 |
| 12 | Editing | 9s | 3 | 3 | 874 |
| 13 | Executing | 1m 11s | 8 | 8 | 2,048 |
| 14 | Thinking | 0s | 1 | 0 | 913 |
| | **Total** | **3m 51s** | **38** | **37** | **15,556** |

## Prompt

```
add the playground to the compose stack.
```

## What was done

**Files written/edited this turn:**

- `deploy/Dockerfile`
- `deploy/serve.json`
- `deploy/compose.yaml`
- `Taskfile.yml`
- `deploy/README.md`

**Commands run:**

- `cd /home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service`
- `cd /home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service`
- `cd /home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service`
- `cd /home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service`
- `cd /home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service`
- `cd /home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service`
- `cd /home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service`
- `cd /home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service`
- `cd /home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service`
- `cd /home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service`
- `cd /home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service`
- `cd /home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service`

**Worktree status after turn:**

```
 M Taskfile.yml
 M deploy/Dockerfile
 M deploy/README.md
 M deploy/compose.yaml
 M deploy/serve.json
```

**Summary:**

The image build is running in the background. While it runs, here is what changed.

**Four files, one new service.**

| file                | the change                                                                 |
|---------------------|----------------------------------------------------------------------------|
| `deploy/Dockerfile` | `COPY web`, `task playground:site`, a third `go build`, a third `COPY`     |
| `deploy/serve.json` | TCP 8100, HTTPS, and a handler proxying to `127.0.0.1:8100`                |
| `deploy/compose.yaml` | the `uireg-playground` service, in `ts`'s namespace, no volume            |
| `deploy/README.md`  | the table row, a "The playground" section, and the page build's note       |
| `Taskfile.yml`      | `deploy:up` echoes the third origin                                        |

Three decisions:

- **Port 8100, not the 8449 I named last turn.** 8100 is the playground binary's own default, so one number is the loopback port and the Serve port, and no second number has to be kept in step.
- **`--registry` is the tailnet origin, `https://<node>.<domain>`, not the loopback.** The page fetches that base from the browser of a member device, where `127.0.0.1:8099` is that device's own machine. The cross-origin fetch works because the registry's read routes answer `Access-Control-Allow-Origin: *`; the two mutating routes answer no CORS header, and the playground calls neither.
- **A failed page build fails the image build**, unlike the tutorial's graceful skip. pnpm and node are pinned by the flake, so a failure there is real, and the alternative is a service that answers its placeholder on every route.

Verified so far: `task playground:site` builds the page, the binary built from it serves `/` with 200, and `/config.json` carries the origin the compose command passes:

```
{"registry":"https://uireg.example.ts.net"}
```

`docker compose config` renders the service, `serve.json` parses, the README's tables are aligned by `repo-tools md-table-fmt`, and the closed-name grep over `deploy/` and `Taskfile.yml` is empty.

**Still unverified: the image build and a live `up`.** The build is running now; the `up` needs your tailnet.

One thing to know before the first `up` with this change: `serve.json` is new to the `ts` container, and Tailscale applies `TS_SERVE_CONFIG` on start, so the new 8100 route needs a `down` and an `up` of `ts` — a `docker compose restart` of the other services alone will not add it.

All five files are in the working tree, with two transcripts. Nothing is staged.

20261129 - 00:14 **Next**: I report the image build when it finishes; then run `task deploy:up` on your tailnet.
