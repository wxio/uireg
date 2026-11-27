# The registry in a container

One image, two services, one volume each. The image holds both
binaries, the bundled components and the pages; which binary runs is
the compose service's command. `Dockerfile` beside this file builds
it, and `compose.yaml` beside it runs it.

| service          | binary           | port                     | TLS              |
|------------------|------------------|--------------------------|------------------|
| `uireg`          | `uireg serve`    | `http://127.0.0.1:8099`  | none             |
| `uireg-registry` | `uireg-registry` | `https://127.0.0.1:8448` | a generated pair |

`uireg` is the local assembly, with the tutorial on board.
`uireg-registry` is the registry service: HTTPS by default, no
tutorial, and otherwise the same registry — the CLI and the page speak
to either one the same way.

```sh
docker compose -f deploy/compose.yaml up --build -d
docker compose -f deploy/compose.yaml logs -f
docker compose -f deploy/compose.yaml down
```

The `uireg` service is then at `http://127.0.0.1:8099/`: the landing
page at `/`, the admin page at `/registry/`, the tutorial at
`/tutorial/` and the JSON routes under `/v1/`. Publish to it as to any
registry:

```sh
task build
bin/uireg publish --dir example/geoloc --registry http://127.0.0.1:8099
```

## This is not a sandbox

**A component runs with the page's full authority, and the service
has no auth.** Read the "This is not a sandbox" section of the
repository's `README.md` before you run this. Anyone who reaches a
port may publish a component and bind a key, and a binding is
mutable: a published `1.0.1` reaches every reader of a `^1.0.0`
binding at the next resolve.

**Each container listens on `0.0.0.0`, and `compose.yaml` gives it
`--insecure-anyone-may-publish`.** It has to: a service that listens
on the container's own loopback answers no published port. **The
guard is the publish, not the flag.** `ports` names the host's
loopback — `127.0.0.1:8099:8099` and `127.0.0.1:8448:8448` — so
nothing off this machine reaches either port.

**Do not take that `127.0.0.1` out.** A publish of `8099:8099` puts
the registry on every interface of the host, with no auth in front of
it. TLS does not change that: the generated pair keeps the wire
private and authenticates no caller. A proxy that ends TLS in front
of a container is the same hole, unless the proxy asks for a
credential.

## The registry service and its pair

`uireg-registry` serves HTTPS from the first start: it writes a
self-signed pair under its root, `/registry/tls/cert.pem` and
`/registry/tls/key.pem`, logs the certificate's fingerprint, and
reuses the pair after that. The root is the named volume, so a
restart keeps the certificate. Delete the volume to regenerate it.

A caller trusts the pair by its certificate. Copy it out of the
volume, then give it to curl or to the CLI:

```sh
docker compose -f deploy/compose.yaml cp \
  uireg-registry:/registry/tls/cert.pem /tmp/uireg-ca.pem

curl --cacert /tmp/uireg-ca.pem https://127.0.0.1:8448/v1/index.json
bin/uireg publish --dir example/geoloc \
  --registry https://127.0.0.1:8448 --ca /tmp/uireg-ca.pem
```

`UIREG_CA` names the same file where the flag is absent. A real pair
goes in with `--cert`/`--key`, and `--http` serves plain, for a proxy
that ends the TLS and sends `X-Forwarded-Proto`.

## The one thing to set

| variable             | what it does                                          |
|----------------------|-------------------------------------------------------|
| `UIREG_HOST_PACKAGE` | the import map key a component imports its types from |

The host package defaults to the placeholder, `@host/adl-ui`, because
the specifier belongs to the host page and not to this project. Set
it to the page this registry serves:

```sh
UIREG_HOST_PACKAGE=@acme/adl-ui \
  docker compose -f deploy/compose.yaml up --build -d
```

It is the `uireg` service's alone: `uireg-registry` carries no
scaffold, so it has no flag for the variable to fill.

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

`uireg-serve` and `uireg-registry` each hold one store: the blobs,
one directory per version, and `bindings.json` — and, under
`uireg-registry`, the `tls/` pair beside them. One store each: a
shared root would be one database under two writers, which the store
does not arbitrate. A `down` keeps both volumes, so a published
version and a bound key come back at the next `up`. Delete them to
start from empty registries:

```sh
docker compose -f deploy/compose.yaml down --volumes
```

The bundled components are not in a volume. They are in the image,
and `--components` publishes each version a registry does not hold at
start-up, so a fresh volume still answers for them.
