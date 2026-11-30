# uireg/docs/features

One directory per feature of `uireg` itself. The form is the host
repository's `docs/features/AGENTS.md`, cut down to what a standalone
spike needs.

**The numbers are `uireg`'s own.** A feature is `NNN-<name>/`,
three digits, counted from `000`, in the order each feature starts.
The host repository's `docs/features/` numbering and its
`repo-tools features new` reservation **do not apply here**: this tree
has one writer at a time, so the next free number is read from the
listing. A number is never reused. The host feature that holds the
whole spike is the host's `071-spike-uireg`; nothing here renumbers
it.

**The files.** Every file is optional:

| file               | a page is                                  |
|--------------------|--------------------------------------------|
| `prd.md`           | the argument: what to build and why        |
| `plan.md`          | the checklist for the PRD                  |
| `notes-<topic>.md` | an analysis that decides nothing           |
| `mockups/`         | an HTML mockup and the script that shot it |

**`prd.md` keeps the host form**: one opening paragraph, a status
paragraph, **Decisions at a glance** with one `###` per concern and
the tick on the decision, numbered sections the plan can cite, and the
holes it opens named one by one, as the spike's section 13 does. A
PRD whose work has not started says so in the status paragraph, and
its open decisions each link the `kb/` page that analyses them.

**No gate, no scenarios.** `uireg` is outside the host gate, and this
tree adds no regression scenario and no baseline. A feature's checks
are `go test ./...` at the root and the component builds it names.

**`README.md` is the index.** One line per feature, in reading
order. A new feature adds its line there in the same change.

**`000-meta` holds the workflow.** A task about working on `uireg`
itself — the docs tree, the checks, the dev loop, the extraction
mechanics — is a `prd-<part>.md` under `000-meta/`, not a new number.
The host repository's `000-workspace-management` is the model.

**Git.** The host rule holds: a `prd.md`, a `plan.md` and a mockup are
never staged and never committed unless the person says so for them.

**Voice.** A `prd.md` is STE off; the argument needs room. A `plan.md`
is STE on. EF support on in both.
