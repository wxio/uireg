# 013-tailscale-service: the compose stack behind a tailnet node

This feature puts the compose stack of `deploy/` behind **one
Tailscale node**. A `ts` service joins the tailnet; the two registry
services share its network namespace and listen on its loopback; no
service publishes a port on the host; and Tailscale Serve routes the
tailnet to each loopback port, ending TLS with the tailnet's own
certificates. The stack then answers at
`https://<node>.<tailnet-domain>/` from any device on the tailnet,
and at nothing else — not even the host's own loopback, except
through the tailnet. Today's `deploy/compose.yaml` publishes each
port on the host's loopback and leans on that as its whole guard
(007 [prd](../007-registry-service/prd.md) section 5,
[deploy/README.md](../../../deploy/README.md)); this feature replaces
that guard with the tailnet's membership, and says plainly what that
buys and what it does not.

**Status.** Built: all five phases of [plan.md](plan.md) — the
variables (section 4), `serve.json` (section 3), the compose edit
(sections 1 and 2), the page (section 5) and the close — landed
2026-11-28. Reserved the same day, with the PRD and the plan. The
one open check is the operator's hand pass on a real tailnet
(section 6). It touches the deploy alone — no Go change, no wire
change; 007 owns the service it fronts.

## Decisions at a glance

### how the stack joins the tailnet

- [x] **a `ts` sidecar service, the `tailscale/tailscale` image**
      (section 1), and `network_mode: service:ts` on the registry
      services: the deploy concern stays in the compose file, and the
      binaries do not change
- [ ] `tsnet` in the binaries: the registry would carry a VPN stack
      so that one deploy shape works; the compose file is the deploy,
      and 007 argued one service, one job
- [ ] the host's own `tailscaled`, with published ports bound to the
      tailnet address: it ties the stack to host state the compose
      file cannot see, and a wrong bind is the open-interface hole
      README.md warns about

### the file

- [x] **edit `deploy/compose.yaml` in place** (section 2): the
      compose stack is the tailnet stack. A reader without a tailnet
      still has the one-command local run, `task serve`, and the
      image still builds alone; what retires is the loopback-publish
      compose run
- [ ] a second compose file beside it: two stacks drift, and the
      loopback one keeps alive the `ports:` pattern this feature
      exists to remove

### the wire

- [x] **Serve ends TLS for both services** (section 3):
      `uireg-registry` runs `--http` behind it, the scheme rides
      `X-Forwarded-Proto`, and `--public-url` names the tailnet
      origin. One certificate story, the tailnet's, already trusted
      on every member device
- [ ] keep the generated pair and forward raw TCP: a second,
      self-signed certificate for every caller to trust, bought for
      nothing — TLS inside the namespace crosses no wire

### kernel or userspace networking

- [x] **kernel mode**: `TS_USERSPACE=false`, `/dev/net/tun`,
      `NET_ADMIN` (section 1). In userspace mode an inbound tailnet
      connection to any port is dialled on the namespace's loopback,
      so every loopback listener would answer the tailnet. Kernel
      mode leaves Serve's ports as the only doors
- [ ] userspace mode, no device and no capability: a smaller
      container, and a wider surface than the serve config names

### the variables

- [x] **`.envrc.local.example` at the repository root** (section 4):
      the tailnet variables documented as a file to copy.
      `.envrc` already sources `.envrc.local`, `.gitignore` already
      holds it, and direnv exports what compose reads
- [ ] a `deploy/.env` file: compose reads it by itself, but the rest
      of the repository would not, and the shell already has the
      direnv path

## 1. The `ts` service

One service joins the tailnet and owns the stack's network
namespace:

- **the image is pinned**, `tailscale/tailscale:<version>`, the
  version written in the file as every other image here is;
- **`TS_AUTHKEY`** is read at the first start only; the node's
  identity then lives in the `ts-state` named volume, so a restart
  needs no key;
- **`TS_HOSTNAME`** is `${UIREG_NODE:-uireg}`: the node has a stable
  default name, and the variable renames it where one tailnet holds
  several stacks;
- **`TS_SERVE_CONFIG`** names `serve.json`, mounted read-only from
  beside the compose file (section 3);
- **kernel mode**: `TS_USERSPACE=false`, the `/dev/net/tun` device,
  the `NET_ADMIN` capability — the argument is in the decisions
  above;
- **no memory limit**: the other services live in its namespace, and
  a kill of `ts` leaves them with a dead network.

## 2. The services behind it

Both registry services change the same way:

- **`network_mode: service:ts`** and `depends_on: ts`: one
  namespace, `ts`'s;
- **the `ports:` entries go.** Nothing is published on the host.
  This is the line the feature is for: a `ports:` entry anywhere in
  the file is a defect;
- **the listen moves from `0.0.0.0` to `127.0.0.1`.** The old file
  listened wide because a published port needs it; Serve proxies to
  loopback, so the wide listen is now surface for nothing. `uireg`
  keeps `8099`, `uireg-registry` keeps `8448`;
- **`uireg-registry` runs `--http`**: Serve ends TLS, and the
  adapter already reads `X-Forwarded-Proto` (007
  [prd](../007-registry-service/prd.md) section 2);
- **`--public-url` names the tailnet origin**:
  `https://${UIREG_NODE:-uireg}.${TS_DOMAIN}` for `uireg`, and the
  same with `:8448` for `uireg-registry`. A member URL of any other
  origin is one the page cannot fetch;
- **`--insecure-anyone-may-publish` stays.** A loopback listen no
  longer trips the refusal, but the flag is the stack's honest
  record: the tailnet reaches the port, and anyone it admits may
  publish (section 5).

The volumes, the memory limits and `UIREG_HOST_PACKAGE` carry over
unchanged.

## 3. `serve.json`

A new file beside the compose file, mounted into `ts`. Two Web
handlers, each ending TLS with the tailnet certificate and proxying
to a loopback port:

| Serve port | service          | backend                 |
|------------|------------------|-------------------------|
| `443`      | `uireg`          | `http://127.0.0.1:8099` |
| `8448`     | `uireg-registry` | `http://127.0.0.1:8448` |

`uireg` takes `443` because it is the stack's face — the landing
page, the admin page, the tutorial, `/v1/`. `uireg-registry` keeps
its own number so the two keep distinct origins and distinct stores,
as [deploy/README.md](../../../deploy/README.md) argues today.
`${TS_CERT_DOMAIN}` in the file is substituted by Tailscale when it
loads the config; no other templating is needed.

## 4. The variables, and `.envrc.local.example`

Three variables run the stack, and one carries over:

| variable             | required | what it is                        |
|----------------------|----------|-----------------------------------|
| `TS_AUTHKEY`         | first up | the auth key that enrols the node |
| `TS_DOMAIN`          | yes      | the tailnet domain, `*.ts.net`    |
| `UIREG_NODE`         | no       | the node name; default `uireg`    |
| `UIREG_HOST_PACKAGE` | no       | as today; deploy/README.md        |

`.envrc.local.example` at the repository root documents them as a
file to copy to `.envrc.local`: each variable exported, with its
comment, the required ones filled with placeholders. The plumbing
already exists — `.envrc` sources `.envrc.local`, `.gitignore`
ignores it, and direnv exports into the shell compose reads.
`TS_DOMAIN` interpolates with `:?` in the compose file, so an `up`
without it fails with a message that names the example file.

## 5. Security

The stance of README.md, "This is not a sandbox", carries over
whole. What this feature changes is where the boundary sits, and the
page must say both halves:

- **What it buys.** No port on any host interface, loopback
  included. The wire to every caller is TLS under the tailnet's
  certificates. The reachable set is the tailnet's member devices,
  which Tailscale authenticates, and ACLs can narrow further — that
  is real, device-level authentication in front of the registry for
  the first time.
- **What it does not buy.** The registry still has no auth of its
  own. **Every device the tailnet admits may publish a component and
  bind a key**, and a component still runs with the page's full
  authority on every page that resolves it. A tailnet shared with
  anyone you would not hand publish rights to is the same hole as a
  published port. The insecure flag stays in the command so the file
  says this where it happens.
- **A shared node is a shared fate**: `ts` has no memory limit and
  must not be killed, exactly as the namespace owner it is.

## 6. The checks

No check in this repository joins a tailnet, and no phase of the
plan touches a network. What can be checked offline is:

- `docker compose -f deploy/compose.yaml config` renders with the
  example variables exported, and fails without `TS_DOMAIN`;
- the rendered file holds no `ports:` entry and no `0.0.0.0`;
- `serve.json` parses, and its backends match the listen addresses
  in the compose file.

The one check that needs a tailnet — up, the landing page over the
tailnet origin, one publish from a member device, a restart that
keeps the node identity — is a hand pass, the operator's, recorded
in the plan as theirs.

## 7. Not in this feature

Auth on the mutating routes: 007 section 4 deferred it, and a
tailnet boundary does not close it. The playground and IDE services
in the compose file: the stack ships the two registry services it
ships today, and a service added later gets a Serve port then.
Funnel, subnet routing, or any exposure beyond the tailnet. Any Go
change: the flags this feature uses all exist.
