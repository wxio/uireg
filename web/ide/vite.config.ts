// The build alone. The test run is vitest.config.ts, which carries
// the resolve conditions a Solid test needs and a build must not.
//
// The shim entries and the import map of index.html are the
// playground's technique: a previewed component imports bare
// `solid-js`, and the map answers it with the page's own copy, so one
// Solid serves the page and what it loads.
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import solid from 'vite-plugin-solid';

const here = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  plugins: [solid()],
  // Relative asset paths: the dist is embedded in a binary
  // (task ide:site), and the page must not care which path it is
  // served under.
  base: './',
  build: {
    target: 'es2022',
    rollupOptions: {
      // Three entries beside the page: the import map of index.html
      // names each one, so a previewed component's bare `solid-js`
      // resolves to the page's own copy. Rollup splits the shared
      // module into a common chunk, so the page and the shims hold
      // one Solid between them — src/shims/solid-js.ts is the rule.
      input: {
        index: here('index.html'),
        'solid-js': here('src/shims/solid-js.ts'),
        'solid-js-web': here('src/shims/solid-js-web.ts'),
        'solid-js-store': here('src/shims/solid-js-store.ts'),
      },
      // Vite's default is `false`, which lets Rollup mangle an
      // entry's exports. The shims **are** their exports: a previewed
      // component must read `createSignal` by name, so the public
      // signature of each entry stands.
      preserveEntrySignatures: 'allow-extension',
      output: {
        // The shims keep their names, with no hash: the import map
        // is written by hand in index.html and must keep naming them.
        entryFileNames: (chunk) =>
          chunk.name.startsWith('solid-js') ? 'shims/[name].js' : 'assets/[name]-[hash].js',
      },
    },
  },
});
