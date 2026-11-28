**Done.** `task deploy:up` now echoes the two origins after the stack starts.

`Taskfile.yml:449`:

```sh
origin="https://${UIREG_NODE:-uireg}.${TS_DOMAIN}"
echo "deploy:up: the stack is up, on the tailnet and nowhere else."
echo "  uireg          $origin/"
echo "  uireg-registry $origin:8448/"
```

With `TS_DOMAIN=tail1234.ts.net` and no `UIREG_NODE`:

```
  uireg          https://uireg.tail1234.ts.net/
  uireg-registry https://uireg.tail1234.ts.net:8448/
```

The lines then name the four paths of the `uireg` service — `/`,
`/registry/`, `/tutorial/` and `/v1/` — say the node takes a moment to
come up on the tailnet, and keep the `logs -f` and `down` commands.

**The origin is built from the same variables and the same defaults the
compose file uses**, `${UIREG_NODE:-uireg}` and `${TS_DOMAIN}`, so the
echoed address is the one both services carry in `--public-url`. A
second source for the node name is a line that goes stale.

Verified with `task deploy:up --dry` and by running the block with
`TS_DOMAIN` set. I did not run the real `up`.

`Taskfile.yml` and `deploy/README.md` are in the working tree, with the
transcript I wrote last turn. Nothing is staged.

20261129 - 00:01 **Next**: run `task deploy:up` with `.envrc.local` filled, then say "commit".
