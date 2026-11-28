**Nothing was lost, and nothing is applied yet.** The diagnosis is
done; I was about to write to the 013 worktree when you stopped me.

## What I found

The tailscale work was never overridden. Phases 1 to 4 are committed
at `623e8ce`, and both trees hold that commit:

| tree                        | branch                  | state       |
|-----------------------------|-------------------------|-------------|
| `uireg`                     | the host worktree's     | the mix     |
| `uireg-013-tailscale-service` | `013-tailscale-service-wt` | clean    |

In both trees `deploy/compose.yaml` is the tailnet version,
`deploy/serve.json` is present, and so is `.envrc.local.example`. The
013 worktree is clean at phase 4.

**The one thing missing from the 013 worktree is phase 5's close**,
which was only ever staged, never committed: four doc files, 25 lines
added and 14 removed — `docs/overview.md`,
`docs/features/README.md`, and 013's `prd.md` and `plan.md`. It still
sits staged in the `uireg` tree, which is now on the host worktree's
branch.

I read the patch before moving it. It is purely 013's close — the
status paragraph, the phase 5 ticks, the overview sentence and table
row, the features index paragraph. Nothing from the other branch's
work is mixed into those four files.

## Where it stopped

I had the patch in hand and had applied none of it. The reapply is one
`git diff` piped into the worktree, then a read-back of the four
files. Two minutes.

## Also still open on 013

- The `TS_AUTH_ONCE` fix, step 0 of task #1 — not made in either tree.
- The operator's hand pass on a real tailnet.

## One thing to flag

**The `uireg` tree's current branch name carries the closed project's
name**, and `uireg` is treated as public. The workspace rule puts that
name out of this repository's code, docs, commit messages and prompt
output files; a branch name is pushed with the branch. I sanitised it
out of this file's name for that reason. Worth renaming the branch
before anything is pushed.

20261128 - 23:49 **Next**: say "reapply" and I move phase 5's close
into the 013 worktree, or name the branch rename first.
