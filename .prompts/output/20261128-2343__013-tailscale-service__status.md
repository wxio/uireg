**Feature 013 is code-complete, but the index is mixed: phase 5's four
doc files are staged beside twelve unrelated `web/adl-ui/` files.** A
commit now would land both as one. I did not stage any of it — my last
turn ended with an empty index.

## What is committed

On `013-tailscale-service`, four phase commits over the shaping one:

| commit    | phase                                       |
|-----------|---------------------------------------------|
| `623e8ce` | 4 — the page, `deploy/README.md`            |
| `489d5c6` | 3 — the compose edit, one tailnet node      |
| `0c3c066` | 2 — `serve.json`, the two Serve handlers    |
| `ec39a4a` | 1 — the variables, `.envrc.local.example`   |
| `37502d6` | the PRD and the plan                        |

## What is staged, and the problem

The index holds two unrelated changes at once:

- **013 phase 5, the close** — `docs/overview.md`,
  `docs/features/README.md`, and 013's `prd.md` and `plan.md`. This is
  the work that belongs in the next commit.
- **an adl-ui feature** — twelve files, about 1 060 lines:
  `mappedVector.ts` and `astJson.ts` new with their tests,
  `SolidFactory.tsx`, `factory.ts`, `index.ts` and
  `adlui.module.css`. Nothing to do with 013.

Two more things sit outside the index: `web/adl-ui/README.md` is
modified and unstaged, and `SolidFactory.tsx` is staged **and**
modified again since — so even the adl-ui half is not whole in there.

`git restore --staged web/adl-ui` separates them, and 013's close then
commits alone.

## What 013 still needs

1. **The `TS_AUTH_ONCE` fix** — the defect from the env audit, one
   line in the `ts` service. It is step 0 of task #1, and it is not
   made yet. `deploy/compose.yaml` and `deploy/README.md` both already
   promise behaviour that needs it.
2. **Phase 5's commit** — the close is written, not landed.
3. **The hand pass on a real tailnet** — the operator's, four bullets
   at the end of `plan.md`. Still open, and the only check that needs
   a network.

Task #1, "Stand up uireg in docker compose behind Tailscale ingress",
is pending and carries all three.

20261128 - 23:43 **Next**: run
`git restore --staged web/adl-ui`, then say "commit" to land 013's
close on its own.
