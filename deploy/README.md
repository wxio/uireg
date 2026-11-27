# The registry in a container

One image, one service, one volume. The image holds the `uireg`
binary, the bundled components and the pages. `Dockerfile` beside this
file builds it, and `compose.yaml` beside it runs it.

```sh
docker compose -f deploy/compose.yaml up --build -d
docker compose -f deploy/compose.yaml logs -f
docker compose -f deploy/compose.yaml down
```

The registry is then at `http://127.0.0.1:8099/`: the landing page at
`/`, the admin page at `/registry/`, the tutorial at `/tutorial/` and
the JSON routes under `/v1/`. Publish to it as to any registry:

```sh
task build
bin/uireg publish --dir example/geoloc --registry http://127.0.0.1:8099
```

## This is not a sandbox

**A component runs with the page's full authority, and the service
has no auth.** Read the "This is not a sandbox" section of the
repository's `README.md` before you run this. Anyone who reaches the
port may publish a component and bind a key, and a binding is
mutable: a published `1.0.1` reaches every reader of a `^1.0.0`
binding at the next resolve.

**The container listens on `0.0.0.0`, and `compose.yaml` gives it
`--insecure-anyone-may-publish`.** It has to: a service that listens
on the container's own loopback answers no published port. **The
guard is the publish, not the flag.** `ports` names
`127.0.0.1:8099:8099`, so the port is on this machine's loopback and
nothing off this machine reaches it.

**Do not take that `127.0.0.1` out.** A publish of `8099:8099` puts
the registry on every interface of the host, with no auth in front of
it. A proxy that ends TLS in front of the container is the same hole,
unless the proxy asks for a credential.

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
registry and the other two pages answer either way.

## The volume

`uireg-registry` holds the store: the blobs, one directory per
version, and `bindings.json`. A `down` keeps it, so a published
version and a bound key come back at the next `up`. Delete it to
start from an empty registry:

```sh
docker compose -f deploy/compose.yaml down --volumes
```

The bundled components are not in the volume. They are in the image,
and `serve --components` publishes each version the registry does not
hold at start-up, so a fresh volume still answers for them.
