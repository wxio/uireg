# 004 — has the playground been implemented? ie edit adl, see the adl-ui forms, see ui f

- **When:** 2026-11-29 00:05:58 AEDT
- **Branch:** `013-tailscale-service-wt`  ·  **HEAD:** `dcd726a`
- **Model:** `claude-opus-5`
- **Wall clock:** 42s
- **Tokens:** 2,724 output  ·  ~61,460 peak context
- **Agents:** 0
- **Session:** `f4eb918b-db98-409a-a44b-8f23aae9b906`

## Phases

| # | Phase | Duration | Assistant steps | Tool calls | Output tokens |
|---|-------|---------:|----------------:|-----------:|--------------:|
| 1 | Executing | 37s | 4 | 6 | 1,713 |
| 2 | Thinking | 0s | 1 | 0 | 1,011 |
| | **Total** | **42s** | **5** | **6** | **2,724** |

## Prompt

```
has the playground been implemented? ie edit adl, see the adl-ui forms, see ui for custom ui registered?
should the playground be accessible in the running compose stack?
```

## What was done

**Commands run:**

- `cd /home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service`
- `cd /home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service`
- `cd /home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service`
- `cd /home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service`
- `cd /home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service`
- `cd /home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service; grep -n 'target\|AS \|go build\|`

**Summary:**

**Two of the three work; ADL editing does not. And no — the playground is not in the compose stack, and I recommend adding it.**

## The playground, as it stands

Feature 008 landed all four phases on 2026-11-27 (`docs/features/008-playground/prd.md`, Status).

| what you asked                   | state | where                                                 |
|----------------------------------|-------|-------------------------------------------------------|
| edit the ADL                     | no    | the source pane is read-only                          |
| see the adl-ui form              | yes   | drawn from the AST on screen                          |
| see a registered component's UI  | yes   | the loader and the registry bar, phase 3              |

**The editing is the gap, and it is a known block, not an oversight.** The page holds three samples, compiled by `adlc` at build time into committed ASTs. `web/playground/src/App.tsx:96` says it on the page's own face: "read-only until the in-tab compiler lands". The compiler waits on the adl-go port of `adlc`, which is feature 005's blocker 0.1. So you pick a sample, you do not write a type.

The other two halves are real. The form comes only from the ADL on screen — the page ships no component of its own, by decision. When a registry binds a type, the loader resolves it, fetches it, checks the digest, runs it from a blob URL, and the bar names the component **and the store that answered**.

**`web/ide` is where you edit today.** Feature 010, six phases, landed 2026-11-28: CodeMirror over a virtual file set, `POST /v1/build` over esbuild in the binary, drafts, and publish. It edits a component's TypeScript, not ADL.

## The compose stack

`deploy/compose.yaml` runs two services, `uireg serve` and `uireg-registry`. `deploy/Dockerfile` builds two binaries, and `uireg-playground` is not one of them. So the playground is reachable at nothing on that node.

**It should be.** The stack's whole point is a registry the tailnet's devices reach, and the playground is the page that shows a registry answering a type. A member device with a browser and no checkout has no other way to see it. The cost is small: one more `go build` line, one more compose service on its own Serve port, one more handler in `serve.json`.

The authority is unchanged, and worth saying plainly: a component the playground loads runs on the page's origin with the page's full authority. That is the same sentence `deploy/README.md` already carries for the registry, and the playground's own start-up logs it.

**Port 8449** is the one to use — next after `uireg-registry`'s 8448, and `--registry` points at `https://<node>.<domain>` so the page asks the `uireg` service.

Nothing changed this turn. `Taskfile.yml`, `deploy/README.md` and two transcripts are in the working tree; nothing is staged.

20261129 - 00:14 **Next**: say the word and I add the playground as a third service — Dockerfile build line, compose service on 8449, `serve.json` handler, and the README's table; about 20 minutes.
