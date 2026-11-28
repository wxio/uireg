// src/registry.ts, with an injected fetch: the config read, the
// bindings read and its refusals, and the labels.

import { describe, expect, it } from 'vitest';
import {
  boundTypes,
  configuredRegistry,
  fetchBindings,
  selectorLabel,
  typeLabel,
  type WireBinding,
} from '../src/registry';

const geoloc: WireBinding = {
  selector: { everyone: null },
  typeName: { moduleName: 'ui_cust_comp', name: 'Geoloc' },
  component: 'ui_cust_comp.geoloc',
  versionRange: '^1.0.0',
};

const beta: WireBinding = {
  selector: { flag: 'beta-map' },
  typeName: { moduleName: 'ui_cust_comp', name: 'Geoloc' },
  component: 'ui_cust_comp.leaflet',
  versionRange: '^2.0.0',
};

const date: WireBinding = {
  selector: { everyone: null },
  typeName: { moduleName: 'ui_date', name: 'Date' },
  component: 'ui_date.datepicker',
  versionRange: '*',
};

/** One fetch that answers every URL with the one response. */
function fetchOf(status: number, body: string): typeof fetch {
  return async () =>
    new Response(body, {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
}

describe('the labels', () => {
  it('a type is module.name', () => {
    expect(typeLabel(geoloc.typeName)).toBe('ui_cust_comp.Geoloc');
  });

  it('a selector is its branch, with its value where it has one', () => {
    expect(selectorLabel({ everyone: null })).toBe('everyone');
    expect(selectorLabel({ flag: 'beta-map' })).toBe('flag:beta-map');
    expect(selectorLabel({ user: 'alice' })).toBe('user:alice');
    expect(selectorLabel('everyone')).toBe('everyone');
  });
});

describe('the bound types', () => {
  it('each bound type once, in the table order', () => {
    expect(boundTypes([geoloc, beta, date])).toEqual([
      'ui_cust_comp.Geoloc',
      'ui_date.Date',
    ]);
  });

  it('an empty table binds nothing', () => {
    expect(boundTypes([])).toEqual([]);
  });
});

describe('the config read', () => {
  it('answers the registry the service names', async () => {
    const got = await configuredRegistry(fetchOf(200, '{"registry":"http://127.0.0.1:8099"}'));
    expect(got).toBe('http://127.0.0.1:8099');
  });

  it('is null where no service answers', async () => {
    expect(await configuredRegistry(fetchOf(404, 'nothing here'))).toBeNull();
    expect(
      await configuredRegistry(async () => {
        throw new Error('no network');
      }),
    ).toBeNull();
  });
});

describe('the bindings read', () => {
  it('answers the table', async () => {
    const got = await fetchBindings(fetchOf(200, JSON.stringify([geoloc, beta])));
    expect(got).toEqual({ kind: 'ok', bindings: [geoloc, beta] });
  });

  it("a refusal carries the service's own sentence", async () => {
    const got = await fetchBindings(
      fetchOf(502, 'GET http://127.0.0.1:8099/v1/bindings.json: connection refused'),
    );
    expect(got.kind).toBe('failed');
    if (got.kind === 'failed') {
      expect(got.message).toContain('connection refused');
    }
  });

  it('a body that is not a table is a refusal, not a crash', async () => {
    const got = await fetchBindings(fetchOf(200, '{"not":"a table"}'));
    expect(got).toEqual({ kind: 'failed', message: 'the binding table is not an array' });
  });

  it('a network that is down is a refusal, not a crash', async () => {
    const got = await fetchBindings(async () => {
      throw new Error('no network');
    });
    expect(got).toEqual({ kind: 'failed', message: 'no network' });
  });
});
