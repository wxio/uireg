# @uireg/playground

**The playground page.** Three panes: a sample's ADL source,
read-only, with a picker above it; the form `@uireg/adl-ui` draws
from the sample's compiled AST; and the value that form holds, as
ADL JSON, live. `docs/features/008-playground/prd.md` is the
argument, and phase 2 of its plan wraps this build in a binary.

## The samples

A sample is an ADL module under `samples/adl/`, compiled by `adlc`
into the combined AST the page imports:

| sample             | the type              | why it is here                 |
|--------------------|-----------------------|--------------------------------|
| `ui_cust_comp.adl` | `ui_cust_comp.Geoloc` | the geoloc example's type      |
| `ui_date.adl`      | `ui_date.Date`        | the datepicker example's type  |
| `demo.adl`         | `demo.Order`          | vectors, unions, Maybe, labels |

The first two restate the modules the bundled examples declare, so a
registry seeded with them has a component that answers a sample's
type. `samples/adl/common/ui.adl` restates the annotation module the
examples import, so each sample compiles here on its own.

**The AST is compiled at build time and committed.** `pnpm samples`
runs `samples/generate.sh`, one `adlc ast --combined-output` per
sample, and the `*-ast.json` output lands beside the source. Commit
the JSON with the `.adl` edit; a checkout on a platform without
`adlc` then still builds. The source pane shows the `.adl` text as it
is, so the pane and the form cannot drift further than the last run.

**The source pane is read-only** until the in-tab compiler lands —
an edit that compiles nothing would teach a falsehood (PRD section
4). The picker is the only control.

## The form pane's three states

PRD section 2. `src/form.ts` holds the state and the status line:

| state     | the box holds   | the status line says        |
|-----------|-----------------|-----------------------------|
| `waiting` | one line        | waiting for the compiler…   |
| `failed`  | one line        | the source does not compile |
| `form`    | the walk's form | drawn from the ADL source   |

While the samples compile at build time the waiting state cannot
show, and `failed` means a broken checkout; both stay in the code,
because the rule they keep — never draw a form the current source
does not back — holds either way.

## The commands

```sh
pnpm --filter @uireg/playground test        # vitest, in jsdom
pnpm --filter @uireg/playground typecheck
pnpm --filter @uireg/playground build       # dist/, which phase 2 embeds
pnpm --filter @uireg/playground dev         # vite, for a hand pass
pnpm --filter @uireg/playground samples     # regenerate the AST JSON; needs adlc
```
