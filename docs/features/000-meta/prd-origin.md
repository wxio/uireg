# 000 — meta: where this code came from

This page records the origin of `uireg`, because the record is not in
this repository's history and a reader will look for it. It decides
nothing. [prd.md](prd.md) beside it specifies the workflow;
`docs/overview.md` is the discussion of what `uireg` is.

**Status, 2026-11-26.** The code moved to a directory of its own and
is published from there. The page is written once and does not change
with each push.

## 1. The short version

`uireg` began as a spike inside a private repository. The spike asked
one question: can a page draw a form with a component that it fetches
from a service it was told about by URL? The answer was yes, and the
code that answered it is this code — the registry, the CLI, the
scaffold, the examples and the loader proof.

The spike ran to its end before the move. Its findings are in
`README.md` at this repository's root, under "The six findings". That
is the page the registry was built from. A reader who wants to know
why a part has its shape reads that page first.

## 2. What travels, and what does not

| the thing                         | where it is now                |
|-----------------------------------|--------------------------------|
| the code, the examples, the proof | here, and published from here  |
| the findings                      | `README.md` in this repository |
| the discussion                    | `docs/overview.md`             |
| the spike's PRD and its plan      | held in the private repository |

**The spike's argument is not published.** Its PRD, its plan and its
two notes pages name the private project in nearly every section, and
that project is their home. Sweeping four pages at every push is a
page that leaks at the push where the sweep is forgotten, so the
pages stay where they were written.

This is a real loss. The way around it is `README.md`, which carries
the findings, and the author, whom a reader reaches through an issue.

## 3. Why the record is thin

A published repository shows its files and the subjects of the commits
that touched them. Nothing else crosses. The history before the move
therefore reads as one import, not as the work of several weeks. That
is the cost of keeping the private side private, and it was paid
knowingly.
