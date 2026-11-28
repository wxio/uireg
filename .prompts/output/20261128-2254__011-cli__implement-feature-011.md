Feature 011, the CLI, is built: three phases on branch `011-cli`
(cut from 010's tip), `task test` green. The plan was small on
purpose; the audit was its spine.

## What landed, phase by phase

1. **The audit** (6d0cf51) — the CLI packages are client-only: every
   registry word crosses `/v1/` through `go/client`. One violation
   found and fixed: `listcmd` imported `go/server` for
   `DefaultMaxUpload`, which dragged the disk store into the graph;
   the constant moved to `go/registry`. The rule is written in
   `go/cmd/uireg`'s package comment, and `imports_test.go` walks the
   CLI packages' imports and refuses a new disk dependency.
2. **The docs** (ebac5b5) — README.md and the tutorial name the CLI
   as the deliverable and `serve` as the local registry beside the
   deployed services. The tests stance (no `uireg test`; the
   component directory owns its loop) is stated at the tutorial's
   loop. The spot-check against the built binary fixed two stale
   README claims: eleven subcommands, and `feedback render` has no
   `--json`.
3. **The record** (1470dfe) — `--ca`/`UIREG_CA` arrived with 007
   phase 2 (9e78f95); the second template stays policy with no task
   open. The commit is empty on purpose: phase 3 changed no file of
   its own, and the mark keeps the phase count one-to-one.

## The decisions to review

- Audit scope: the seven CLI packages; `servecmd` and the other
  binaries are exempt per the PRD.
- Noted, unchanged: `feedbackcmd` links the disk store transitively
  through `go/feedback`'s replay (004's design). The direct-import
  rule passes it; say the word if you want the transitive rule too.
- The tests stance is not in the scaffold templates — a template edit
  drifts the committed `example/` directories.

Everything is committed on the feature branch; nothing further is
staged.

20261128 - 22:54 **Next**: review the run's decision log in the final reply, then say which branches to merge.
