// The build alone. The test run is vitest.config.ts, which carries
// the resolve conditions a Solid test needs and a build must not.
//
// No shims and no import map yet: the shell loads no component. The
// preview phase (010 plan phase 3) brings the playground's shim
// entries with it, so one Solid serves the page and what it loads.
import { defineConfig } from 'vite';
import solid from 'vite-plugin-solid';

export default defineConfig({
  plugins: [solid()],
  // Relative asset paths: the dist is embedded in a binary
  // (task ide:site), and the page must not care which path it is
  // served under.
  base: './',
  build: {
    target: 'es2022',
  },
});
