**Done: `task deploy:up`.** It builds and starts the stack, and it refuses an unset `TS_AUTHKEY` on the first `up`.

The check, in `Taskfile.yml:538`:

```sh
if ! docker volume inspect deploy_ts-state >/dev/null 2>&1; then
  if [ -z "${TS_AUTHKEY:-}" ]; then
    echo "deploy:up: TS_AUTHKEY is not set, and this is the first up." >&2
    ...
    exit 1
  fi
fi
```

Two decisions, and why:

- **The check is skipped when the `ts-state` volume exists.** The node's identity lives there, so a restart rejoins the tailnet with no key. A key required on every run would refuse the plain restart that `deploy/README.md` documents.
- **`TS_DOMAIN` is not checked here.** `compose.yaml` already checks it, with `:?` and the same message. One check in one place.

`{{.CLI_ARGS}}` goes to compose, so `task deploy:up -- --force-recreate` works.

Verified: `task --list-all` shows the task, `task deploy:up --dry` renders both commands, and the guard refuses with an unset key and passes with one set. I did not run the real `up` — that needs your `TS_AUTHKEY` and a tailnet.

Also edited `deploy/README.md`: its command block now names the task, and one paragraph says what the check is and why compose cannot make it.

Both files are in the working tree. Nothing is staged.

20261128 - 14:32 **Next**: run `task deploy:up` with `.envrc.local` filled, then say "commit".
