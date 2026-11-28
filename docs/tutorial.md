# Custom UI components: four colour pickers

**A task.** You write four editors for one colour type, publish them to
a registry, and give each reader the one that fits them. The default is
the **Familiar** picker; a feature flag swaps in **Guided**, **Expert**
or **Programmatic**, with no rebuild of anything and no reload of the
service.

**`uireg` is a spike, not a released product.** It has **no auth**:
anyone who reaches its port may publish a component and bind a key, and
a loaded component runs with the page's full authority. Run it on your
own machine or your own tailnet, and read "This is not a sandbox" in
[../README.md](../README.md) before you put it anywhere else. **There
is no page here that loads a component**: the host repository's
testing ground retired on 2026-11-27, and the playground that takes
its place is feature 008.

**The registry serves this page too.** Open
`http://127.0.0.1:8099/tutorial/` and you are reading it from the
service it is about; `http://127.0.0.1:8099/` is the landing page that
links the registry and this tutorial.

## TL;DR

```sh
# In the dev shell, at this repository's root. This page into the
# registry's binary, once.
task site

# The registry, on 127.0.0.1:8099. It prints the URLs it serves.
# Leave it running.
task serve

# In a second shell. The binary, so `uireg` is a command you can type.
task build
export PATH="$PWD/bin:$PATH"
export UIREG_URL=http://127.0.0.1:8099

# One repository for the four components.
mkdir -p ~/devel/colour-pickers && cd ~/devel/colour-pickers
git init

# The four directories. The first declares the type; the other three
# render it and declare nothing.
uireg new colour.Colour               --dir familiar
uireg new colour.Colour.guided        --dir guided        --renders colour.Colour
uireg new colour.Colour.expert        --dir expert        --renders colour.Colour
uireg new colour.Colour.programmatic  --dir programmatic  --renders colour.Colour
rm -rf guided/adl expert/adl programmatic/adl

# Write each one: adl/colour.adl in familiar/, then src/index.tsx in
# each of the four. "Write the type" and "Write a picker" below.

# Build and test each one.
for c in familiar guided expert programmatic; do
  (cd $c && pnpm install && pnpm build && pnpm test)
done

# Publish. The first takes the bare key, which makes it the default;
# the other three reach nobody until a flag is bound to them.
uireg publish --dir familiar
uireg publish --dir guided       --no-bind
uireg publish --dir expert       --no-bind
uireg publish --dir programmatic --no-bind

# One flag per reader level.
uireg bind flag:colour-guided/colour.Colour       colour.Colour.guided@^1.0.0
uireg bind flag:colour-expert/colour.Colour       colour.Colour.expert@^1.0.0
uireg bind flag:colour-programmatic/colour.Colour colour.Colour.programmatic@^1.0.0

# Check each reader gets the right one, before any page is opened.
uireg resolve colour.Colour
uireg resolve colour.Colour --flag colour-expert

# A page that draws them is feature 008's work. Step 11 below says so.
```

The rest of this page is each step, what it does, and the gotchas.

## What you are building

One type, `colour.Colour`, and four editors for it. The four reader
levels are **Guided**, **Familiar**, **Expert** and **Programmatic**:
they are what the host page offers a reader, from the one who does not
know what they do not know to the one who wants the value as text.

| the component                | the level    | what the reader sees                             | the key                                  |
|------------------------------|--------------|--------------------------------------------------|------------------------------------------|
| `colour.Colour`              | Familiar     | a swatch grid, a hex box, and a reset            | the bare key — **the default**           |
| `colour.Colour.guided`       | Guided       | eight named colours, one choice, a sentence each | `flag:colour-guided/colour.Colour`       |
| `colour.Colour.expert`       | Expert       | hue, saturation and value sliders, with the hex  | `flag:colour-expert/colour.Colour`       |
| `colour.Colour.programmatic` | Programmatic | the JSON of the value, editable, with a preview  | `flag:colour-programmatic/colour.Colour` |

**The Familiar one is the default** because it is the one that suits a
reader you know nothing about: it shows the whole control, with a hint
where a choice has a cost. A reader who needs less gets the Guided one
by a flag; a reader who needs more gets the Expert or the Programmatic
one the same way.

**The words on screen stay the words.** Call them UU, KU, KK and UK
when you talk about them; no part of a page says UU.

## 1. Start the registry

```sh
task serve
```

It serves `127.0.0.1:8099`, holds its store in `registry/`, and prints
the URLs it serves. Leave it in its own shell: every command below
speaks to it.

| the URL                           | what it is                        |
|-----------------------------------|-----------------------------------|
| `http://127.0.0.1:8099/`          | the landing page, which links all |
| `http://127.0.0.1:8099/registry/` | the admin page, step 12           |
| `http://127.0.0.1:8099/tutorial/` | this page                         |
| `http://127.0.0.1:8099/feedback/` | the feedback reports, step 13     |

**This page is built.** `task site` writes it into the binary, once;
without it the route answers a page that says so, and the registry is
unaffected.

**`serve` is one assembly of the registry library.** The library,
`go/registry`, holds the store interfaces; `serve` composes the one
store with a disk — the database store, over `registry/` — and
listens. Everything this tutorial publishes lands there.
`--upstream <url>` adds a second, read-only store: another registry's
`/v1/` routes, asked where the local store misses. This tutorial
needs no upstream.

**The registry you deploy is another binary.** `uireg-registry`
serves the same store over HTTPS, and `uireg-playground` and
`uireg-ide` stand beside it as their own services. The commands below
speak to any of them: `--registry` names the base, and `--ca` or
`UIREG_CA` trusts a self-signed pair. On a compose stack the registry
is reached at the stack's own name and port; the stack's own page
says which. This tutorial needs none of that: `task serve` is the
whole stack.

## 2. Make the binary a command

```sh
task build
export PATH="$PWD/bin:$PATH"
export UIREG_URL=http://127.0.0.1:8099
```

`UIREG_URL` saves you a `--registry` on every command. On a stack,
export the node's URL instead.

**`uireg` is the CLI, and the CLI is a deliverable of its own**
(feature 011). Every subcommand that speaks to a registry goes
through one client, so the commands of this page work unchanged
against this local registry, a deployed `uireg-registry`, or a host's
embedded one.

## 3. Start the repository

```sh
mkdir -p ~/devel/colour-pickers && cd ~/devel/colour-pickers
git init
```

**One repository, four components.** Each generated directory is a
project of its own — its own `flake.nix`, its own `.envrc`, its own
`pnpm-workspace.yaml` and its own lock file — so the four do not share
a node installation and cannot drift onto one copy of Solid by
accident. One repository keeps the four versions in one history, which
is what you want when a change to the type touches all four.

Keep the directories outside this repository, as above, unless you are
adding an example to `example/` here.

## 4. Write the four directories

```sh
uireg new colour.Colour               --dir familiar
uireg new colour.Colour.guided        --dir guided        --renders colour.Colour
uireg new colour.Colour.expert        --dir expert        --renders colour.Colour
uireg new colour.Colour.programmatic  --dir programmatic  --renders colour.Colour
```

Each writes sixteen files that build, test and publish with no further
setup. `--renders` is the type the component draws; it defaults to the
component's own name, which is why the first command needs none.

**A component's name is not the type it draws.** Four components draw
`colour.Colour`, and each needs a name of its own:
`colour.Colour.guided` and the rest. The name is a directory in the
store; the type is what a page asks for.

### Only one component declares the type

```sh
rm -rf guided/adl expert/adl programmatic/adl
```

**The ADL belongs to the type's owner, not to each editor.** A
published package may carry no `.adl` at all, and three of these four
carry none: they name `colour.Colour` in `renders` and leave the
declaring to `familiar/`.

This is the gotcha the four-component shape exists to teach. The page
puts every component's `.adl` members into its compile as prelude
sources, and two components that both declare `module colour` would
carry two different texts at one member path, `adl/colour.adl`. The
page keeps the first and says nothing. So: **one declaration, in one
component, and the others render it.**

Nothing checks this for you. The registry never reads the ADL it
stores, so a component may claim to draw a type nobody declares, and
you learn of it when the page finds no such type.

## 5. Write the type

`familiar/adl/colour.adl`, the one declaration:

```adl
module colour {

/// A colour, as three channels of 0 to 255. The generic form is three
/// number boxes, which is the control every picker below beats.
struct Colour {
  Word8 red;
  Word8 green;
  Word8 blue;
};

};
```

`uireg new` wrote a sample type in that file; replace it. Leave the
`@CustomRenderer` annotation off: an annotation on a **declaration**
matches each of its fields today and not the declaration, so a
`@CustomRenderer "colour"` here would draw three pickers, one per
channel. `renders`, which you have already set, is the path that works
at a declaration.

## 6. Write a picker

Each `src/index.tsx` exports one object. The four differ in `render`
alone: the contract, the state and the validation are the same in each,
because they edit the same type.

```ts
const component: RemoteComponent<JSX.Element> = {
  api: '1',
  renders: [{ moduleName: 'colour', name: 'Colour' }],
  keys: ['colour'],
  veditor(ctx, host) {
    // The host's number field takes the bounds; the whole-number rule
    // is this component's own. See the note under this block.
    const bounded = host.numberField(0, 255);
    const channel = {
      ...bounded,
      validate: (t: string) =>
        /^\s*\d+\s*$/.test(t) ? bounded.validate(t) : 'must be a whole number',
      fromText: (t: string) => Number.parseInt(t, 10),
    };
    return {
      initialState: { red: '0', green: '0', blue: '0' },
      stateFromValue: (v) => ({
        red: channel.toText(v.red),
        green: channel.toText(v.green),
        blue: channel.toText(v.blue),
      }),
      valueFromState: (s) => { /* each channel, then the errors */ },
      update: (s, e) => /* pure: one event, one state */,
      render: (state, onUpdate) => /* the level's own control */,
    };
  },
};
export default component;
```

**The host carries no integer field.** `host.numberField(0, 255)`
holds the bounds and accepts `1.5`, because it is the field a `Double`
uses. A `Word8` needs the whole-number rule as well, which is the three
lines above. The generic form your picker replaces gets this right
already — it uses the host's own integer field, which the contract does
not pass on — so **a component that drops the check is laxer than the
form it beats.** A field builder per ADL primitive is the kind of
addition that raises the contract to `api: '2'`.

Four rules hold for every one of them, and the generated `AGENTS.md`
states each:

- **`solid-js` is a peer dependency, never a dependency.** The page
  holds the one copy; a second copy breaks every signal that crosses
  the boundary, and the production build does not warn.
- **The bundle is one file.** A relative specifier inside a blob module
  does not resolve, in any browser, and the page runs a component from
  a blob URL.
- **Every asset is a data URL.** A package carries the module, the
  stylesheet and the `.adl` members and nothing else.
- **`@host/adl-ui` is a type-only import.** Every value a component
  needs arrives on `host`.

**Each level's control, in one line.** Guided: eight named colours as
large buttons, one chosen, a sentence under each. Familiar: a grid of
swatches, a hex box beside it, and a reset to the default. Expert:
three sliders for hue, saturation and value, the hex box, and the three
channel boxes. Programmatic: the value as JSON in a text area, with a
preview square and the parse error under it.

**Keep each control in place.** A click must not move the control it
was made on, or any other on screen. Give a swatch grid a fixed number
of columns, give a hex box a width wide enough for `#ffffff`, and keep
the space of anything that comes and goes. The components in
`example/` are the model.

## 7. Build and test each one

```sh
for c in familiar guided expert programmatic; do
  (cd $c && pnpm install && pnpm build && pnpm test)
done
```

`pnpm build` writes `dist/component.js` and `dist/component.css`, one
file each. `pnpm test` runs the contract over the editor: a value
becomes a state and the state becomes the value again, an event moves
the state, and text that is not a colour is invalid.

**There is no `uireg test`, and that is a decision.** The test loop
belongs to the component's directory: the scaffold writes the Vitest
suite, `pnpm test` runs it, and the directory's own flake pins the
toolchain. A wrapper in the CLI would pin a second copy of that
toolchain, or break when the directory's one moves.

**There is no `typecheck` script**, and that is on purpose: the import
of `@host/adl-ui` is erased at build, and this repository publishes
no copy of that package, so `tsc` reports the module as missing while
the build and the test both pass. Your editor shows the import in red.

## 8. Publish, and make one of them the default

```sh
uireg publish --dir familiar
uireg publish --dir guided       --no-bind
uireg publish --dir expert       --no-bind
uireg publish --dir programmatic --no-bind
```

`publish` packs the directory, posts it, and then — **unless
`--no-bind`** — writes the bare binding for every type in `renders`.
So the first command publishes the Familiar picker **and** makes it the
default: the bare key `colour.Colour` points at it, and every reader
with no key of their own gets it.

The other three reach nobody. A version with no binding is published
and idle, which is what you want before you have decided who sees it.

`uireg pack --dir <c>` writes the `.tgz` without posting it, if you
want to see what a publish sends.

### What is in a package

| the member      | what it is                                           |
|-----------------|------------------------------------------------------|
| `manifest.json` | the name, the version, the `api`, `renders`, `keys`  |
| `component.js`  | one ES module                                        |
| `component.css` | the stylesheet, where the component has one          |
| `*.adl`         | the ADL, in the one component that declares the type |

`manifest.json` is what configures a component for the registry, and
`uireg pack` writes it from the `uireg.json` you edit, with the hash
and the size of every other member. Never write it by hand: a manifest
that disagrees with the bytes beside it is refused.

## 9. One flag per reader level

```sh
uireg bind flag:colour-guided/colour.Colour       colour.Colour.guided@^1.0.0
uireg bind flag:colour-expert/colour.Colour       colour.Colour.expert@^1.0.0
uireg bind flag:colour-programmatic/colour.Colour colour.Colour.programmatic@^1.0.0
```

A binding key is a selector and a type. The registry tries the keys in
one order and takes the first that has a binding:

| order | the key                     | who it is for              |
|-------|-----------------------------|----------------------------|
| 1     | `user:<id>/colour.Colour`   | one named person           |
| 2     | `role:<name>/colour.Colour` | everyone with that role    |
| 3     | `flag:<name>/colour.Colour` | everyone with that flag on |
| 4     | `colour.Colour`             | everyone else              |

So a reader with `colour-expert` on gets the Expert picker, and a
reader with no flag falls to the bare key and gets the Familiar one.
**The simpler key is the fallback**, which is the whole of the design.

**Two flags on at once: the first in the reader's own list wins.** The
page sends its flags as a list, and that list is the priority. The
registry invents no order of its own, so the answer is reproducible
from the request alone. If a reader can hold two of these flags, decide
which comes first in the page's list.

**`^1.0.0` is a range, not a version.** A `1.1.0` you publish later
reaches every reader of that key at the next resolve, with no second
command. A `2.0.0` reaches nobody until you bind a key to it. That is
how you ship a change: a new minor for a fix, a new major and a flag
for a rewrite.

## 10. Check it before you open a page

```sh
uireg resolve colour.Colour
uireg resolve colour.Colour --flag colour-expert
```

```
colour.Colour                        colour.Colour@1.0.0
  matched colour.Colour
  http://127.0.0.1:8099/v1/c/colour.Colour/1.0.0/component.js

colour.Colour                        colour.Colour.expert@1.0.0
  matched flag:colour-expert/colour.Colour
  http://127.0.0.1:8099/v1/c/colour.Colour.expert/1.0.0/component.js
```

`resolve` asks exactly as the page asks, and prints **the key that
matched**. It takes `--user`, `--role` and `--flag` too, so you can
check what one named reader gets before that reader opens anything.

`uireg list --bindings` prints the whole table, and `uireg show
<name> <version>` one manifest. Every command takes `--json`.

## 11. See them on the page

**There is no such page today.** A host repository built a testing
ground — an ADL pane, the form drawn from the type, and a bar of
reader flags — and this registry served it at `/adl-ui/`. It retired
on 2026-11-27, with the route and the flag that named its directory.

The playground that takes its place is feature 008, in this project.
Until it lands, step 10 above is the check: `uireg resolve` asks
exactly as a page asks, and prints the key that matched.

**A component a page loads may publish and bind** where that page is
on the registry's own origin, because the routes under `/v1/` have no
auth. Open a component you do not trust at another origin.

**A reader flag is a claim, not an identity.** A page sends what the
reader typed, and the registry believes it. So anyone may ask as
anyone, and a binding chooses what **runs**; it is not a privacy
boundary.

## 12. The admin page

The registry serves an admin page at
`http://127.0.0.1:8099/registry/`. It lists the components and the
bindings, binds and unbinds a key, resolves as a reader, and publishes
a `.tgz` by file. Everything it does, the commands above do; it is the
faster way to move one binding and see the four versions at once.

The page binds nothing after a publish, where `uireg publish` writes
the bare key. Publish there, then bind on the same page.

## 13. Send feedback when something is wrong

A picker that does not draw, a flag that gives the wrong one, a
publish the registry refuses: press **Record feedback** in the admin
page's header, or `Alt+Shift+F`. Then do the thing that went wrong,
so the recording holds it. Press **Finish recording**, type a title,
say what you expected, and press **Send**.

The registry writes the report into the directory you gave it with
`--feedback-dir`, one directory per report: `feedback.json`, which is
the recording, and `report.md`, which is the page to send to whoever
fixes it. `http://127.0.0.1:8099/feedback/` lists them and steps
through one. With no flag there is no route, so the page downloads
`feedback.json` instead, and `uireg feedback render feedback.json`
writes the report beside it.

## The gotchas

**A rebuilt component needs a new version.** A member is served
`immutable` for a year, because a version never changes. Change a
picker, rebuild it under the same version, and a browser that saw the
old bytes keeps them; the page then refuses the component and says
`component.js is not the bytes the manifest named`. Raise `version` in
`uireg.json` — a minor is enough, and every `^1.0.0` key takes it at the
next resolve.

**`uireg new` has no `--version`.** A second version of a picker edits
the `uireg.json` the scaffold wrote.

**A publish of a name and a version that exists is refused**, with 409
and the hash the registry holds. That is the same rule from the other
side.

**Behind a proxy, give the registry `--public-url`.** A resolve answers
member URLs under it. A proxy that ends the TLS forwards plain HTTP, so
a registry that builds the URL from the request alone answers the wrong
scheme, and the browser refuses the fetch. A registry of your own
behind nginx or Caddy needs it too.

**A component you stop using is not deleted.** `uireg unbind <key>`
takes a key away, and the version stays published. There is no command
that removes a version: delete the registry's directory, or leave it.

## See also

- [../README.md](../README.md): this project's own page, with its
  findings and two worked examples. "This is not a sandbox" names
  every hole the registry opens.
- [overview.md](overview.md): what `uireg` is, and what comes next.
