**The image build passed, and the playground page is in it.** The
stack is now three services behind the one tailnet node.

```
#19 [uireg 3/4] COPY --from=build /out/uireg-playground /app/uireg-playground
#21 naming to docker.io/library/uireg:deploy-013 done
exit=0
```

The image is 43.2 MB. I ran the playground out of it, with the flags
compose passes:

```
--- config.json: {"registry":"https://uireg.example.ts.net"}
--- /: 200   <title>uireg playground</title>
```

**The page is the real one, not the placeholder.** The grep for
`placeholder` and `503` in the served HTML returns 0, and the service
logged no "the page was not built" line. `task playground:site` ran
inside the build, before `go build`, as the embed needs.

## What changed

| file                  | the change                                                             |
|-----------------------|------------------------------------------------------------------------|
| `deploy/Dockerfile`   | `COPY web`, `task playground:site`, a third `go build`, a third `COPY` |
| `deploy/serve.json`   | TCP 8100, HTTPS, a handler proxying to `127.0.0.1:8100`                |
| `deploy/compose.yaml` | the `uireg-playground` service, in `ts`'s namespace, no volume         |
| `deploy/README.md`    | the table row, a "The playground" section, the page build's note       |
| `Taskfile.yml`        | `deploy:up` echoes the third origin                                    |

Three decisions:

- **Port 8100, not the 8449 I named last turn.** 8100 is the
  playground binary's own default, so one number is the loopback port
  and the Serve port, and no second number has to be kept in step.
- **`--registry` is the tailnet origin, `https://<node>.<domain>`,
  not the loopback.** The page fetches that base from the browser of a
  member device, where `127.0.0.1:8099` is that device's own machine.
  The cross-origin fetch works because the registry's read routes
  answer `Access-Control-Allow-Origin: *`; the two mutating routes
  answer no CORS header, and the playground calls neither.
- **A failed page build fails the image build**, unlike the tutorial's
  graceful skip. pnpm and node are pinned by the flake, so a failure
  there is real, and the alternative is a service that answers its
  placeholder on every route.

`docker compose config` renders the service, `serve.json` parses, the
README's tables are aligned by `repo-tools md-table-fmt`, and the
closed-name grep over `deploy/` and `Taskfile.yml` is empty. I removed
the `uireg:deploy-013` check tag.

**Unverified: a live `up`.** That needs your tailnet. One thing to
know before the first one with this change: `serve.json` is new to the
`ts` container, and Tailscale applies `TS_SERVE_CONFIG` on start, so
the new 8100 route needs a `down` and an `up` of `ts` — a
`docker compose restart` of the other services alone will not add it.

Five files are in the working tree, with three transcripts. Nothing is
staged.

20261129 - 00:12 **Next**: run `task deploy:up` on your tailnet, then say "commit".
