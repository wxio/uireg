// The build alone. The test run is vitest.config.ts, which carries
// the resolve conditions a Solid test needs and a build must not.
import { defineConfig } from 'vite';
import solid from 'vite-plugin-solid';

export default defineConfig({
  plugins: [solid()],
  // Relative asset paths: phase 2 embeds dist/ in a binary, and the
  // page must not care which path it is served under.
  base: './',
  build: {
    target: 'es2022',
  },
});
