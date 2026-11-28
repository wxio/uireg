// The preview chain of 002 section 3, at the logic level: the digest
// check, the import, the contract checks and the form assembly, with
// the blob import injected — jsdom cannot import a blob URL, and the
// chain is written so a test does not have to.

import { describe, expect, it } from 'vitest';

import {
  checkDigest,
  modulesForType,
  previewStateOf,
  sha256Hex,
  type BuiltModule,
} from '../src/preview';

/** One fake remote component in the shape the loader demands. */
function fakeComponent(api = '1'): unknown {
  return {
    api,
    renders: [{ moduleName: 'ui_date', name: 'Date' }],
    keys: ['datepicker'],
    veditor: () => ({
      initialState: {},
      stateFromValue: () => ({}),
      valueFromState: () => ({ isValid: false, errors: [] }),
      update: (s: unknown) => s,
      render: () => document.createElement('div'),
    }),
  };
}

/** A built module whose hashes are true. */
async function builtOf(js: string, css = ''): Promise<BuiltModule> {
  return {
    js,
    jsHash: await sha256Hex(js),
    css,
    cssHash: css === '' ? '' : await sha256Hex(css),
  };
}

describe('the digest', () => {
  it('passes the true hash and refuses a lie, naming both', async () => {
    const text = 'export default 1;';
    await expect(checkDigest(text, await sha256Hex(text), 'component.js')).resolves.toBeUndefined();
    await expect(checkDigest(text, 'deadbeef', 'component.js')).rejects.toThrow(/hashes to .* the build says deadbeef/);
  });
});

describe('the bundled ASTs', () => {
  it('declare the seed, the blank, the two examples and the demo', () => {
    for (const type of [
      'ui_hello.Hello',
      'ui_sample.Sample',
      'ui_date.Date',
      'ui_cust_comp.Geoloc',
      'demo.Order',
    ]) {
      expect(modulesForType(type), type).not.toBeNull();
    }
    expect(modulesForType('nowhere.Type')).toBeNull();
  });
});

describe('previewStateOf', () => {
  const deps = (component: unknown) => ({
    importModule: async () => ({ default: component }),
    addStyles: () => {},
  });

  it('draws the picked type with the checked, imported component', async () => {
    const state = await previewStateOf('ui_date.Date', await builtOf('export default c;'), deps(fakeComponent()));
    expect(state.kind).toBe('form');
    if (state.kind !== 'form') return;
    expect(state.type).toBe('ui_date.Date');
    expect(typeof state.veditor.render).toBe('function');
  });

  it('refuses a module whose bytes do not match the hash, and imports nothing of it', async () => {
    let imported = 0;
    const state = await previewStateOf(
      'ui_date.Date',
      {
        js: 'export default c;',
        jsHash: 'deadbeef',
        css: '',
        cssHash: '',
      },
      {
        importModule: async () => {
          imported += 1;
          return { default: fakeComponent() };
        },
        addStyles: () => {},
      },
    );
    expect(state.kind).toBe('refused');
    if (state.kind !== 'refused') return;
    expect(state.message).toContain('deadbeef');
    expect(imported).toBe(0);
  });

  it("refuses a component whose api is not the page's", async () => {
    const state = await previewStateOf('ui_date.Date', await builtOf('x'), deps(fakeComponent('2')));
    expect(state.kind).toBe('refused');
    if (state.kind !== 'refused') return;
    expect(state.message).toContain('api');
  });

  it('refuses a module with no component as its default export', async () => {
    const state = await previewStateOf('ui_date.Date', await builtOf('x'), deps({}));
    expect(state.kind).toBe('refused');
  });

  it('names a type whose AST does not ship with the page', async () => {
    const state = await previewStateOf('nowhere.Type', await builtOf('x'), deps(fakeComponent()));
    expect(state).toEqual({ kind: 'no-ast', type: 'nowhere.Type' });
  });

  it('says so where no type is picked', async () => {
    const state = await previewStateOf(null, await builtOf('x'), deps(fakeComponent()));
    expect(state).toEqual({ kind: 'no-type' });
  });

  it('checks and lands the stylesheet beside the module', async () => {
    let landed = '';
    const built = await builtOf('export default c;', '.root { color: red; }');
    const state = await previewStateOf('ui_date.Date', built, {
      importModule: async () => ({ default: fakeComponent() }),
      addStyles: (css) => {
        landed = css;
      },
    });
    expect(state.kind).toBe('form');
    expect(landed).toBe('.root { color: red; }');
  });
});
