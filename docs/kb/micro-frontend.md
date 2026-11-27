# Micro frontends, summarised for uireg

**A page can load a UI component it did not know at build time, with
no micro frontend framework: an ES module at a URL, an import map for
the shared libraries, and one copy of the UI runtime on the page.**
That is the whole mechanism `uireg` is built on, and the spike proved
it in Chrome and Firefox. This page condenses two long-form pages in
the host repository — `docs/kb/remote-ui-components.md`, the loader
half, and `docs/kb/micro-frontend-solidjs-for-custom-reg.md`, the
Solid half — and adds no claim they do not hold. Read the long form
before you change the loader or the scaffold.

The world calls the mechanism **micro frontends**, **federated
modules**, **runtime plugins** or **dynamic remotes**. The four words
name one thing at different scales.

Written 2026-11-26, from the long-form pages of 2026-11-25 and the
spike's findings of 2026-11-25/26. It decides nothing.

## 1. The loader half, in six claims

1. **An import map is the whole of the lightweight way.** It maps a
   bare specifier, as `solid-js`, to one URL. The map goes in
   `<head>` before the first module script, because the browser locks
   it at the first resolve. It belongs to the document; a worker needs
   its own.
2. **A blob URL runs a module held as text.** Fetch the bytes, check
   the hash, make a `Blob`, `import()` its object URL. A bare
   specifier inside the blob still resolves through the map. A
   **relative** specifier inside a blob fails in Chrome and Firefox,
   so a published bundle is **one file** (`inlineDynamicImports`).
3. **Two copies of a framework break it silently.** The framework
   holds its reactive stack in module state, so a signal set in one
   copy is unread in the other. The dev build warns; **the production
   build does not**. The cure: the framework is a peer dependency,
   the bundle marks it external, and every consumer resolves it to one
   identical URL through the map.
4. **Module Federation is the heavy answer.** A runtime, a container
   format and version negotiation. It is proven at hundreds of remotes
   and dozens of shared libraries; a component registry is not that
   scale. Teams report replacing it with import maps at widget scale.
5. **Neither way is a security boundary.** A loaded module runs with
   the page's authority: DOM, storage, origin, `fetch`. Isolation is a
   separate design — a cross-origin iframe or a worker with a message
   protocol. The hash check catches corruption, not hostility.
6. **Registries agree on three things.** The name is a namespace and a
   name; a published version is immutable; the consumer states a
   range, and the registry resolves it at the lookup and says what it
   resolved to. `uireg`'s version/binding split follows this shape.

## 2. The Solid half, in five claims

1. **No micro frontend framework targets Solid, and a registry needs
   none.** `lazy()` over `import(url)` plus `dynamic()` over a lookup
   is the render half; the loader above is the fetch half.
2. **The compiler decides what a remote can be.** Solid JSX compiles
   to calls on the web runtime, so a remote ships compiled output, and
   its build marks the Solid entries external. A host cannot compile
   a remote's source — unless it carries a compiler, which is
   [in-app-code-harness.md](in-app-code-harness.md)'s subject.
3. **The shared set is more than one name.** On Solid 1.x it is
   `solid-js`, `solid-js/web` and `solid-js/store`; Solid 2.0 renames
   the packages (`@solidjs/signals`, `@solidjs/web`), so every import
   map and share list changes at the 2.0 move. Share them as one set.
4. **`@solidjs/html` is a run-time registry with no compiler.** Its
   2.0 `html.define()` parses a template at run time, with no `eval`,
   so it is the one form that takes a renderer as **text**. The tax is
   manual reactive thunks and a larger runtime.
5. **Module Federation, Native Federation and single-spa treat Solid
   as any other library**, and single-spa has no Solid adapter. Each
   buys scale `uireg` does not need, and the Federation singleton
   machinery is where the two-copies bugs live.

## 3. What the spike added to the research

The long-form pages were research; the spike measured. Four findings
qualify the claims above:

- **Claim 1.2 holds in practice.** The blob-plus-import-map loader
  works in Chrome 156 and Firefox 157; WebKit is unmeasured.
- **One Solid copy is achievable for a published bundle**, with a
  three-entry import map and a host object for every non-Solid value.
- **Bundle size is the latency.** 4 kB gzipped for a dependency-free
  component against 86 kB with a bundled map library; resolve-to-paint
  24 ms against 144 ms cold.
- **A binding table over immutable versions is the right model**, with
  one weak point: a range that matches no published version fails
  silently, and the page draws the generic form.

## 4. What this costs uireg's next step

A **builder inside the app** changes one assumption of the whole
stack: claim 2.2 says the host does not compile, and a builder must.
The three ways out — a compiler in the browser, a build service beside
the registry, or the no-compile `@solidjs/html` form — are costed in
[in-app-code-harness.md](in-app-code-harness.md), and the decision is
feature [001-embed-coding-harness](../features/001-embed-coding-harness/prd.md)'s.
Everything else above stands as it is: whatever builds the component,
the published unit stays one file, externals bare, one runtime copy.
