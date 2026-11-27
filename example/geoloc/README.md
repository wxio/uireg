# ui_cust_comp.Geoloc

One custom UI component for the adl-ui form. The page fetches it from a
registry at run time and draws `Geoloc` with it, in place of the
two boxes the generic form gives.

**Read `AGENTS.md` before you edit `package.json` or `vite.config.ts`.**
Two rules there answer failures that no build reports.

## Build it

```sh
direnv allow     # once; node, pnpm, task and uireg
task build       # dist/component.js, one file
task test        # the VEditor contract, with no page
```

`task watch` rebuilds on every change.

## Try it

A component is seen on the demo page, not here. Start the registry,
publish this component, and open the page with the registry's URL in
its bar.

```sh
task serve         # in the uireg checkout: the registry, on 8099
task publish       # here: pack, post, and bind the bare key
```

Then type `import ui_cust_comp;` in the page's source pane and pick
`Geoloc`.

## Publish it

```sh
task publish
```

It packs `dist/` and `adl/ui_cust_comp.adl`, posts the package, and binds the
bare key for every type in `renders`, with the range `^1.0.0`. So the
first publish is one command and the page sees it.

**A version is published once.** Raise `version` in `uireg.json` before
the next publish. A new `1.1.0` under the `^1.0.0` binding reaches every
reader at the next resolve; a new `2.0.0` reaches nobody until a key is
bound to it.

## What is in it

| the file                   | what it is                              |
|----------------------------|-----------------------------------------|
| `src/index.tsx`            | the component: `api`, `renders`, `keys` |
| `src/component.module.css` | its styles, built to `component.css`    |
| `test/`                    | the VEditor contract over it            |
| `uireg.json`               | the manifest, without the file hashes   |
| `vite.config.ts`           | the build: one file, the names external |
