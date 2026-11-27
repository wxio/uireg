// The registry bar, in jsdom: the base, one line per loaded
// component, the store cell blank against an index without the
// field, and a refusal rendered loudly.

import { describe, expect, it } from 'vitest';
import { render } from '@solidjs/testing-library';
import type { JSX } from 'solid-js';
import { RegistryBar } from '../src/RegistryBar';
import type { LoadResult } from '../src/loader';

const BASE = 'http://reg.test:8099';

const geoloc = {
  api: '1',
  renders: [],
  keys: [],
  veditor: () => null,
};

function result(overrides: Partial<LoadResult<JSX.Element>> = {}): LoadResult<JSX.Element> {
  return {
    loaded: [
      {
        typeName: 'ui_cust_comp.Geoloc',
        component: 'ui_cust_comp.Geoloc',
        version: '1.1.0',
        store: 'disk',
        module: geoloc,
      },
    ],
    refusals: [],
    ...overrides,
  };
}

describe('the registry bar', () => {
  it('names the base it asks', () => {
    const { container } = render(() => <RegistryBar base={BASE} />);
    const line = container.querySelector('[data-part="registry-base"]');
    expect(line?.textContent).toContain(BASE);
    expect(line?.textContent).toContain('?registry=');
  });

  it('writes one line per loaded component: type, component, version, store', () => {
    const { container } = render(() => <RegistryBar base={BASE} result={result()} />);
    const line = container.querySelector('[data-part="loaded-line"]');
    const cells = [...(line?.querySelectorAll('td') ?? [])].map((td) => td.textContent);
    expect(cells).toEqual(['ui_cust_comp.Geoloc', 'ui_cust_comp.Geoloc', '1.1.0', 'disk']);
  });

  it('leaves the store cell blank against an index without the field', () => {
    const r = result();
    r.loaded[0].store = '';
    const { container } = render(() => <RegistryBar base={BASE} result={r} />);
    expect(container.querySelector('[data-part="store"]')?.textContent).toBe('');
  });

  it('says so while nothing is loaded', () => {
    const { container } = render(() => (
      <RegistryBar base={BASE} result={{ loaded: [], refusals: [] }} />
    ));
    expect(container.querySelector('[data-part="loaded-line"]')).toBeNull();
    expect(container.querySelector('[data-part="no-loaded"]')?.textContent).toContain(
      'built-in widgets',
    );
  });

  it('renders a refusal loudly', () => {
    const r = result({
      loaded: [],
      refusals: [
        'ui_cust_comp.Geoloc from ui_cust_comp.Geoloc@1.1.0: component.js: the bytes hash to aa, the manifest says bb',
      ],
    });
    const { container } = render(() => <RegistryBar base={BASE} result={r} />);
    const refusal = container.querySelector('[data-part="loader-refusal"]');
    expect(refusal?.textContent).toContain('refused:');
    expect(refusal?.textContent).toContain('the manifest says bb');
  });
});
