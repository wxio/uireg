// The Solid transform, rung one of 001 section 3.2's order to try:
// `@babel/standalone` plus `babel-preset-solid`, here, then esbuild in
// the binary. These tests prove the rung on the seed and on the real
// bundled example, and prove a defect lands in the one error shape.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { transformFiles } from '../src/transform';
import { seedFiles, buildInputs } from '../src/vfs';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

describe('the Solid transform', () => {
  it('compiles the seed: JSX gone, solid-js/web imported bare, the styles kept', () => {
    const result = transformFiles(buildInputs(seedFiles()));
    expect(result.kind).toBe('ok');
    if (result.kind !== 'ok') return;
    const js = result.files['src/index.js'];
    expect(js).toBeDefined();
    expect(js).toContain('solid-js/web');
    expect(js).toContain('_$template');
    // The CSS module passes through for the build route to scope.
    expect(result.files['src/component.module.css']).toContain('.root');
    // The source's own name is gone: the compiled member replaces it.
    expect(result.files['src/index.tsx']).toBeUndefined();
  });

  it('compiles the bundled example, and the type-only imports are erased', () => {
    const src = join(repo, 'example', 'datepicker', 'src');
    const result = transformFiles({
      'src/index.tsx': readFileSync(join(src, 'index.tsx'), 'utf8'),
      'src/component.module.css': readFileSync(join(src, 'component.module.css'), 'utf8'),
    });
    expect(result.kind).toBe('ok');
    if (result.kind !== 'ok') return;
    const js = result.files['src/index.js'];
    expect(js).toContain('solid-js/web');
    expect(js).toContain('export default');
    // `import type { ... } from '@host/adl-ui/model'` is erased, so
    // the route's external never fires. The name survives only in the
    // source's comments, which Babel keeps.
    expect(js).not.toMatch(/from\s+["']@host\/adl-ui/);
  });

  it('is deterministic: the same text answers the same JavaScript', () => {
    const files = buildInputs(seedFiles());
    const first = transformFiles(files);
    const again = transformFiles(files);
    expect(first).toEqual(again);
  });

  it('answers a defect in the one error shape: file, line, column, message', () => {
    const result = transformFiles({
      // The defect is on line 2: an unclosed JSX element.
      'src/index.tsx': 'const a = 1;\nconst b = <div;\nexport default b;\n',
    });
    expect(result.kind).toBe('failed');
    if (result.kind !== 'failed') return;
    const e = result.errors[0];
    expect(e.file).toBe('src/index.tsx');
    expect(e.line).toBe(2);
    expect(e.column).toBeGreaterThanOrEqual(1);
    expect(e.message).not.toBe('');
    // One sentence, not Babel's code frame.
    expect(e.message).not.toContain('\n');
  });
});
