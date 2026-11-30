#!/usr/bin/env node
// Writes the Solid-transformed example sources to
// go/idecmd/testdata/build/<name>/, where the build route's Go tests
// read them: the page's own transform (src/transform.ts) writes the
// fixture, so the Go side builds what the page would send.
//
// The fixture is generated and committed. It cannot go stale quietly:
// test/fixture.test.ts regenerates it in memory on every web test run
// and fails on any drift, naming this script.
//
// Run it from anywhere; the paths are this file's own:
//
//   node web/ide/scripts/make-go-fixture.mjs
//
// Node strips the types from src/transform.ts itself; no build step
// runs before this script.

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { transformFiles } from '../src/transform.ts';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..', '..');
const examples = ['datepicker', 'geoloc'];

for (const name of examples) {
  const srcDir = join(repo, 'example', name, 'src');
  const files = {
    'src/index.tsx': readFileSync(join(srcDir, 'index.tsx'), 'utf8'),
    'src/component.module.css': readFileSync(join(srcDir, 'component.module.css'), 'utf8'),
  };
  const result = transformFiles(files);
  if (result.kind !== 'ok') {
    console.error(`${name}: the transform failed`);
    for (const e of result.errors) {
      console.error(`  ${e.file}:${e.line}:${e.column} ${e.message}`);
    }
    process.exit(1);
  }
  const outDir = join(repo, 'cmd', 'idecmd', 'testdata', 'build', name);
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(join(outDir, 'src'), { recursive: true });
  for (const [path, text] of Object.entries(result.files)) {
    // The repo's end-of-file hook wants one trailing newline; write it
    // here so the committed fixture and the hook agree.
    writeFileSync(join(outDir, path), text.endsWith('\n') ? text : text + '\n');
  }
  console.log(`${name}: ${Object.keys(result.files).sort().join(', ')}`);
}
