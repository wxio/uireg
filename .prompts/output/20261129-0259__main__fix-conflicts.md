All four merge conflicts are resolved in the working tree. Both `uireg-playground` (port `8100`) and `uireg-ide` (port `8449`) now run in the four-service tailnet stack.

- [deploy/Dockerfile](file:///home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service/deploy/Dockerfile): removes the duplicate `COPY ${SRC}/web /src/web`, runs both `task playground:site` and `task ide:site`, and builds and copies all four binaries.
- [deploy/serve.json](file:///home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service/deploy/serve.json): keeps both `:8100` (`http://127.0.0.1:8100`) and `:8449` (`http://127.0.0.1:8101`) beside `:443` and `:8448`.
- [deploy/compose.yaml](file:///home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service/deploy/compose.yaml): keeps both `uireg-playground` and `uireg-ide` under `network_mode: service:ts`, with all four named volumes.
- [deploy/README.md](file:///home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service/deploy/README.md): lists all four services, updates the service counts, documents `UIREG_HOST_PACKAGE` for `uireg-ide`, and adds `uireg-ide-drafts` under the volumes section.
- [Taskfile.yml](file:///home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service/Taskfile.yml): updates `deploy:up` and `deploy:down` to print all four origins and all four volumes.

Checks run:
- `git grep` finds no conflict markers in `deploy/` or `Taskfile.yml`.
- `jq` validates [deploy/serve.json](file:///home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service/deploy/serve.json).
- `docker compose -f deploy/compose.yaml config` renders all five services and four volumes with `TS_DOMAIN` set, has no `ports:` or `0.0.0.0`, and fails without `TS_DOMAIN`.
- `repo-tools md-table-fmt -n deploy/README.md` passes.

Nothing new is staged or committed. The four resolved files and [Taskfile.yml](file:///home/garym/devel/sheafdb-workspace/uireg-013-tailscale-service/Taskfile.yml) stay in the working tree while the merge remains open.

20261129 - 02:59 **Next**: review the working tree diff and say "commit" to stage the resolved files and finish the merge.
