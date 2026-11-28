# 003 — is the ide implemented?

- **When:** 2026-11-29 02:41:40 AEDT
- **Branch:** `sheafdb-alpha-075-custom-types-and-adl-ui`  ·  **HEAD:** `cef3efd`
- **Model:** `claude-opus-5`
- **Wall clock:** 10m 32s
- **Tokens:** 27,286 output  ·  ~242,870 peak context
- **Agents:** 0
- **Session:** `8ba96aa0-0326-459d-9603-696f5def58d9`

## Phases

| # | Phase | Duration | Assistant steps | Tool calls | Output tokens |
|---|-------|---------:|----------------:|-----------:|--------------:|
| 1 | Executing | 2m 14s | 13 | 17 | 6,946 |
| 2 | Editing | 5s | 1 | 1 | 376 |
| 3 | Researching | 8s | 1 | 1 | 124 |
| 4 | Editing | 47s | 3 | 3 | 1,477 |
| 5 | Executing | 11s | 2 | 2 | 204 |
| 6 | Editing | 21s | 3 | 3 | 1,706 |
| 7 | Researching | 12s | 1 | 1 | 124 |
| 8 | Editing | 35s | 1 | 1 | 1,243 |
| 9 | Executing | 12s | 2 | 2 | 613 |
| 10 | Editing | 22s | 4 | 4 | 1,184 |
| 11 | Researching | 3s | 1 | 1 | 78 |
| 12 | Editing | 39s | 3 | 3 | 1,878 |
| 13 | Researching | 5s | 1 | 1 | 121 |
| 14 | Editing | 48s | 3 | 3 | 1,682 |
| 15 | Executing | 2m 13s | 10 | 10 | 2,984 |
| 16 | Editing | 2s | 1 | 1 | 342 |
| 17 | Researching | 4s | 1 | 1 | 132 |
| 18 | Editing | 5s | 1 | 1 | 342 |
| 19 | Executing | 1m 20s | 4 | 4 | 3,909 |
| 20 | Thinking | 0s | 1 | 0 | 1,821 |
| | **Total** | **10m 32s** | **57** | **60** | **27,286** |

## Prompt

```
is the ide implemented?
how do I get access?
can you add it to the compose stack?
what else has been implemented that isn't available via the compose stack?
```

## What was done

**Files written/edited this turn:**

- `deploy/Dockerfile`
- `deploy/compose.yaml`
- `deploy/serve.json`
- `deploy/README.md`
- `docs/features/013-tailscale-service/plan.md`

**Commands run:**

- `pwd && git branch --show-current && echo "FEATURE: ${FEATURE_NO:-unset}/${FEATURE_NAME:-unset}"; ls `
- `git grep -rln -i "\bide\b" -- docs/features uireg 2>/dev/null | head -20; echo "=== uireg sibling fe`
- `cd ../uireg && cat docs/features/README.md 2>/dev/null | head -80`
- `cd ../uireg && ls docs/features/010-ide-mcp docs/features/001-embed-coding-harness docs/features/008`
- `cd ../uireg && ls deploy deploy/compose 2>/dev/null; echo "=== services in uireg compose:"; grep -n `
- `grep -n "^  [a-z][a-z0-9-]*:$" deploy/compose/compose.yaml | head -20; echo "=== uireg named in shea`
- `cd ../uireg && grep -n "^  [a-z][a-z0-9_-]*:" deploy/compose.yaml | head -25; echo "=== Taskfile tas`
- `cd ../uireg && sed -n '1,160p' deploy/compose.yaml`
- `cd ../uireg && cat deploy/serve.json; echo "=== 013 plan: not in any phase"; sed -n '/Not in any pha`
- `cd ../uireg && grep -rn "uireg-ide\|idecmd" Taskfile.yml README.md docs/*.md 2>/dev/null | head -20;`
- `cd ../uireg && sed -n '120,190p' docs/tutorial.md; echo "=== README 620-660"; sed -n '620,660p' READ`
- `cd ../uireg && git branch --show-current && git status --short | head && echo "=== playground addr d`
- `cd ../uireg && grep -n "uireg-ide\|uireg-playground\|ide:site\|playground:site\|go build\|^FROM\|^RU`
- `cd ../uireg && cat deploy/Dockerfile`
- `cd ../uireg && sed -n '186,300p' Taskfile.yml`
- `cd ../uireg && sed -n '1,60p' deploy/README.md`
- `cd ../uireg && sed -n '60,140p' deploy/README.md`
- `cd ../uireg && grep -n "two static binaries\|both binaries\|two services" deploy/Dockerfile deploy/c`
- `cd ../uireg && sed -n '1,10p' deploy/Dockerfile`
- `cd ../uireg && sed -n '1,30p' deploy/compose.yaml`
- … and 15 more

**Worktree status after turn:**

```
 M deploy/Dockerfile
 M deploy/README.md
 M deploy/compose.yaml
 M deploy/serve.json
 M docs/features/013-tailscale-service/plan.md
```

**Summary:**

**Yes to all three: the IDE is built, you reach it by running one binary, and it is in the stack now.** The work is in `../uireg`; nothing is staged.

## 1. Is the IDE implemented?

Yes — `uireg`'s feature **010-ide-mcp**, all seven phases, landed 2026-11-28, carrying 001, 002 and 003 with it.

| the part        | what it is                                                     |
|-----------------|----------------------------------------------------------------|
| `uireg-ide`     | the binary: `go/cmd/uireg-ide`, `go/idecmd` the package        |
| the page        | `web/ide`, embedded: a CodeMirror editor over a draft's files  |
| the build       | `POST /v1/build`, esbuild in the binary                        |
| the preview     | the standard loader, on the IDE's own origin                   |
| the agent doors | errors, render, checks, `/v1/context.json`, the served rules   |
| `/mcp`          | that same surface as eleven MCP tools, streamable HTTP         |

It is a **client** of a registry, not a registry: `--registry` names the `/v1/` base its server-side client publishes to, and the page never asks a registry itself. Release is gated — `POST /v1/drafts/{id}/release` answers 403 without `--allow-release`; the page's own publish button is not behind that flag. Its one open check is a browser hand pass of the preview.

## 2. How you get access

Locally, now:

```sh
cd ../uireg
task ide:site     # builds web/ide into the embed directory; once
task build        # writes bin/uireg-ide
bin/uireg-ide --registry http://127.0.0.1:8099
```

Then `http://127.0.0.1:8101/`. Built without `ide:site`, it answers 503 and a placeholder naming the task. Drafts land in `./drafts`, plain files. `task serve` in another shell is the registry it publishes to.

On the tailnet, after one `up`: `https://<node>.<tailnet-domain>:8449/`.

## 3. Added to the compose stack

In `../uireg`'s stack, which is the one that may hold it. **This repository's stack must not** — `AGENTS.md`, "`uireg` left this repository": no path into `../uireg` until `074-embed-uireg`, which is not started.

| file                  | the change                                                      |
|-----------------------|-----------------------------------------------------------------|
| `deploy/Dockerfile`   | `COPY web`, `task ide:site`, a third binary `uireg-ide`         |
| `deploy/compose.yaml` | the `uireg-ide` service, the `uireg-ide-drafts` volume         |
| `deploy/serve.json`   | `:8449`, HTTPS, proxied to the namespace's `127.0.0.1:8101`    |
| `deploy/README.md`    | the service's row, what it is, the stake it raises             |
| `013`'s `plan.md`     | the bullet: the IDE joined; the playground has not             |

**Checked, not assumed.** `docker compose config` resolves; the image built and holds `/app/uireg-ide`; the container served the real page — `GET /` 200, 1,196 bytes of the IDE's own `index.html`, not the placeholder — and `POST /mcp` answered 415 for a body with no JSON type, so the route is live.

**One thing for your eye.** The registries' hole is publish rights; the IDE's is **code execution** — it compiles and runs what a caller sends, on the stack's origin, with no auth of its own, so every device the tailnet admits may run code there. `deploy/README.md` says so now, with the two ways out: leave the service out of `compose.yaml`, or drop its `:8449` entry from `serve.json`. **You start the stack**, since it brings up a tailnet node: `docker compose -f deploy/compose.yaml up --build -d`.

## 4. Built, and in no stack

| what                         | feature | why not there                                      |
|------------------------------|---------|----------------------------------------------------|
| `uireg-playground`           | 008     | never added; the image does not build it either    |
| the wasm registry module     | 009     | a module, not a service; `proof-wasm/` is its page |
| the `uireg` CLI              | 011     | a command you run; it needs no host                |
| the registry library, stores | 005     | a library; `uireg serve` is the assembly in-stack  |

The playground has the IDE's exact shape — own binary, own embedded page, default `127.0.0.1:8100` — so it is the same four edits, about ten minutes, and it mutates nothing. 012 is not started.

**On this side the gap is bigger, and by design.** The stack here — `bff`, mstate, mcomp, mcontroller, jaeger — serves the explorer and nothing of `uireg`. 072 removed adl-ui and the registry; `074-embed-uireg` is how they return, as a wasm module in the page, not started. 075 brought the library back as a vendored copy for the definition dialog, so custom types work; there is still no registry and no run-time component fetch.

Open hand passes across both: 009's proof page, 010's preview, 013's operator pass — and now the `up` above.

20261129 - 02:40 **Next**: you run `docker compose -f deploy/compose.yaml up --build -d` in `../uireg` and open `:8449`; say the word and the playground joins on `:8450`.
