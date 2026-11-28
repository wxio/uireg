# @uireg/adl-ui

**A form derived from an ADL type at run time.** Give it a
`sys.adlast` AST and a type in it; it gives back an editor of values
of that type. No code is generated, and the type need not have
existed when the page was built.

It is a reimplementation, for Solid, of the design of
[adl-ui](https://github.com/adl-lang/adl-ui). **No code was copied**:
adl-ui has no licence file, so the design is taken and the code is
ours.

## The two halves

| directory    | what it is                                   | imports a framework |
|--------------|----------------------------------------------|---------------------|
| `src/model/` | the walk over `sys.adlast`, and the contract | no                  |
| `src/solid/` | one view layer: Solid components and a theme | solid-js            |

A second view layer is a second directory beside `src/solid/`, with
the same walk behind it. `test/countingFactory.ts` is a third: its
render result is a plain record, which is how the tests read the
shape of a form without a DOM.

`@uireg/adl-runtime` is the one dependency of `src/model/`: the ADL
runtime, and `sys.adlast` itself.

## The parts beside the walk

| path                    | what it is                                      |
|-------------------------|-------------------------------------------------|
| `src/compiler/`         | pure TS ADL compiler (`@uireg/adl-ui/compiler`) |
| `model/prettyPrint.ts`  | `sys.adlast` back to ADL source                 |
| `model/summary.ts`      | one line for one value, for a one-line cell     |
| `model/astJson.ts`      | the AST's JSON, read and written                |
| `model/mappedVector.ts` | a vector as a table of summary rows             |
| `solid/AdlSourceEditor` | the editor of a type: source, status, preview   |

**`astJson.ts` is a pair.** `modulesFromJson` opens the JSON that
`adlc ast --combined-output` writes, and `modulesToJson` writes it
again. A host that draws a type somebody else stored needs the
reader; a host whose person **makes** a type needs the writer, to
store what they made. `declToJson` is exported on its own, because it
is also how two declarations are compared: the JSON writes every
member in one order, and a value read back from a stored AST holds
them in another, so a comparison of the values alone calls every
declaration changed. Its test is the round trip over the committed
fixture, which is the compiler's own output.

**The pretty printer is the default renderer for a stored type, and
the dumb one on purpose.** Everywhere a page shows a type and is not
editing it, it prints the AST: a form over
`Vector<sys.adlast.Module>` is a tree of nested unions nobody can
read. As the display gets more sophisticated, an annotation or a
registry entry decides how a type draws, and that work replaces this
printer.

Its test is a **round trip**: compile a source, print the AST,
compile the printed text, compare the two ASTs. It runs `adlc` from
the dev shell, and is skipped where the platform has none. The one
part a round trip does not return is `Module.imports`: a type
reference is written in full, `sys.types.Maybe<String>`, and needs
no import, while an annotation cannot be, so the printer writes one
import line per annotation and no other.

**The source editor takes its compile as a prop.** It talks to no
worker and fetches no wasm, which is what keeps this package's test
run free of an 18 MB `adlc.wasm`, and what lets an application pass
`makeCompileFn()` from `@uireg/adl-ui/compiler` or swap in another
compiler backend on the first open of a type.

**`src/compiler/` is the pure TypeScript ADL compiler**, exported as
`@uireg/adl-ui/compiler`. It has zero external dependencies and no
framework imports: `lexer.ts`, `parser.ts`, `resolve.ts` and
`stdlib.ts` turn ADL source text into `sys.adlast.Module` maps
matching `adlc ast --combined-output`, bundling `sys.types`,
`sys.annotations` (from `@uireg/adl-runtime`) and `common.ui`.
`compileAdl` compiles synchronously without throwing on user text;
`makeCompileFn` wraps it to match `AdlSourceEditor`'s async
`CompileFn` prop. `test/compilerParity.test.ts` checks structural
parity offline against the playground's committed `*-ast.json`
fixtures, and against `adlc` directly where `adlc` is on `PATH`.

## The VEditor

The unit is a **VEditor**: an editor of one value, in the Elm shape.

```ts
export interface IVEditor<T, S, E, R> {
  initialState: S;
  stateFromValue(value: T): S;
  valueFromState(state: S): Validated<T>;
  update(state: S, event: E): S;
  render(state: Thunk<S>, onUpdate: UpdateFn<E>): R;
}
```

`S` holds text that is not yet a value, so `valueFromState` is both
the parse and the validation. `R` is the render result, which is why
the walk is view-layer generic.

### The one change from upstream: render takes a thunk

Upstream is React, where a component re-runs on each state change, so
`render(state, onUpdate)` can take the state itself. Solid runs JSX
once and updates only what a signal touched. A `render(state)` there
would rebuild the DOM on every keystroke and lose the caret.

So `render` is **called once per editor** and reads `state()` as it
draws. A struct hands each child a thunk of that child's slice.
`test/solidForm.test.tsx` holds the proof: after a keystroke the
input is the same DOM node, and the focus is still on it.

The other four members are unchanged, and the state stays plain
immutable data.

## The walk

`createVEditorFor(typeExpr, resolver, factory)` resolves the type
into an `AdlTree` — every reference followed, every type parameter
substituted — and switches on the shape:

| shape             | what it draws                                             |
|-------------------|-----------------------------------------------------------|
| primitive         | one box, from a `FieldFns` per ADL primitive              |
| `Void`            | "no value"                                                |
| struct            | one labelled row per field; ADL defaults seed the state   |
| union             | a menu of branches, then the branch's own editor          |
| enum (all `Void`) | the menu alone; the value is the branch name              |
| `Maybe<T>`        | one box when `""` is not a `T`, else a tick and an editor |
| `Nullable<T>`     | the same, through the `Maybe` editor                      |
| `Vector<T>`       | a list of element editors, with add, remove and move      |
| `StringMap<T>`    | a list of key and value pairs                             |
| newtype, typedef  | transparent: the editor of what it wraps                  |

A union's branches and a vector's element are built lazily, so a
recursive type derives.

**A control does not move on its own click.** The `Maybe` tick sits at
the top of its line, so the input it reveals cannot push the tick
down. The vector's **add** sits in the header, so an appended row
cannot push the button down. Each click puts the new part below the
control, and the control stays under the pointer. A host page can then
hold that rule over this form.

## The custom hook

Every recursion asks the factory first, so a registered editor wins
at any depth:

```ts
const registry = new CustomRegistry<JSX.Element>()
  .byType('demo', 'Gis', (ctx) => mapWidget(ctx))
  .byField('Person', 'password', () => passwordEditor())
  .byAnnotation('common.ui', 'CustomRenderer', (ctx, key) => byKey(key, ctx));

createVEditorFor(te, resolver, solidFactory({
  customVEditor: registry.veditorHook,
  customField: registry.fieldHook,
}));
```

`byField` is the key upstream cannot form: its struct case recurses
with a null context, so a hook there sees the type and not the field
it belongs to. Here the struct passes its own declaration and field
down, which is the fix.

`byAnnotation` keeps the binding in the `.adl` text rather than in
registration code, and it reads the annotation as raw JSON by scoped
name — so an annotation declared in text compiled a second ago is
read as well as one the page was built with.

## The RemoteComponent contract

A hook above is written in the page's own source. **A component the
page fetches at run time is written somewhere else**, and
`src/model/host.ts` is the contract between the two.

A loaded module's default export is a plain object:

```ts
import type { CustomContext, Host, OVEditor, RemoteComponent } from '@uireg/adl-ui/model';

const component: RemoteComponent<JSX.Element> = {
  api: '1',
  renders: [{ moduleName: 'ui_cust_comp', name: 'Geoloc' }],
  keys: ['geoloc'],
  veditor(ctx: CustomContext, host: Host<JSX.Element>) { ... },
};
```

| member    | what the page does with it                             |
|-----------|--------------------------------------------------------|
| `api`     | compares it with `HOST_API`; refuses a difference      |
| `renders` | one `byType` per entry                                 |
| `keys`    | one `byAnnotation('common.ui', 'CustomRenderer')` each |
| `veditor` | calls it once per place in the walk that matched       |

**Every value a component needs arrives on `host`.** A component
imports this package **for types only**, because `src/model/ast.ts`
and `src/model/create.ts` import values from `@uireg/adl-runtime`: a
value import would put a second `declResolver` and a second
`createJsonBinding` in the component's bundle. So `host` carries
`resolver`, `factory`, `createVEditorFor`, `mappedVEditor`,
`annotationJson`, `stringField`, `numberField` and `boolField`, and
`makeHost(resolver, factory)` builds one from what the page already
holds.

`makeHost` is also the check on the types: it assigns each real
function to its member, so a signature that drifts stops the package
compiling.

**A component that needs a value `Host` does not carry is the reason
to raise `HOST_API`.** Adding a member is not: an older component
ignores a member it does not read.

## Annotations read today

| annotation            | effect                                       |
|-----------------------|----------------------------------------------|
| `common.ui.FormLabel` | the label of a field, in place of its name   |
| `sys.annotations.Doc` | help text under the field; a `///` docstring |

## A vector as a table

`mappedVectorVEditor` draws a `Vector<A>` as a table: one line per
element, and the open line's own form under it. A list of live
editors reads well for three strings and badly for twenty records.

The table shows `B`, a **summary type**, whose fields are the
columns. The caller gives two maps, `bFromA` to make a row and
`aFromB` to take the value back, so `B` is free to hold more than `A`
shows, or to hold `A` whole in one of its fields. Nothing here is a
new kind of editor: the row's form is `createVEditorFor` over `B`,
the list is the generic vector's state and its four events, and the
maps are `mappedVEditor` over the whole vector.

A view layer draws it through `Factory.renderTableEditor`, which is
**optional**: a factory that does not have it gets the generic list,
so a view layer that has never met this editor still shows the
value. `mappedVectorCustomize` is the same editor as a custom hook,
which answers every `Vector<A>` the walk meets at any depth.

Which row is open is the view's own state, not the editor's: it is
where the eye is, and not part of the value.

## What is left out
- **`FormGroupKey`, `FormGroups`, `ValidValues`, `ValidRegex`.**
  Upstream declares them and calls none of them but `FormLabel`.
- **`TypeToken<T>`**, which reaches the walk as an unimplemented
  editor.
- **A generic declaration has no form of its own.** `Pair<A,B>` is
  rendered where a field uses it, never on its own.

## The commands

```sh
pnpm --filter @uireg/adl-ui test
pnpm --filter @uireg/adl-ui typecheck
```

`test/demo-ast.json` is the AST of a small sample module, compiled
once and committed, so the tests need neither a wasm module nor a
compiler.
