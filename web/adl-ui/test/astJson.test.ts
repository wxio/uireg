// The AST's JSON, read and written.
//
// `model/astJson.ts` holds a pair: the reader a host uses to open a
// stored type, and the writer a host uses to store one it has just
// made. The pair is tested as a pair, because the only thing either
// half must do is give the other half back what it was given.
//
// The fixture, `demo-ast.json`, is the output of the ADL compiler, so
// the round trip below is over every shape the compiler writes: a
// struct, a union, a newtype, a typedef, type parameters, defaults,
// annotations and imports.

import { describe, expect, it } from 'vitest';
import type * as adlast from '@uireg/adl-runtime/sys/adlast';
import astJson from './demo-ast.json';
import {
  declToJson,
  modulesFromJson,
  modulesToJson,
  typeExprFromJson,
  typeExprToJson,
  type ModuleMap,
} from '../src/model/index';

const modules: ModuleMap = modulesFromJson(astJson);

describe('the round trip', () => {
  it('writes the JSON the reader read', () => {
    expect(modulesToJson(modules)).toEqual(astJson);
  });

  it('reads back the same modules', () => {
    expect(modulesFromJson(modulesToJson(modules))).toEqual(modules);
  });

  it('covers every declaration of the fixture', () => {
    // The guard on the test above: an empty fixture would pass it.
    const names = Object.keys(modules['demo'].decls);
    expect(names).toContain('Person');
    expect(names).toContain('Order');
    expect(names).toContain('Email');
    expect(names).toContain('Tags');
    expect(names.length).toBeGreaterThan(8);
  });
});

describe('one declaration', () => {
  it('writes its members in one order, whatever order they were in', () => {
    // This is what the version comparison rests on: a declaration a
    // host built and one read back from a stored AST hold the same
    // members in a different key order, so the values cannot be
    // compared as JSON text until both go through this writer.
    const decl: adlast.Decl = modules['demo'].decls['Address'];
    const shuffled: adlast.Decl = {
      annotations: decl.annotations,
      type_: decl.type_,
      version: decl.version,
      name: decl.name,
    };
    expect(JSON.stringify(declToJson(shuffled))).toBe(JSON.stringify(declToJson(decl)));
  });
});

describe('one type expression', () => {
  it('round-trips a primitive', () => {
    const te: adlast.TypeExpr = { typeRef: { kind: 'primitive', value: 'String' }, parameters: [] };
    expect(typeExprFromJson(typeExprToJson(te))).toEqual(te);
  });

  it('round-trips a reference with parameters', () => {
    const te: adlast.TypeExpr = {
      typeRef: { kind: 'reference', value: { moduleName: 'demo', name: 'Pair' } },
      parameters: [
        { typeRef: { kind: 'primitive', value: 'String' }, parameters: [] },
        { typeRef: { kind: 'primitive', value: 'Int32' }, parameters: [] },
      ],
    };
    expect(typeExprFromJson(typeExprToJson(te))).toEqual(te);
  });

  it('round-trips a type parameter', () => {
    const te: adlast.TypeExpr = { typeRef: { kind: 'typeParam', value: 'A' }, parameters: [] };
    expect(typeExprFromJson(typeExprToJson(te))).toEqual(te);
  });
});
