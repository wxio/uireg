// The drift gate over cmd/idecmd/testdata/build: the Go tests build the
// transformed examples, and this test proves the committed fixture is
// what the page's transform answers today. When it fails, the example
// or the transform moved; run the script it names and look at the diff.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { transformFiles } from '../src/transform';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const regenerate = 'run: node web/ide/scripts/make-go-fixture.mjs';

describe.each(['datepicker', 'geoloc'])('the %s fixture', (name) => {
  it(`matches the transform of the example source (${regenerate})`, () => {
    const src = join(repo, 'example', name, 'src');
    const fixture = join(repo, 'cmd', 'idecmd', 'testdata', 'build', name);
    const result = transformFiles({
      'src/index.tsx': readFileSync(join(src, 'index.tsx'), 'utf8'),
      'src/component.module.css': readFileSync(join(src, 'component.module.css'), 'utf8'),
    });
    expect(result.kind).toBe('ok');
    if (result.kind !== 'ok') return;
    for (const [path, text] of Object.entries(result.files)) {
      // The fixture carries one trailing newline for the end-of-file
      // hook; the transform's output does not.
      const want = text.endsWith('\n') ? text : text + '\n';
      expect(readFileSync(join(fixture, path), 'utf8'), `${name}/${path} drifted; ${regenerate}`).toBe(
        want,
      );
    }
  });
});
