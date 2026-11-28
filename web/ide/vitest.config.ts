import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import solid from 'vite-plugin-solid';

export default defineConfig({
  plugins: [solid()],
  resolve: {
    conditions: ['development', 'browser'],
  },
  server: {
    fs: {
      // The fork door imports the bundled example sources as ?raw,
      // which sit at the repository root, above the web workspace.
      allow: [fileURLToPath(new URL('../..', import.meta.url))],
    },
  },
  test: {
    name: 'ide',
    environment: 'jsdom',
    include: ['test/**/*.test.ts', 'test/**/*.test.tsx'],
    // jsdom has no layout; the setup answers CodeMirror's measuring
    // with zeros.
    setupFiles: ['test/setup.ts'],
    css: { modules: { classNameStrategy: 'non-scoped' } },
    server: {
      deps: {
        inline: [/solid-js/, /@solidjs\/testing-library/],
      },
    },
  },
});
