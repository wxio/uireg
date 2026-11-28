All twelve PRDs read. Here is the order and the judgment.

## The implementation order

The order is stated in `docs/features/README.md` and repeated in each
stub's status paragraph:

1. **005 embeddable-library** — first.
2. **009 wasm-registry** — second.
3. **The host repository's embedding work** — outside this repository.
4. **007, 008, 010, 011, 012** — on demand, in no set order.

Outside the order: **000** is the standing workflow feature and never
closes. **004** is built (2026-11-27, phases 1–8 ticked). **001–003**
predate the breakup; they are the arguments 010 packages, so they run
when 010 does — internally 001 → 002 → 003.

## Readiness, feature by feature

| nnn | prd.md readiness                                     | plan.md               |
|-----|------------------------------------------------------|-----------------------|
| 000 | complete for its scope; parts added as prompts ask   | per-part; dev-shell ✓ |
| 001 | strong stub: kb-backed ticks, real sections, 2 opens | none                  |
| 002 | strong stub: sections written, 2 open ends           | none                  |
| 003 | strong stub: sections written, first tick may move   | none                  |
| 004 | complete and corrected in place; built               | ticked, phases 1–8    |
| 005 | ticks set; all 6 sections are "to write"; 1 open     | skeleton, phase 1 ✓   |
| 007 | one status paragraph; opens named, no decisions      | none                  |
| 008 | thin but real: 2 settled decisions with their tables | none                  |
| 009 | one status paragraph; no decisions, no sections      | none                  |
| 010 | one status paragraph; delegates decisions to 001–003 | none                  |
| 011 | status plus one landed decision (host-package)       | none                  |
| 012 | status plus the model (Go modules) and 3 opens       | none                  |

## The judgments that matter

- **005 is ready to start, and only just.** The decisions are ticked
  and phase 1 of the plan is concrete: extract `go/registry`, no
  behaviour change, `task test` as the gate. But the PRD's six
  sections are empty, the plan says of itself "the plan is a
  skeleton", and the browser-side store (section 4) is an open
  decision that blocks phase 5. The right move is the plan's own:
  write each section as its phase starts, and put the phase-5
  analysis in front of you before that tick moves.
- **009 is the gap.** It is second in the order and the thinnest
  scheduled spec: no decisions, no sections, no plan. That is
  defensible — its shape falls out of 005's store interface — but it
  needs a real PRD pass between 005's close and its own start. Budget
  that pass; do not start 009 from the stub.
- **001–003 are the best-written unstarted PRDs** in the tree:
  kb-backed, sections full, open ends named with what would move
  them. They lack plans, but a plan is cheap once a start is
  scheduled. 001 carries the one hard technical open — the Solid JSX
  transform has no esbuild port — and its tick is marked movable.
- **007, 010, 011, 012 are reservations, not specs.** Each says so
  and names its opens. Correct for on-demand features; none is ready,
  and none needs to be yet.
- **008 is a reservation with two decisions already settled**
  (inherited from the retired testing ground), and it carries 005's
  blocker 0.1: the in-tab compiler waits on an adl-go release, so the
  first cut compiles at build time.
- **004 is the model.** Its PRD was corrected in place as the build
  diverged, its plan is ticked, and its notes record the decisions
  the page did not state. That is the standard the others should land
  at.

**One next action**: start 005 phase 1 on a `005-embeddable-library`
branch, and write PRD section 1 in the same change.

20261127 - 17:21 **Next**: say "do 005 phase 1" to branch and cut the seam.
