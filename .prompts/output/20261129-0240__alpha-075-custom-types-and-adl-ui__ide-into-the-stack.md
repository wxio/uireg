**Yes to all three: the IDE is built, you reach it by running one binary, and it is in the stack now.** The work is in `../uireg`, and nothing is staged.

## 1. Is the IDE implemented?

Yes. `uireg`'s feature **010-ide-mcp**, all seven phases, landed 2026-11-28, and it carried features 001, 002 and 003 with it — the editor and the build, the builder page, the agent surface.

| the part        | what it is                                                    |
|-----------------|---------------------------------------------------------------|
| `uireg-ide`     | the binary: `go/cmd/uireg-ide`, `go/idecmd` the package       |
| the page        | `web/ide`, embedded, a CodeMirror editor over a draft's files |
| the build       | `POST /v1/build`, esbuild in the binary                       |
| the preview     | the standard loader, on the IDE's own origin                  |
| the agent doors | errors, render, checks, `/v1/context.json`, the served rules  |
| `/mcp`          | the same surface as eleven MCP tools, over streamable HTTP    |

Two things about it are worth holding. It is a **client** of a registry, not a registry: `--registry` names the `/v1/` base its server-side client publishes to, and the page never asks a registry itself. And release is gated: `POST /v1/drafts/{id}/release` answers 403 unless the binary runs with `--allow-release`. The page's own publish button is not behind that flag.

Its one open check is a browser hand pass of the preview.

## 2. How do you get access?

Locally, now, with no stack:

```sh
cd ../uireg
task ide:site     # builds web/ide into the embed directory; once
task build        # writes bin/uireg-ide
bin/uireg-ide --registry http://127.0.0.1:8099
```

Then open `http://127.0.0.1:8101/`. A binary built without `task ide:site` answers 503 and a placeholder that names the task. Drafts land in `./drafts`, one directory per draft, plain files. `task serve` in another shell is the registry it publishes to.

On the tailnet, after this change and one `up` of the stack: `https://<node>.<tailnet-domain>:8449/`.

## 3. Added to the compose stack

In `../uireg`, which is the stack that may hold it. **This repository's stack must not**: `AGENTS.md`, "`uireg` left this repository", holds that this repository has no path into `../uireg` until `074-embed-uireg`, and `074` is not started.

| file                  | the change                                                            |
|-----------------------|-----------------------------------------------------------------------|
| `deploy/Dockerfile`   | `COPY web`, `task ide:site`, and a third binary, `uireg-ide`          |
| `deploy/compose.yaml` | the `uireg-ide` service and the `uireg-ide-drafts` volume             |
| `deploy/serve.json`   | `:8449`, HTTPS, proxied to the namespace's `127.0.0.1:8101`           |
| `deploy/README.md`    | the service's row, what it is, and the stake it raises                |
| `013`'s `plan.md`     | the "not in any phase" bullet: the IDE joined; the playground has not |

The service's shape: the image's third binary on the namespace's 8101, `--registry` the tailnet origin of `uireg-registry` at `:8448` — the origin the browser reaches too, because a member URL of the wrong origin is one the preview cannot fetch — and the drafts on a named volume, so a draft survives a stop and a start. `--allow-release` is **not** given.

**Checked, not assumed.** `docker compose config` resolves. The image builds: `docker build --target uireg` wrote `/app/uireg-ide`, and the container served the real built page — `GET /` answered 200 with 1,196 bytes of the IDE's own `index.html`, not the 503 placeholder — with `POST /mcp` answering 415 for a body with no JSON type, so the route is there. Its start-up log names the registry, the drafts root and the release refusal.

**One thing for your eye, and it is the reason this is a decision and not a chore.** The registries' hole is publish rights. The IDE's is **code execution**: it compiles and runs what a caller sends, on the stack's own origin, with no auth of its own, so every device the tailnet admits may run code in that stack. `deploy/README.md` now says it under "This is not a sandbox", with the two ways out: leave the service out of `compose.yaml`, or take its `:8449` entry out of `serve.json`, which closes the only door to it. **You start the stack** — it brings up a tailnet node:

```sh
cd ../uireg
docker compose -f deploy/compose.yaml up --build -d
```

## 4. Built, and not in any stack

In `uireg`, everything below is built and nothing below is in the compose stack.

| what                         | feature | why it is not there                                   |
|------------------------------|---------|-------------------------------------------------------|
| `uireg-playground`           | 008     | never added; the image does not build it either       |
| the wasm registry module     | 009     | a module, not a service; `proof-wasm/` is its page    |
| the `uireg` CLI              | 011     | a command you run; it needs no host                   |
| the registry library, stores | 005     | a library; `uireg serve` is the assembly in the stack |

The playground is the one with the same shape as the IDE — its own binary, its own embedded page, default `127.0.0.1:8100` — so adding it is the same four edits and about ten minutes. It mutates nothing and holds no store, which makes it the easy one.

009's wasm module has a `task wasm:proof` that stages a page you serve yourself; its open check is also a browser hand pass. 012, source modules, is not started.

**On this repository's side, the gap is bigger and it is by design.** The stack here — `bff`, mstate, mcomp, mcontroller, jaeger — serves the explorer and **nothing of `uireg`**. 072 removed adl-ui and the registry; `074-embed-uireg` is the way they come back, as a wasm module in the page, and it is not started. 075 brought the library back as a vendored copy for the definition dialog, so the page has custom types again, but no registry and no custom components fetched at run time.

Three open hand passes stand across both repositories: 009's proof page, 010's preview, and 013's operator pass on a real tailnet. The IDE in the stack adds a fourth, which is the `up` above.

20261129 - 02:40 **Next**: you run `docker compose -f deploy/compose.yaml up --build -d` in `../uireg` and open `:8449`; say the word and the playground joins on `:8450`.
