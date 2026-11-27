/// <reference types="vitest/config" />
//
// The build of one component, and the test run over it. Three rules
// here are not preferences, and AGENTS.md says each again in words.
//
//   1. **The bundle is one file.** A relative specifier inside a blob
//      module does not resolve, in any browser, and the page runs a
//      component from a blob URL. So `inlineDynamicImports` is set and
//      the build splits nothing.
//   2. **Every shared name is external.** A bundled copy of Solid is a
//      second copy on the page, and two copies break reactivity with no
//      warning in a production build.
//   3. **Every asset is a data URL.** A package carries
//      `component.js`, `component.css` and the `.adl` files, and
//      nothing else, so an image Vite emits beside them is in no
//      package. The host adds the CSS to **its own** document, so a
//      relative URL in it resolves against the page and not against the
//      registry. `build.lib` inlines every asset already, whatever the
//      limit says, and `assetsInlineLimit: Infinity` writes the
//      requirement down: a build that leaves library mode then still
//      emits no file.
//
// The externals are five names. The three Solid entries are the shared
// runtime the page's import map answers. The two `@host/adl-ui`
// entries are a safety net: a component imports that package **for
// types only**, so the import is erased at build and the external never
// fires. A **value** import from `@host/adl-ui` is a defect — every
// value a component needs arrives on the `host` argument — and marking
// the two external keeps that defect out of the bundle until someone
// reads the build's warning.

import { defineConfig } from 'vitest/config';
import solid from 'vite-plugin-solid';

export default defineConfig({
  plugins: [solid()],

  // The test run resolves solid-js from node_modules, because `external`
  // below is a build rule and no test is a build. The development
  // condition is what arms Solid's own checks.
  resolve: {
    conditions: ['development', 'browser'],
  },

  test: {
    name: 'ui_cust_comp-geoloc-leaflet',
    environment: 'jsdom',
    include: ['test/**/*.test.ts', 'test/**/*.test.tsx'],
    css: { modules: { classNameStrategy: 'non-scoped' } },
    server: {
      deps: {
        inline: [/solid-js/],
      },
    },
  },

  build: {
    target: 'esnext',
    // One stylesheet, named component.css, which the host adds to its
    // own document.
    cssCodeSplit: false,
    // Rule 3 at the top of this file. Every asset an import or a CSS
    // `url()` names becomes a data URL, however big it is: a package
    // has three member kinds, so a file emitted beside them reaches no
    // page, and a relative URL in the CSS is asked of the page's own
    // origin.
    //
    // `build.lib` below already forces this — Vite's own rule is "if
    // build.lib, inline", before it reads this number — so the line is
    // the requirement in writing, and the guard for a build that stops
    // being a library build.
    assetsInlineLimit: Infinity,
    lib: {
      entry: 'src/index.tsx',
      formats: ['es'],
      fileName: () => 'component.js',
      cssFileName: 'component',
    },
    rollupOptions: {
      // The three Solid names, then the two adl-ui entries. Read the
      // note at the top of this file before you change the list.
      external: [
        'solid-js',
        'solid-js/web',
        'solid-js/store',
        '@host/adl-ui/model',
        '@host/adl-ui/solid',
      ],
      output: {
        // One file. The page imports the bundle from a blob URL, and a
        // blob URL is not a base a relative specifier can resolve
        // against.
        inlineDynamicImports: true,
      },
    },
  },
});
