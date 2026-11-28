Stopped.

**It works now.** `https://uireg.tailb9af6f.ts.net:8100/` answers 200
and serves the page (`<title>uireg playground</title>`), and
`/config.json` names the registry:
`{"registry":"https://uireg.tailb9af6f.ts.net"}`.

The cause was what I flagged: `ts` was still the container from before
the `serve.json` edit, so it had proxy handlers for 8099 and 8448
only. I ran `down` then `task deploy:up`. The volumes survived — the
node kept its identity, and the registry still lists
`ui_cust_comp.Geoloc 1.1.0` and `ui_date.Date 1.0.0`.

All three origins answer from this host:

```
https://uireg.tailb9af6f.ts.net/                    200
https://uireg.tailb9af6f.ts.net:8448/v1/index.json  200
https://uireg.tailb9af6f.ts.net:8100/               200
```

The stack is running. Five files are in the working tree; nothing is
staged.

20261129 - 00:19 **Next**: open the playground at
https://uireg.tailb9af6f.ts.net:8100/, then say "commit".
