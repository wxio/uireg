// The loader, with the network mocked: resolve, fetch, digest, and
// the refusal. The chain's import step is injected, because jsdom
// does not import a blob URL; the proof page (proof/) holds that
// step's evidence, and test/handpass.mjs drives the rest of the
// chain against a live registry.

import { describe, expect, it, vi } from 'vitest';
import {
  checkDigest,
  loadComponents,
  memberUrl,
  resolveTypes,
  sha256Hex,
  storeOf,
  type WireAnswer,
  type WireHit,
  type WireIndexEntry,
} from '../src/loader';

const BASE = 'http://reg.test:8099';

/** The component module a happy path imports. */
const componentText = 'export default { api: "1" };';

/** What the injected import answers for componentText. */
const componentModule = {
  default: {
    api: '1',
    renders: [{ moduleName: 'ui_cust_comp', name: 'Geoloc' }],
    keys: ['geoloc'],
    veditor: () => null,
  },
};

async function hitFor(text: string, overrides: Partial<WireHit> = {}): Promise<WireHit> {
  return {
    typeName: { moduleName: 'ui_cust_comp', name: 'Geoloc' },
    key: 'ui_cust_comp.Geoloc',
    component: 'ui_cust_comp.Geoloc',
    version: '1.1.0',
    manifest: {
      name: 'ui_cust_comp.Geoloc',
      version: '1.1.0',
      summary: '',
      api: '1',
      renders: [{ moduleName: 'ui_cust_comp', name: 'Geoloc' }],
      keys: ['geoloc'],
      peers: ['solid-js'],
      jsModule: {
        path: 'component.js',
        sha256: await sha256Hex(new TextEncoder().encode(text)),
        size: text.length,
      },
      styles: { nothing: null },
      adl: [],
    },
    ...overrides,
  };
}

/** A fetch over a route table. Anything else is a 404. */
function fetchOver(routes: Record<string, () => Response>): typeof fetch {
  return async (input) => {
    const url = String(input);
    const make = routes[url];
    return make === undefined ? new Response('not here: ' + url, { status: 404 }) : make();
  };
}

function registry(answer: WireAnswer, index: WireIndexEntry[] | null): Record<string, () => Response> {
  const routes: Record<string, () => Response> = {
    [`${BASE}/v1/resolve?type=ui_cust_comp.Geoloc`]: () =>
      new Response(JSON.stringify(answer), { status: 200 }),
    [`${BASE}/v1/c/ui_cust_comp.Geoloc/1.1.0/component.js`]: () =>
      new Response(componentText, { status: 200 }),
  };
  if (index !== null) {
    routes[`${BASE}/v1/index.json`] = () =>
      new Response(JSON.stringify({ components: index }), { status: 200 });
  }
  return routes;
}

describe('the digest check', () => {
  it('hashes as the manifest does: SHA-256, lower hex', async () => {
    // The FIPS 180-2 vector for "abc".
    expect(await sha256Hex(new TextEncoder().encode('abc'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('passes bytes whose hash the manifest names', async () => {
    const bytes = new TextEncoder().encode(componentText);
    await expect(
      checkDigest(bytes, await sha256Hex(bytes), 'component.js'),
    ).resolves.toBeUndefined();
  });

  it('refuses a flipped digest, naming the member and both hashes', async () => {
    const bytes = new TextEncoder().encode(componentText);
    const good = await sha256Hex(bytes);
    const flipped = (good[0] === '0' ? '1' : '0') + good.slice(1);
    await expect(checkDigest(bytes, flipped, 'component.js')).rejects.toThrow(
      new RegExp(`component\\.js: the bytes hash to ${good}, the manifest says ${flipped}`),
    );
  });
});

describe('the member URL', () => {
  it('joins the hit onto Answer.base, each part escaped', () => {
    expect(memberUrl('http://r/v1/c/', 'a.B', '1.0.0', 'adl/x.adl')).toBe(
      'http://r/v1/c/a.B/1.0.0/adl/x.adl',
    );
  });
});

describe('the resolve', () => {
  it('asks one GET with every type', async () => {
    const seen: string[] = [];
    const f: typeof fetch = async (input) => {
      seen.push(String(input));
      return new Response(JSON.stringify({ base: '', hits: [] }), { status: 200 });
    };
    await resolveTypes(BASE, ['a.B', 'c.D'], f);
    expect(seen).toEqual([`${BASE}/v1/resolve?type=a.B&type=c.D`]);
  });

  it('refuses a status outside 2xx', async () => {
    const f: typeof fetch = async () => new Response('down', { status: 500 });
    await expect(resolveTypes(BASE, ['a.B'], f)).rejects.toThrow('500');
  });
});

describe('the store column', () => {
  const index: WireIndexEntry[] = [
    {
      name: 'ui_cust_comp.Geoloc',
      versions: ['1.0.0', '1.1.0'],
      stores: ['disk', 'upstream'],
    },
    {
      name: 'ui_date.Date',
      versions: ['1.0.0'],
    },
  ];

  it('joins the version to its store, Stores[i] for Versions[i]', () => {
    expect(storeOf(index, 'ui_cust_comp.Geoloc', '1.1.0')).toBe('upstream');
    expect(storeOf(index, 'ui_cust_comp.Geoloc', '1.0.0')).toBe('disk');
  });

  it('is blank against an index without the field', () => {
    expect(storeOf(index, 'ui_date.Date', '1.0.0')).toBe('');
  });

  it('is blank for a version or a component the index lacks', () => {
    expect(storeOf(index, 'ui_cust_comp.Geoloc', '9.9.9')).toBe('');
    expect(storeOf(index, 'nobody.Nothing', '1.0.0')).toBe('');
  });
});

describe('the chain', () => {
  it('resolve, fetch, digest, import: one loaded line, with its store', async () => {
    const answer: WireAnswer = { base: `${BASE}/v1/c/`, hits: [await hitFor(componentText)] };
    const index: WireIndexEntry[] = [
      { name: 'ui_cust_comp.Geoloc', versions: ['1.1.0'], stores: ['disk'] },
    ];
    const importModule = vi.fn(async () => componentModule);
    const out = await loadComponents(BASE, ['ui_cust_comp.Geoloc'], {
      fetch: fetchOver(registry(answer, index)),
      importModule,
    });
    expect(out.refusals).toEqual([]);
    expect(out.loaded).toHaveLength(1);
    expect(out.loaded[0]).toMatchObject({
      typeName: 'ui_cust_comp.Geoloc',
      component: 'ui_cust_comp.Geoloc',
      version: '1.1.0',
      store: 'disk',
    });
    expect(out.loaded[0].module).toBe(componentModule.default);
    expect(importModule).toHaveBeenCalledWith(componentText);
  });

  it('a flipped digest refuses loudly, and imports nothing', async () => {
    const hit = await hitFor(componentText);
    const good = hit.manifest.jsModule.sha256;
    hit.manifest.jsModule.sha256 = (good[0] === '0' ? '1' : '0') + good.slice(1);
    const answer: WireAnswer = { base: `${BASE}/v1/c/`, hits: [hit] };
    const importModule = vi.fn(async () => componentModule);
    const out = await loadComponents(BASE, ['ui_cust_comp.Geoloc'], {
      fetch: fetchOver(registry(answer, [])),
      importModule,
    });
    expect(out.loaded).toEqual([]);
    expect(out.refusals).toHaveLength(1);
    expect(out.refusals[0]).toContain('ui_cust_comp.Geoloc from ui_cust_comp.Geoloc@1.1.0');
    expect(out.refusals[0]).toContain('the manifest says');
    expect(importModule).not.toHaveBeenCalled();
  });

  it('an api this page does not implement is refused by name', async () => {
    const answer: WireAnswer = { base: `${BASE}/v1/c/`, hits: [await hitFor(componentText)] };
    const importModule = vi.fn(async () => ({
      default: { ...componentModule.default, api: '2' },
    }));
    const out = await loadComponents(BASE, ['ui_cust_comp.Geoloc'], {
      fetch: fetchOver(registry(answer, [])),
      importModule,
    });
    expect(out.loaded).toEqual([]);
    expect(out.refusals[0]).toContain("the component's api is 2");
  });

  it('an index the registry does not serve leaves the store blank', async () => {
    const answer: WireAnswer = { base: `${BASE}/v1/c/`, hits: [await hitFor(componentText)] };
    const out = await loadComponents(BASE, ['ui_cust_comp.Geoloc'], {
      fetch: fetchOver(registry(answer, null)),
      importModule: async () => componentModule,
    });
    expect(out.loaded).toHaveLength(1);
    expect(out.loaded[0].store).toBe('');
  });

  it('a styles member takes the same digest check, and lands once', async () => {
    const css = '.x { color: red }';
    const hit = await hitFor(componentText);
    hit.manifest.styles = {
      just: {
        path: 'component.css',
        sha256: await sha256Hex(new TextEncoder().encode(css)),
        size: css.length,
      },
    };
    const routes = registry({ base: `${BASE}/v1/c/`, hits: [hit] }, []);
    routes[`${BASE}/v1/c/ui_cust_comp.Geoloc/1.1.0/component.css`] = () =>
      new Response(css, { status: 200 });
    const added: string[] = [];
    const out = await loadComponents(BASE, ['ui_cust_comp.Geoloc'], {
      fetch: fetchOver(routes),
      importModule: async () => componentModule,
      addStyles: (text, name) => added.push(`${name}: ${text}`),
    });
    expect(out.refusals).toEqual([]);
    expect(added).toEqual([`ui_cust_comp.Geoloc@1.1.0: ${css}`]);
  });

  it('a registry that answers nothing loads nothing, with no refusal', async () => {
    const out = await loadComponents(BASE, ['demo.Order'], {
      fetch: fetchOver({
        [`${BASE}/v1/resolve?type=demo.Order`]: () =>
          new Response(JSON.stringify({ base: `${BASE}/v1/c/`, hits: [] }), { status: 200 }),
      }),
      importModule: async () => componentModule,
    });
    expect(out).toEqual({ loaded: [], refusals: [] });
  });

  it('a registry that is down is one refusal, not a throw', async () => {
    const out = await loadComponents(BASE, ['demo.Order'], {
      fetch: async () => {
        throw new TypeError('fetch failed');
      },
      importModule: async () => componentModule,
    });
    expect(out.loaded).toEqual([]);
    expect(out.refusals).toHaveLength(1);
    expect(out.refusals[0]).toContain(`resolve against ${BASE}`);
  });

  it('two hits on one component import it once, and write two lines', async () => {
    const first = await hitFor(componentText);
    const second = await hitFor(componentText, {
      typeName: { moduleName: 'demo', name: 'Geoloc' },
      key: 'demo.Geoloc',
    });
    const routes = registry({ base: `${BASE}/v1/c/`, hits: [first, second] }, []);
    routes[`${BASE}/v1/resolve?type=ui_cust_comp.Geoloc&type=demo.Geoloc`] =
      routes[`${BASE}/v1/resolve?type=ui_cust_comp.Geoloc`];
    const importModule = vi.fn(async () => componentModule);
    const out = await loadComponents(BASE, ['ui_cust_comp.Geoloc', 'demo.Geoloc'], {
      fetch: fetchOver(routes),
      importModule,
    });
    expect(out.loaded.map((l) => l.typeName)).toEqual(['ui_cust_comp.Geoloc', 'demo.Geoloc']);
    expect(importModule).toHaveBeenCalledTimes(1);
  });

  it('skips /v1/resolve when given no types and no renderer keys', async () => {
    const fetchFn = vi.fn(async () => new Response('should not be called', { status: 500 }));
    const out = await loadComponents(BASE, [], { fetch: fetchFn });
    expect(out).toEqual({ loaded: [], refusals: [] });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('loads a component by @CustomRenderer key via index and manifest when /v1/resolve has no type hit', async () => {
    const hit = await hitFor(componentText);
    const routes: Record<string, () => Response> = {
      [`${BASE}/v1/resolve?type=custom.Place`]: () =>
        new Response(JSON.stringify({ base: `${BASE}/v1/c/`, hits: [] }), { status: 200 }),
      [`${BASE}/v1/index.json`]: () =>
        new Response(
          JSON.stringify({
            components: [
              { name: 'ui_cust_comp.Geoloc', versions: ['1.0.0', '1.1.0'], stores: ['disk', 'disk'] },
            ],
          }),
          { status: 200 },
        ),
      [`${BASE}/v1/c/ui_cust_comp.Geoloc/1.1.0/manifest.json`]: () =>
        new Response(JSON.stringify(hit.manifest), { status: 200 }),
      [`${BASE}/v1/c/ui_cust_comp.Geoloc/1.1.0/component.js`]: () =>
        new Response(componentText, { status: 200 }),
    };
    const importModule = vi.fn(async () => componentModule);
    const out = await loadComponents(
      BASE,
      ['custom.Place'],
      { fetch: fetchOver(routes), importModule },
      ['geoloc'],
    );
    expect(out.refusals).toEqual([]);
    expect(out.loaded).toHaveLength(1);
    expect(out.loaded[0]).toMatchObject({
      typeName: '@CustomRenderer "geoloc"',
      component: 'ui_cust_comp.Geoloc',
      version: '1.1.0',
      store: 'disk',
    });
    expect(importModule).toHaveBeenCalledTimes(1);
  });
});
