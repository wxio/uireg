// The doors of 002 section 2, at the logic level: each door produces
// the editable file set the editor expects. The blank door's service
// half is tested in Go (cmd/idecmd/scaffold_test.go); here its page
// half decodes the route's answer through a stubbed fetch.

import { describe, expect, it } from 'vitest';

import { blankDoor, fileSetFromEntries, forks } from '../src/doors';
import { listOf, readManifest, rendersOf, writeManifest } from '../src/manifest';
import { pathsOf } from '../src/vfs';
import { pickerChoices } from '../src/TypePicker';

describe('the fork door', () => {
  it('carries both bundled examples, each the editable set', () => {
    expect(forks.map((f) => f.name)).toEqual(['ui_date.Date', 'ui_cust_comp.Geoloc']);
    for (const fork of forks) {
      const paths = Object.keys(fork.files).sort();
      expect(paths).toHaveLength(4);
      expect(paths).toContain('src/index.tsx');
      expect(paths).toContain('src/component.module.css');
      expect(paths).toContain('uireg.json');
      expect(paths.some((p) => p.startsWith('adl/') && p.endsWith('.adl'))).toBe(true);
    }
  });

  it('forks a manifest that parses and names the component', () => {
    const date = readManifest(forks[0].files['uireg.json']);
    expect(date.kind).toBe('ok');
    if (date.kind !== 'ok') return;
    expect(date.fields.name).toBe('ui_date.Date');
    expect(date.fields.renders[0]).toBe('ui_date.Date');
  });

  it('forks source, not built output', () => {
    expect(forks[0].files['src/index.tsx']).toContain("from 'solid-js'");
    expect(forks[0].files['src/index.tsx']).toContain('@host/adl-ui/model');
  });
});

describe('the blank door', () => {
  it('opens the scaffold set the service answers', async () => {
    const files = {
      'src/index.tsx': 'const x = 1;',
      'src/component.module.css': '.root {}',
      'adl/ui_sample.adl': 'module ui_sample {};',
      'uireg.json': '{"name":"ui_sample.Sample"}',
    };
    const fetchFn = (async () =>
      new Response(JSON.stringify({ name: 'ui_sample.Sample', files }), {
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;
    const result = await blankDoor(fetchFn);
    expect(result.kind).toBe('ok');
    if (result.kind !== 'ok') return;
    expect(result.files).toEqual(files);
    expect(result.opened).toContain('ui_sample.Sample');
  });

  it('answers a loud failure where the service does not', async () => {
    const fetchFn = (async () => new Response('no such route', { status: 404 })) as typeof fetch;
    const result = await blankDoor(fetchFn);
    expect(result.kind).toBe('failed');
    if (result.kind !== 'failed') return;
    expect(result.message).toContain('no such route');
  });
});

describe('the paste door', () => {
  it('keeps the editable kinds and strips the dropped directory name', () => {
    const { files, skipped } = fileSetFromEntries([
      { path: 'datepicker/src/index.tsx', text: 'source' },
      { path: 'datepicker/src/component.module.css', text: 'styles' },
      { path: 'datepicker/adl/ui_date.adl', text: 'adl' },
      { path: 'datepicker/uireg.json', text: '{}' },
      { path: 'datepicker/package.json', text: '{}' },
      { path: 'datepicker/node_modules/x/index.js', text: 'noise' },
    ]);
    expect(Object.keys(files).sort()).toEqual([
      'adl/ui_date.adl',
      'src/component.module.css',
      'src/index.tsx',
      'uireg.json',
    ]);
    expect(files['src/index.tsx']).toBe('source');
    expect(skipped).toContain('package.json');
  });

  it('takes a drop that is already the set, with nothing to strip', () => {
    const { files } = fileSetFromEntries([
      { path: 'src/index.tsx', text: 'source' },
      { path: 'uireg.json', text: '{}' },
    ]);
    expect(Object.keys(files).sort()).toEqual(['src/index.tsx', 'uireg.json']);
  });
});

describe('the tab order over a door-opened set', () => {
  it('keeps the seed order: source, styles, adl, manifest', () => {
    expect(pathsOf(forks[0].files)).toEqual([
      'src/index.tsx',
      'src/component.module.css',
      'adl/ui_date.adl',
      'uireg.json',
    ]);
  });
});

describe('the manifest model', () => {
  const text = forks[0].files['uireg.json'];

  it('round-trips a field edit and keeps the unknown keys', () => {
    const next = writeManifest(text, { version: '1.1.0' });
    expect(next).not.toBeNull();
    const state = readManifest(next ?? '');
    expect(state.kind).toBe('ok');
    if (state.kind !== 'ok') return;
    expect(state.fields.version).toBe('1.1.0');
    expect(state.fields.name).toBe('ui_date.Date');
    // The scaffold's "//" note survives.
    expect(next).toContain('"//"');
  });

  it('writes renders back as type names, split at the last dot', () => {
    const next = writeManifest(text, { renders: ['ui_date.Date', 'demo.Date'] });
    expect(next).toContain('"moduleName": "ui_date"');
    expect(rendersOf(next ?? '')).toEqual(['ui_date.Date', 'demo.Date']);
  });

  it('refuses to write over a text that does not parse', () => {
    expect(writeManifest('{ not json', { name: 'x' })).toBeNull();
    expect(readManifest('{ not json').kind).toBe('bad');
  });

  it('reads a comma-separated box', () => {
    expect(listOf(' a, b ,, c ')).toEqual(['a', 'b', 'c']);
  });
});

describe('the picker choices', () => {
  it('lists the manifest renders first, then the bound types, each once', () => {
    expect(
      pickerChoices(['ui_date.Date', 'demo.Date'], {
        kind: 'ok',
        bindings: [
          {
            selector: { everyone: null },
            typeName: { moduleName: 'ui_cust_comp', name: 'Geoloc' },
            component: 'c',
            versionRange: '*',
          },
          {
            selector: { everyone: null },
            typeName: { moduleName: 'ui_date', name: 'Date' },
            component: 'd',
            versionRange: '*',
          },
        ],
      }),
    ).toEqual(['ui_date.Date', 'demo.Date', 'ui_cust_comp.Geoloc']);
  });

  it('offers the manifest renders while the bindings are failed', () => {
    expect(pickerChoices(['ui_date.Date'], { kind: 'failed', message: 'down' })).toEqual([
      'ui_date.Date',
    ]);
  });
});
