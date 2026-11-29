// Unit tests for the playground's in-memory module workspace helpers.

import { describe, expect, it } from 'vitest';
import { compileAdl } from '@uireg/adl-ui/compiler';
import {
  createCustomModule,
  deleteCustomModule,
  initialModules,
  isModifiedSample,
  isValidModuleName,
  nextModuleName,
  resetBuiltInModule,
  starterModuleSource,
  updateModuleDecl,
  updateModuleSource,
} from '../src/modules';
import { renderableDecls } from '../src/form';
import { samples } from '../src/samples';

describe('initialModules', () => {
  it('seeds the three built-in samples with stable ids and originals', () => {
    const list = initialModules();
    expect(list).toHaveLength(samples.length);
    for (let i = 0; i < samples.length; i += 1) {
      expect(list[i]).toEqual({
        id: `sample:${i}`,
        title: samples[i].title,
        source: samples[i].source,
        originalSource: samples[i].source,
        defaultDecl: samples[i].decl,
        decl: samples[i].decl,
        builtIn: true,
      });
    }
  });
});

describe('isValidModuleName', () => {
  it('accepts simple and dot-scoped ADL module names', () => {
    for (const valid of ['custom', 'my_app', 'A1', 'acme.orders', 'a.b.c_2']) {
      expect(isValidModuleName(valid), valid).toBe(true);
    }
  });

  it('rejects empty, malformed, and keyword module names', () => {
    const invalid = [
      '',
      ' ',
      ' custom',
      'custom ',
      '1app',
      'a.2b',
      'my-app',
      '.a',
      'a.',
      'a..b',
      'a b',
      'module',
      'import',
      'struct',
      'union',
      'type',
      'newtype',
      'annotation',
      'true',
      'false',
      'null',
      'acme.struct',
      'import.orders',
    ];
    for (const name of invalid) {
      expect(isValidModuleName(name), name).toBe(false);
    }
  });
});

describe('nextModuleName', () => {
  it('returns trimmed preferred name when non-empty', () => {
    const list = initialModules();
    expect(nextModuleName(list, '  acme.orders  ')).toBe('acme.orders');
  });

  it('generates custom, custom2, custom3 when omitted or blank', () => {
    let list = initialModules();
    expect(nextModuleName(list)).toBe('custom');
    expect(nextModuleName(list, '   ')).toBe('custom');

    ({ modules: list } = createCustomModule(list));
    expect(nextModuleName(list)).toBe('custom2');

    ({ modules: list } = createCustomModule(list));
    expect(nextModuleName(list)).toBe('custom3');
  });
});

describe('starterModuleSource', () => {
  it('compiles cleanly via compileAdl for simple and scoped module names', () => {
    for (const name of ['custom', 'acme.orders']) {
      const src = starterModuleSource(name);
      const compiled = compileAdl(src);
      expect(compiled.ok, `${name}: ${compiled.ok ? '' : compiled.error}`).toBe(true);
      if (compiled.ok) {
        const decls = renderableDecls(compiled.modules, compiled.requested);
        expect(decls.map((d) => d.key)).toEqual([`${name}.Item`]);
      }
    }
  });
});

describe('module workspace mutations', () => {
  it('creates custom modules with unique ids and rejects invalid names', () => {
    const seeded = initialModules();
    const first = createCustomModule(seeded, 'acme.orders');
    expect(first.created.builtIn).toBe(false);
    expect(first.created.title).toBe('acme.orders');
    expect(first.created.decl).toBe('acme.orders.Item');
    expect(first.created.originalSource).toBeNull();
    expect(first.created.defaultDecl).toBeNull();
    expect(first.modules).toHaveLength(seeded.length + 1);

    // Creating another module with the same title gets a distinct id.
    const dup = createCustomModule(first.modules, 'acme.orders');
    expect(dup.created.id).not.toBe(first.created.id);

    expect(() => createCustomModule(seeded, 'bad-name')).toThrow();
    expect(() => createCustomModule(seeded, 'struct')).toThrow();
  });

  it('tracks source edits, declaration updates, modified status, and sample reset', () => {
    const seeded = initialModules();
    expect(isModifiedSample(undefined)).toBe(false);
    expect(isModifiedSample(seeded[0])).toBe(false);

    const edited = updateModuleSource(seeded, 'sample:0', 'module ui_cust_comp {};');
    expect(isModifiedSample(edited[0])).toBe(true);
    expect(seeded[0].source).toBe(samples[0].source);

    const picked = updateModuleDecl(edited, 'sample:2', 'demo.Address');
    expect(picked[2].decl).toBe('demo.Address');
    expect(picked[0].decl).toBe(samples[0].decl);

    const withDeclChange = updateModuleDecl(edited, 'sample:0', 'ui_cust_comp.Other');
    const reset = resetBuiltInModule(withDeclChange, 'sample:0');
    expect(reset[0].source).toBe(samples[0].source);
    expect(reset[0].decl).toBe(samples[0].decl);
    expect(isModifiedSample(reset[0])).toBe(false);

    // Custom modules are never modified samples and are untouched by reset.
    const { modules: withCustom, created } = createCustomModule(seeded, 'my_mod');
    expect(isModifiedSample(created)).toBe(false);
    const editedCustom = updateModuleSource(withCustom, created.id, 'module my_mod {};');
    const afterReset = resetBuiltInModule(editedCustom, created.id);
    expect(afterReset.find((m) => m.id === created.id)?.source).toBe('module my_mod {};');
  });

  it('deletes custom modules and selects an adjacent module while protecting samples', () => {
    const seeded = initialModules();
    const protectedResult = deleteCustomModule(seeded, 'sample:0');
    expect(protectedResult.modules).toHaveLength(seeded.length);
    expect(protectedResult.nextActiveId).toBe('sample:0');

    const { modules: oneCustom, created: c1 } = createCustomModule(seeded, 'alpha');
    const { modules: twoCustom, created: c2 } = createCustomModule(oneCustom, 'beta');

    // Deleting middle custom module selects the following adjacent module.
    const delFirst = deleteCustomModule(twoCustom, c1.id);
    expect(delFirst.modules.map((m) => m.id)).not.toContain(c1.id);
    expect(delFirst.nextActiveId).toBe(c2.id);

    // Deleting the last module selects the previous adjacent module.
    const delLast = deleteCustomModule(delFirst.modules, c2.id);
    expect(delLast.modules).toHaveLength(seeded.length);
    expect(delLast.nextActiveId).toBe('sample:2');
  });
});
