# The tailnet stack: implementation plan

The checklist for [prd.md](prd.md). A bullet is ticked in the commit
that lands it. No phase joins a tailnet, and no phase touches a
network; the one networked check is the hand pass at the end, and it
is the operator's.

## Legend

- `[ ]` not started
- `[~]` in progress — the bullet says what is missing
- `[x]` done and tested

## Phase 1 — the variables [4]

- [x] `.envrc.local.example` at the repository root: `TS_AUTHKEY`,
      `TS_DOMAIN`, `UIREG_NODE`, `UIREG_HOST_PACKAGE`, each exported
      with a one-line comment. The required two carry placeholders.
- [x] A line in the file says: copy to `.envrc.local`, then
      `direnv allow`. `.gitignore` holds `.envrc.local` already;
      confirm, change nothing.

**Done when**

- [x] A copy of the example to `.envrc.local` loads under direnv and
      exports the four names. Checked with a `sh` subshell for the
      four exports, and `direnv exec . true` for the chain; the copy
      is deleted after the check.

## Phase 2 — `serve.json` [3]

- [x] `deploy/serve.json`: two Web handlers, `443` to
      `http://127.0.0.1:8099` and `8448` to `http://127.0.0.1:8448`,
      both under `${TS_CERT_DOMAIN}`, both `HTTPS: true` in `TCP`.

**Done when**

- [x] The file parses as JSON. Its two backends match the listen
      addresses phase 3 writes. Parsed with `jq`; the backends match
      PRD section 2, and phase 3's check closes the loop.

## Phase 3 — the compose edit [1, 2]

- [x] The `ts` service: the pinned `tailscale/tailscale` image,
      `TS_AUTHKEY`, `TS_HOSTNAME` from `${UIREG_NODE:-uireg}`,
      `TS_STATE_DIR` on the `ts-state` volume, `TS_USERSPACE=false`,
      `TS_SERVE_CONFIG` over the mounted `serve.json`,
      `/dev/net/tun`, `NET_ADMIN`, no memory limit.
- [x] Both registry services: `network_mode: service:ts`,
      `depends_on: ts`, listen on `127.0.0.1`, no `ports:` entry.
- [x] `uireg-registry` runs `--http`.
- [x] `--public-url` on each names the tailnet origin, with `:?` on
      `TS_DOMAIN` and the example file in its message.
- [x] `--insecure-anyone-may-publish` stays on both, with the
      comment of PRD section 5 beside it.
- [x] The header comment retells the file: one node, no published
      port, Serve routes the tailnet, the variables and where they
      come from.

**Done when**

- [x] `docker compose -f deploy/compose.yaml config` renders with
      the example variables exported, and fails without `TS_DOMAIN`.
- [x] The rendered output holds no `ports:` and no `0.0.0.0`.

## Phase 4 — the page [5]

- [x] `deploy/README.md`: the service table's port column becomes
      the Serve ports on the tailnet origin; the run commands gain
      the variables; the volume section gains `ts-state`.
- [x] "This is not a sandbox" rewritten to PRD section 5: what the
      tailnet buys, what it does not, both halves in full.

**Done when**

- [x] The page reads true against the new compose file, and
      `md-table-fmt -n` reports nothing.

## Phase 5 — the close

- [x] `docs/overview.md`: the deploy's sentence follows the stack.
      Section 5's table gains 013's row.
- [x] Root `README.md` and `AGENTS.md`: the `deploy/` line still
      reads true. Checked; neither file changed.
- [x] The feature's line in `docs/features/README.md` stands from
      the reservation; confirm it still reads true. It does; the
      paragraph above the table now counts 013 as built.

**Done when**

- [x] `git grep -n '0\.0\.0\.0\|ports:' deploy/compose.yaml` returns
      nothing, and the public-repo grep of the root `AGENTS.md`
      returns nothing. Both checked over the working tree too.

## The hand pass — the operator's, on a real tailnet

- [ ] `docker compose -f deploy/compose.yaml up --build -d` with
      `.envrc.local` filled; the node appears on the tailnet.
- [ ] The landing page answers at the tailnet origin; the registry
      service answers at `:8448`.
- [ ] One publish from a member device lands on each service.
- [ ] A restart keeps the node identity and both stores.

## Not in any phase

- Auth on the mutating routes: 007 section 4, still deferred.
- A Serve port for the playground: its own, when it joins the stack.
  **The IDE joined on 2026-11-29**, asked for by hand: the image
  builds `uireg-ide` and its page, the `uireg-ide` service runs it on
  the namespace's 8101, Serve routes `:8449` to it, and
  `uireg-ide-drafts` holds the drafts. `deploy/README.md` carries the
  stake it raises — that service runs code a caller sends.
- Funnel or any exposure beyond the tailnet: PRD section 7.
