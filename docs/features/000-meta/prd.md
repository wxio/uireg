# 000 — meta: how work on uireg itself runs

This is `uireg`'s standing feature for its own workflow, on the model
of the host repository's `000-workspace-management`: the tasks that
make working on `uireg` cheap — the docs tree, the numbering, the
checks, the dev loop, the instruction files — live here, and not in
the product features. This `prd.md` specifies the first such task: the
docs tree and the working rules. A later workflow task adds a
`prd-<part>.md` beside this one — `prd-test-loop.md`,
`prd-extraction.md` and the like — under this one number.

**Status.** The docs tree is written, 2026-11-26: `docs/` with its
`AGENTS.md`, `kb/` with two pages, `features/` with its rules, its
index ([../README.md](../README.md)) and three product-feature stubs.
The checks and the dev-loop sections below describe what exists today;
neither adds anything yet. The second part,
[prd-dev-shell.md](prd-dev-shell.md), is written, 2026-11-27, and its
completion work is in the tree. Nothing is committed.

## Decisions at a glance

### what 000 is for

- [x] **the workflow, not a product feature**: docs structure,
      numbering, checks, dev loop, instruction files, the extraction
      mechanics — each task a `prd-<part>.md` here (section 1)
- [ ] an index of the other features — that is
      [../README.md](../README.md)'s job
- [ ] nothing: workflow tasks go in whichever feature meets them

### where uireg's features live

- [x] **`uireg/docs/features/`, numbered from `000`**, with
      the rules in [`../AGENTS.md`](../AGENTS.md) (section 2)
- [ ] in the host repository's `docs/features/`, under the host's
      numbering
- [ ] no feature docs until the extraction to a repository of its own

### what a feature's checks are

- [x] **`go test ./...` and `go vet ./...` in `go/`, plus the builds
      the feature names** — the spike is outside the host gate
      (section 3)
- [ ] a gate of uireg's own, as a `task` target
- [ ] the host gate

### the index

- [x] **[`../README.md`](../README.md)**: one line per feature, in
      reading order; a new feature adds its line in the same change
- [ ] the index lives in this PRD
- [ ] no index; the directory listing is enough

## 1. The shape of this feature

`000-meta` never closes. Each workflow task is one `prd-<part>.md`
with its own status paragraph, and this `prd.md` holds the decisions
they share. A part with a checklist has a `plan-<part>.md` beside it;
there is no single `plan.md` under this number. The parts written so
far:

- [`prd-dev-shell.md`](prd-dev-shell.md) — the shell beyond the
  toolchain: the five command aliases, the tab completion of `task`
  and `repo-tools`, and the git aliases of `.gitshared`. Its
  checklist is [`plan-dev-shell.md`](plan-dev-shell.md), and the page
  a person reads is [`../../dev-shell.md`](../../dev-shell.md).
- [`prd-origin.md`](prd-origin.md) — where this code came from. It
  records, and decides nothing.

Candidate later parts, none written:

- `prd-test-loop.md` — what to run while iterating on the Go half,
  the components and the pages, and what each costs; the host's
  `000-workspace-management/prd-test-loop.md` is the model.
- `prd-extraction.md` — the mechanics of the move to a repository of
  its own, when the host's plan (`071` section 26,
  `notes-own-repo.md`) is enacted: the link sweep, the CI, the
  `AGENTS.md` rewrites this tree's rules already anticipate.
- `prd-agents-files.md` — the instruction files of `uireg/`
  itself: budgets, one copy per rule, what the scaffold's templates
  carry against what this tree carries.

## 2. The numbering

A feature is `NNN-<name>/`, counted from `000`, never reused. This
tree has one writer at a time, so the next free number is the next
line of the index; there is no reservation step. The host feature
that holds the whole spike is the host's `071-spike-uireg`; nothing
here renumbers it.

## 3. The checks

`uireg` has its own `go.work` and sits outside the host repository's
gate. A feature's **Done when** names:

- `go test ./...` and `go vet ./...` in `uireg/go/`;
- `task uireg:components` and `task uireg:site` when the feature
  changes what either builds;
- the component builds (`pnpm build`, `pnpm test`) of any example the
  feature touches.

No regression scenario, no baseline, no `task gate`. If `uireg` leaves
for a repository of its own, that repository's CI takes this section
over, and `prd-extraction.md` specifies it.

## 4. What this feature does not do

It builds no product feature: the builder, the harness and the agent
surface are `001` to `003`. It does not enact the extraction — it
holds the mechanics when a prompt asks for them. It does not commit
anything: every task here ends with the work in the tree and a line
that says it is ready.
