// The loader against a live, seeded registry: phase 3's hand pass,
// scripted. test/handpass.sh builds the pieces, starts the registry,
// and runs this file with UIREG_LIVE_BASE set; without the variable
// the file skips, so `pnpm test` needs no server.
//
// The import step alone is stubbed: this run is Node, and a blob URL
// imports in a browser. proof/ holds that step's evidence. Everything
// else is the real chain over the real wire: resolve, fetch, digest,
// the store column, and the refusal of a flipped digest.

import { describe, expect, it } from 'vitest';
import {
  checkDigest,
  loadComponents,
  memberUrl,
  resolveTypes,
  sha256Hex,
} from '../src/loader';

const base = process.env.UIREG_LIVE_BASE ?? '';

/** A well-formed module, standing in for the blob import alone. */
const stubModule = {
  default: {
    api: '1',
    renders: [],
    keys: [],
    veditor: () => null,
  },
};

describe.skipIf(base === '')('the chain against a seeded registry', () => {
  it('the bundled examples answer their types, bytes checked', async () => {
    const out = await loadComponents(base, ['ui_cust_comp.Geoloc', 'ui_date.Date'], {
      importModule: async () => stubModule,
      addStyles: () => {},
    });
    expect(out.refusals).toEqual([]);
    expect(out.loaded.map((l) => `${l.typeName} <- ${l.component}`).sort()).toEqual([
      'ui_cust_comp.Geoloc <- ui_cust_comp.Geoloc',
      'ui_date.Date <- ui_date.Date',
    ]);
    // One disk store writes no stores field, so the cell is blank,
    // not wrong.
    expect(out.loaded.every((l) => l.store === '')).toBe(true);
  });

  it('a type nothing binds loads nothing, and refuses nothing', async () => {
    const out = await loadComponents(base, ['demo.Order'], {
      importModule: async () => stubModule,
      addStyles: () => {},
    });
    expect(out).toEqual({ loaded: [], refusals: [] });
  });

  it('a flipped digest refuses the registry’s own bytes', async () => {
    const answer = await resolveTypes(base, ['ui_cust_comp.Geoloc']);
    expect(answer.hits).toHaveLength(1);
    const hit = answer.hits[0];
    const res = await fetch(
      memberUrl(answer.base, hit.component, hit.version, hit.manifest.jsModule.path),
    );
    expect(res.ok).toBe(true);
    const bytes = await res.arrayBuffer();

    // The straight check passes: the registry serves what it hashed.
    expect(await sha256Hex(bytes)).toBe(hit.manifest.jsModule.sha256);
    await expect(
      checkDigest(bytes, hit.manifest.jsModule.sha256, 'component.js'),
    ).resolves.toBeUndefined();

    // One byte flipped, and the same check refuses loudly.
    const tampered = new Uint8Array(bytes.slice(0));
    tampered[0] = tampered[0] ^ 0xff;
    await expect(
      checkDigest(tampered, hit.manifest.jsModule.sha256, 'component.js'),
    ).rejects.toThrow('the bytes hash to');
  });
});
