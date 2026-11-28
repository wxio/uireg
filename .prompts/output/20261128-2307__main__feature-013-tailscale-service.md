Feature 013-tailscale-service is written: the PRD, the plan and the
index line. No network was touched, and nothing is staged.

**The files:**

- `docs/features/013-tailscale-service/prd.md` — the argument: a
  `ts` sidecar joins the tailnet, both registry services share its
  namespace by `network_mode: service:ts`, no port is published,
  and Tailscale Serve routes the tailnet to each loopback port.
- `docs/features/013-tailscale-service/plan.md` — five phases, all
  offline, plus the operator's hand pass on a real tailnet.
- `docs/features/README.md` — the 013 row in the index table.

**The decisions I took, one line each:**

- A `ts` sidecar, not `tsnet` in the binaries: the deploy concern
  stays in the compose file.
- Edit `deploy/compose.yaml` in place, as you asked: the
  loopback-publish run retires; a reader without a tailnet uses
  `task serve`.
- Serve ends TLS for both services; `uireg-registry` runs `--http`
  behind it, and `--public-url` names the tailnet origin.
- Kernel mode (`TS_USERSPACE=false`, `/dev/net/tun`, `NET_ADMIN`):
  in userspace mode every loopback listener would answer the
  tailnet.
- `.envrc.local.example` at the repository root: `TS_AUTHKEY`,
  `TS_DOMAIN`, `UIREG_NODE`, `UIREG_HOST_PACKAGE`. The `.envrc` →
  `.envrc.local` plumbing exists already.
- The listens move `0.0.0.0` → `127.0.0.1`, and
  `--insecure-anyone-may-publish` stays as the honest record:
  every device the tailnet admits may publish.
- Serve's `443` fronts `uireg`, `8448` fronts `uireg-registry`.

The security section says both halves: the tailnet buys device
authentication and no open port anywhere; it does not buy registry
auth — 007 section 4 stays deferred.

The PRD names no closed project and no path above the repository;
the reference stack is restated in the PRD's own terms.

Size of the implementation when you start it: an afternoon, most of
it the compose edit and the README rewrite.

20261128 - 23:07 **Next**: review the two files; say "commit" to land
the reservation, or name a decision to flip.
