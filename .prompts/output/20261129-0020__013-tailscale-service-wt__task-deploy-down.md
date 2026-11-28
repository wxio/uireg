**Done: `task deploy:down`.** It stops the stack and names the three
volumes it keeps.

```
deploy:down: the stack is down. The volumes are kept:
  deploy_ts-state       the node's identity, so the next up needs no key
  deploy_uireg-serve    the uireg service's store
  deploy_uireg-registry the registry service's store
Forget all three with
  task deploy:down -- --volumes
```

The task's comment carries the lesson of the last turn, in the place
a person reads before running it:

> **A change to `serve.json` needs this task, and then `deploy:up`.**
> Tailscale reads `TS_SERVE_CONFIG` when `ts` starts, so a new Serve
> port does not reach a running node. A restart of `ts` alone is not
> enough either: it owns the stack's network namespace, and the other
> three services hold it by `network_mode`, so they go down and up
> with it.

`deploy/README.md` says the same, as its own paragraph under the
command block. Its two `docker compose ... down` lines are now
`task deploy:down` and `task deploy:down -- --volumes`.

The `deploy:up` echo now ends with `task deploy:down` in place of the
raw compose command.

Verified: `task --list-all` shows both tasks, `task deploy:down --dry`
renders the two commands, the three volume names match
`docker volume ls`, and the README's tables are aligned. **I did not
run the real `down`** — your stack is still up, and all three origins
answered 200 a minute ago.

`Taskfile.yml`, `deploy/README.md` and the three other deploy files
are in the working tree, with four transcripts. Nothing is staged.

20261129 - 00:20 **Next**: say "commit" and I stage the five files of
feature 013's playground work.
