# The registry in a container

One image, three services, one volume each — behind **one tailnet
node**. The image holds all three binaries, the bundled components
and the pages; which binary runs is the compose service's command. A
`ts` service joins the tailnet and owns the stack's network
namespace; the three services listen on its loopback, and Tailscale
Serve routes the tailnet to each port, ending TLS with the tailnet's
own certificates. No port is published on any host interface.
`Dockerfile` beside this file builds the image, `compose.yaml` runs
the stack, and `serve.json` is the Serve config.

| service          | binary           | tailnet origin                         | TLS                     |
|------------------|------------------|----------------------------------------|-------------------------|
| `uireg`          | `uireg serve`    | `https://<node>.<tailnet-domain>/`     | the tailnet's, by Serve |
| `uireg-registry` | `uireg-registry` | `https://<node>.<tailnet-domain>:8448` | the tailnet's, by Serve |
| `uireg-ide`      | `uireg-ide`      | `https://<node>.<tailnet-domain>:8449` | the tailnet's, by Serve |

`uireg` is the local assembly, with the tutorial on board.
`uireg-registry` is the registry service: no tutorial, its own store,
and otherwise the same registry — the CLI and the page speak to
either one the same way.

`uireg-ide` is the web IDE and the MCP server, feature 010. It is the
one service that is a **client** of a registry: it publishes to
`uireg-registry` and resolves against it, and its page never asks a
registry itself. `/mcp` on the same origin is that surface as eleven
MCP tools over streamable HTTP, so an agent develops a component
through the doors a person uses. Its drafts sit on the
`uireg-ide-drafts` volume, which is not a store: no blob and no
binding lives there.

**The IDE builds and runs code a caller sends.** Read "This is not a
sandbox" below before you start it. `--allow-release` is not in its
command, so the agent surface's release door answers 403; the page's
own publish button does not read that flag and works.

The variables come first. Copy `.envrc.local.example` at the
repository root to `.envrc.local`, fill `TS_AUTHKEY` and `TS_DOMAIN`,
and run `direnv allow`. Then:

```sh
docker compose -f deploy/compose.yaml up --build -d
docker compose -f deploy/compose.yaml logs -f
docker compose -f deploy/compose.yaml down
```

`TS_AUTHKEY` is read at the first `up` only — the node's identity
then lives in the `ts-state` volume, so a restart needs no key. A
reader without a tailnet runs `task serve` instead.

The `uireg` service is then at `https://<node>.<tailnet-domain>/`,
from any device on the tailnet: the landing page at `/`, the admin
page at `/registry/`, the tutorial at `/tutorial/` and the JSON
routes under `/v1/`. Publish to it as to any registry, from any
member device:

```sh
task build
bin/uireg publish --dir example/geoloc \
  --registry https://<node>.<tailnet-domain>
```

No `--ca` is needed: the tailnet certificate is publicly trusted, so
every member device trusts it already.

## This is not a sandbox

**A component runs with the page's full authority, and the service
has no auth.** Read the "This is not a sandbox" section of the
repository's `README.md` before you run this. The tailnet changes
where the boundary sits, and this page says both halves.

**What the tailnet buys.** No port on any host interface, loopback
included. The wire to every caller is TLS under the tailnet's
certificates. The reachable set is the tailnet's member devices,
which Tailscale authenticates, and ACLs can narrow it further — that
is real, device-level authentication in front of the registry for
the first time.

**What it does not buy.** The registry still has no auth of its own.
**Every device the tailnet admits may publish a component and bind a
key**, and a component still runs with the page's full authority on
every page that resolves it. A binding is mutable: a published
`1.0.1` reaches every reader of a `^1.0.0` binding at the next
resolve. A tailnet shared with anyone you would not hand publish
rights to is the same hole as a published port.
`--insecure-anyone-may-publish` stays in the compose command as the
record of this, where it happens.

**The IDE raises the stake.** `uireg-ide` compiles and runs what a
caller sends it, on the stack's own origin, with no auth of its own.
Every device the tailnet admits may therefore run code in this stack.
The registries' hole is publish rights; the IDE's is code execution,
which is larger. A tailnet shared with anyone you would not hand a
shell to does not hold this service. Leave `uireg-ide` out of
`compose.yaml` on such a tailnet, or take its `:8449` entry out of
`serve.json`, which closes the only door to it.

**A shared node is a shared fate.** `ts` owns the stack's network
namespace, so it carries no memory limit and must not be killed: a
dead `ts` leaves all three services with a dead network.

## The registry service and its pair

Behind Serve, `uireg-registry` runs `--http`: Serve ends TLS with
the tailnet certificate, the adapter reads `X-Forwarded-Proto` for
the scheme, and no pair is generated under the root.

The pair path remains for a deploy without a tailnet. Left alone,
the service writes a self-signed pair under its root and logs the
certificate's fingerprint; `--cert`/`--key` take a real pair; and
`--ca`, or `UIREG_CA`, names the certificate a caller trusts.
Feature 007's [prd](../docs/features/007-registry-service/prd.md),
section 2, owns that path.

## The variables

| variable             | required | what it is                         |
|----------------------|----------|------------------------------------|
| `TS_AUTHKEY`         | first up | the auth key that enrols the node  |
| `TS_DOMAIN`          | yes      | the tailnet domain, `*.ts.net`     |
| `UIREG_NODE`         | no       | the node's name; default `uireg`   |
| `UIREG_HOST_PACKAGE` | no       | the import map key for a component |

`.envrc.local.example` at the repository root is the form: copy it to
`.envrc.local`, fill the values, run `direnv allow`.

The host package defaults to the placeholder, `@host/adl-ui`, because
the specifier belongs to the host page and not to this project. Set
it in `.envrc.local` to the page this registry serves. It is the
`uireg` service's alone: `uireg-registry` carries no scaffold, so it
has no flag for the variable to fill.

## One Dockerfile, two repositories

`Dockerfile` builds the same image in a clone of this repository and
in a host repository that holds this directory. The build argument
`SRC` names this directory inside the build context, and it defaults
to `.`:

```sh
# a clone, from the repository root
docker build -f deploy/Dockerfile --target uireg .

# a host repository, from its own root
docker build -f <dir>/deploy/Dockerfile --build-arg SRC=<dir> \
  --target uireg .
```

The toolchain is this repository's own `flake.nix`, so the image is
built with the versions the dev shell pins. The build reads nothing
above this directory.

## The tutorial needs the renderer

`task site` renders `docs/tutorial.md` into the binary with
`repo-tools artifacts`, and the build runs it before `go build`,
because the embed reads the directory at compile time. A pin of
`repo-tools` without the `artifacts` command leaves `/tutorial/` at
its committed placeholder, which answers 503 and names the task. The
registry and the other pages answer either way, and `uireg-registry`
serves no tutorial at all.

## The volumes

`ts-state` holds the node's identity and the Serve state. A `down`
keeps it, so a restart rejoins the tailnet without a new auth key.
`down --volumes` forgets the node too, and the next `up` needs a
fresh `TS_AUTHKEY`.

`uireg-serve` and `uireg-registry` each hold one store: the blobs,
one directory per version, and `bindings.json`. One store each: a
shared root would be one database under two writers, which the store
does not arbitrate. A `down` keeps both, so a published version and
a bound key come back at the next `up`. Delete every volume to start
from an empty node and empty registries:

```sh
docker compose -f deploy/compose.yaml down --volumes
```

The bundled components are not in a volume. They are in the image,
and `--components` publishes each version a registry does not hold at
start-up, so a fresh volume still answers for them.
