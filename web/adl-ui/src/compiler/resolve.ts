// Semantic resolver for parsed ADL modules.
//
// Turns `ParsedModule[]` into a combined `ModuleMap` matching the exact
// `sys.adlast.Module` shape produced by `adlc ast --combined-output`.

import type * as adlast from '@uireg/adl-runtime/sys/adlast';
import type { ModuleMap } from '../model/ast';
import type { JsonValue } from './json';
import { CompileError } from './lexer';
import type {
  ParsedAnnotation,
  ParsedDecl,
  ParsedExtAnnotation,
  ParsedField,
  ParsedModule,
  ParsedScopedName,
  ParsedTypeExpr,
} from './parser';
import { SYS_ANNOTATIONS_MODULE_NAME } from './stdlib';

/** All 19 ADL primitive types mapped to their expected type-argument arity. */
export const PRIMITIVE_ARITY: ReadonlyMap<string, number> = new Map<string, number>([
  ['Void', 0],
  ['Bool', 0],
  ['Int8', 0],
  ['Int16', 0],
  ['Int32', 0],
  ['Int64', 0],
  ['Word8', 0],
  ['Word16', 0],
  ['Word32', 0],
  ['Word64', 0],
  ['Float', 0],
  ['Double', 0],
  ['Json', 0],
  ['Bytes', 0],
  ['String', 0],
  ['Vector', 1],
  ['StringMap', 1],
  ['Nullable', 1],
  ['TypeToken', 1],
]);

export interface ResolveOptions {
  /** Pre-resolved library modules (e.g. bundled stdlib and caller-provided `ModuleMap`). */
  libraryModules?: ModuleMap;
  /** Additional parsed library modules that are emitted only when referenced. */
  extraParsedModules?: readonly ParsedModule[];
}

export interface ResolveOutput {
  /** Combined `ModuleMap` holding only transitively referenced modules plus `sys.annotations`. */
  readonly modules: ModuleMap;
  /** Names of the user-declared modules, in source order. */
  readonly requested: string[];
}

interface DeclSummary {
  readonly moduleName: string;
  readonly name: string;
  readonly arity: number;
}

type ModuleSymbols = Map<string, DeclSummary>;

interface ModuleScope {
  readonly moduleName: string;
  readonly localDecls: ModuleSymbols;
  readonly explicitImports: Map<string, adlast.ScopedName>;
  readonly wildcardImports: string[];
  readonly resolvedImports: adlast.Import[];
}

interface MutableAnnMap {
  readonly entries: Map<string, { key: adlast.ScopedName; value: {} | null }>;
}

/** Resolve parsed user modules against bundled and optional library modules. */
export function resolveModules(
  userModules: readonly ParsedModule[],
  opts: ResolveOptions = {},
): ResolveOutput {
  const libraryModules = opts.libraryModules ?? {};
  const extraParsed = opts.extraParsedModules ?? [];

  // Check for duplicate module names within user modules and within extra parsed modules.
  const userByName = new Map<string, ParsedModule>();
  const requested: string[] = [];
  for (const mod of userModules) {
    if (userByName.has(mod.name)) {
      throw new CompileError(mod.namePos.line, mod.namePos.col, `duplicate module '${mod.name}'`);
    }
    userByName.set(mod.name, mod);
    requested.push(mod.name);
  }

  const extraByName = new Map<string, ParsedModule>();
  for (const mod of extraParsed) {
    if (extraByName.has(mod.name)) {
      throw new CompileError(mod.namePos.line, mod.namePos.col, `duplicate module '${mod.name}'`);
    }
    extraByName.set(mod.name, mod);
  }

  // Build active universe: libraryModules <- extraParsed <- userModules.
  const activeParsed = new Map<string, ParsedModule>();
  for (const [name, mod] of extraByName) {
    if (!userByName.has(name)) {
      activeParsed.set(name, mod);
    }
  }
  for (const [name, mod] of userByName) {
    activeParsed.set(name, mod);
  }

  const activeLibrary = new Map<string, adlast.Module>();
  for (const name of Object.keys(libraryModules)) {
    if (!activeParsed.has(name)) {
      activeLibrary.set(name, libraryModules[name]);
    }
  }

  // Pass 1: validate local names and index every declaration signature in the universe.
  const allSymbols = new Map<string, ModuleSymbols>();

  for (const [modName, mod] of activeLibrary) {
    const syms: ModuleSymbols = new Map();
    for (const declName of Object.keys(mod.decls)) {
      const d = mod.decls[declName];
      syms.set(declName, {
        moduleName: modName,
        name: declName,
        arity: d.type_.value.typeParams.length,
      });
    }
    allSymbols.set(modName, syms);
  }

  for (const [modName, mod] of activeParsed) {
    const syms: ModuleSymbols = new Map();
    for (const decl of mod.decls) {
      if (syms.has(decl.name)) {
        throw new CompileError(
          decl.namePos.line,
          decl.namePos.col,
          `duplicate declaration '${decl.name}' in module '${modName}'`,
        );
      }
      validateDeclLocalNames(decl);
      syms.set(decl.name, {
        moduleName: modName,
        name: decl.name,
        arity: decl.body.typeParams.length,
      });
    }
    allSymbols.set(modName, syms);
  }

  // Pass 2: resolve imports, types, annotations, and external annotations for every parsed module.
  const resolvedAll = new Map<string, adlast.Module>();
  for (const [modName, mod] of activeLibrary) {
    resolvedAll.set(modName, mod);
  }
  for (const [, mod] of activeParsed) {
    const scope = buildModuleScope(mod, allSymbols);
    resolvedAll.set(mod.name, resolveParsedModule(mod, scope, allSymbols));
  }

  // Pass 3: emit only transitively referenced modules plus `sys.annotations`.
  const reachable = new Set<string>();
  const queue: string[] = [];
  const enqueue = (modName: string): void => {
    if (reachable.has(modName)) return;
    if (!resolvedAll.has(modName)) return;
    reachable.add(modName);
    queue.push(modName);
  };

  for (const name of requested) enqueue(name);
  enqueue(SYS_ANNOTATIONS_MODULE_NAME);

  while (queue.length > 0) {
    const current = queue.shift()!;
    const mod = resolvedAll.get(current)!;
    for (const dep of referencedModulesOf(mod)) {
      enqueue(dep);
    }
  }

  const modules: ModuleMap = {};
  for (const name of [...reachable].sort()) {
    modules[name] = structuredClone(resolvedAll.get(name)!);
  }

  return { modules, requested };
}

function validateDeclLocalNames(decl: ParsedDecl): void {
  const seenParams = new Set<string>();
  for (const p of decl.body.typeParams) {
    if (seenParams.has(p.name)) {
      throw new CompileError(
        p.line,
        p.col,
        `duplicate type parameter '${p.name}' in declaration '${decl.name}'`,
      );
    }
    seenParams.add(p.name);
  }

  if (decl.body.kind === 'struct' || decl.body.kind === 'union') {
    const seenFields = new Set<string>();
    for (const f of decl.body.fields) {
      if (seenFields.has(f.name)) {
        throw new CompileError(
          f.namePos.line,
          f.namePos.col,
          `duplicate field '${f.name}' in declaration '${decl.name}'`,
        );
      }
      seenFields.add(f.name);
    }
  }
}

function buildModuleScope(
  mod: ParsedModule,
  allSymbols: ReadonlyMap<string, ModuleSymbols>,
): ModuleScope {
  const localDecls = allSymbols.get(mod.name)!;
  const explicitImports = new Map<string, adlast.ScopedName>();
  const wildcardSet = new Set<string>();
  const wildcardImports: string[] = [];
  const resolvedImports: adlast.Import[] = [];

  if (mod.name !== SYS_ANNOTATIONS_MODULE_NAME) {
    resolvedImports.push({ kind: 'moduleName', value: SYS_ANNOTATIONS_MODULE_NAME });
    wildcardSet.add(SYS_ANNOTATIONS_MODULE_NAME);
    wildcardImports.push(SYS_ANNOTATIONS_MODULE_NAME);
  }

  for (const imp of mod.imports) {
    const targetMod = allSymbols.get(imp.moduleName);
    if (targetMod === undefined) {
      throw new CompileError(imp.line, imp.col, `unknown module '${imp.moduleName}' in import`);
    }
    if (imp.kind === 'module') {
      resolvedImports.push({ kind: 'moduleName', value: imp.moduleName });
      if (!wildcardSet.has(imp.moduleName)) {
        wildcardSet.add(imp.moduleName);
        wildcardImports.push(imp.moduleName);
      }
    } else {
      const name = imp.name!;
      if (!targetMod.has(name)) {
        throw new CompileError(
          imp.line,
          imp.col,
          `unknown declaration '${imp.moduleName}.${name}' in import`,
        );
      }
      const existing = explicitImports.get(name);
      if (existing !== undefined && existing.moduleName !== imp.moduleName) {
        throw new CompileError(
          imp.line,
          imp.col,
          `conflicting import for '${name}' (already imported from '${existing.moduleName}')`,
        );
      }
      const scoped: adlast.ScopedName = { moduleName: imp.moduleName, name };
      explicitImports.set(name, scoped);
      resolvedImports.push({ kind: 'scopedName', value: scoped });
    }
  }

  return {
    moduleName: mod.name,
    localDecls,
    explicitImports,
    wildcardImports,
    resolvedImports,
  };
}

function resolveParsedModule(
  mod: ParsedModule,
  scope: ModuleScope,
  allSymbols: ReadonlyMap<string, ModuleSymbols>,
): adlast.Module {
  const modAnnMap = createAnnMap();
  applyInlineAnnotations(mod.annotations, modAnnMap, scope, allSymbols, false);

  interface MutableField {
    readonly name: string;
    serializedName: string;
    readonly typeExpr: adlast.TypeExpr;
    readonly default: { kind: 'nothing' } | { kind: 'just'; value: {} | null };
    readonly annMap: MutableAnnMap;
  }

  interface MutableDecl {
    readonly parsed: ParsedDecl;
    readonly annMap: MutableAnnMap;
    readonly typeParams: string[];
    readonly fields?: MutableField[];
    readonly fieldByName?: Map<string, MutableField>;
    readonly typeExpr?: adlast.TypeExpr;
    readonly defaultVal?: { kind: 'nothing' } | { kind: 'just'; value: {} | null };
  }

  const mutableDecls = new Map<string, MutableDecl>();

  for (const decl of mod.decls) {
    const annMap = createAnnMap();
    applyInlineAnnotations(decl.annotations, annMap, scope, allSymbols, false);

    const typeParams = decl.body.typeParams.map((p) => p.name);
    const paramSet = new Set<string>(typeParams);

    if (decl.body.kind === 'struct' || decl.body.kind === 'union') {
      const fields: MutableField[] = [];
      const fieldByName = new Map<string, MutableField>();
      for (const f of decl.body.fields) {
        const resolved = resolveField(f, paramSet, scope, allSymbols);
        fields.push(resolved);
        fieldByName.set(resolved.name, resolved);
      }
      mutableDecls.set(decl.name, {
        parsed: decl,
        annMap,
        typeParams,
        fields,
        fieldByName,
      });
    } else if (decl.body.kind === 'type') {
      mutableDecls.set(decl.name, {
        parsed: decl,
        annMap,
        typeParams,
        typeExpr: resolveTypeExpr(decl.body.typeExpr, paramSet, scope, allSymbols),
      });
    } else {
      mutableDecls.set(decl.name, {
        parsed: decl,
        annMap,
        typeParams,
        typeExpr: resolveTypeExpr(decl.body.typeExpr, paramSet, scope, allSymbols),
        defaultVal:
          decl.body.default === null
            ? { kind: 'nothing' }
            : { kind: 'just', value: decl.body.default.value as {} | null },
      });
    }
  }

  // Apply external `annotation ...;` statements.
  for (const ext of mod.extAnnotations) {
    applyExtAnnotation(ext, modAnnMap, mutableDecls, scope, allSymbols);
  }

  // Finalize declarations in sorted key order, matching `adlc`.
  const decls: Record<string, adlast.Decl> = {};
  for (const name of [...mutableDecls.keys()].sort()) {
    const md = mutableDecls.get(name)!;
    let type_: adlast.DeclType;
    switch (md.parsed.body.kind) {
      case 'struct':
        type_ = {
          kind: 'struct_',
          value: {
            typeParams: md.typeParams,
            fields: md.fields!.map(finalizeField),
          },
        };
        break;
      case 'union':
        type_ = {
          kind: 'union_',
          value: {
            typeParams: md.typeParams,
            fields: md.fields!.map(finalizeField),
          },
        };
        break;
      case 'type':
        type_ = {
          kind: 'type_',
          value: {
            typeParams: md.typeParams,
            typeExpr: md.typeExpr!,
          },
        };
        break;
      case 'newtype':
        type_ = {
          kind: 'newtype_',
          value: {
            typeParams: md.typeParams,
            typeExpr: md.typeExpr!,
            default: md.defaultVal!,
          },
        };
        break;
    }

    decls[name] = {
      name,
      version: { kind: 'nothing' },
      type_,
      annotations: finalizeAnnMap(md.annMap),
    };
  }

  return {
    name: mod.name,
    imports: scope.resolvedImports,
    decls,
    annotations: finalizeAnnMap(modAnnMap),
  };

  function finalizeField(f: MutableField): adlast.Field {
    return {
      name: f.name,
      serializedName: f.serializedName,
      typeExpr: f.typeExpr,
      default: f.default,
      annotations: finalizeAnnMap(f.annMap),
    };
  }

  function applyExtAnnotation(
    ext: ParsedExtAnnotation,
    moduleAnns: MutableAnnMap,
    declsByName: Map<string, MutableDecl>,
    modScope: ModuleScope,
    symbols: ReadonlyMap<string, ModuleSymbols>,
  ): void {
    const annKey = resolveAnnotationName(ext.name, modScope, symbols);

    if (ext.target.kind === 'module') {
      setAnn(moduleAnns, annKey, ext.value);
      return;
    }

    const decl = declsByName.get(ext.target.declName);
    if (decl === undefined) {
      throw new CompileError(
        ext.target.line,
        ext.target.col,
        `unknown declaration '${ext.target.declName}' in annotation statement`,
      );
    }

    if (ext.target.kind === 'decl') {
      setAnn(decl.annMap, annKey, ext.value);
      return;
    }

    if (decl.fieldByName === undefined) {
      throw new CompileError(
        ext.target.line,
        ext.target.col,
        `declaration '${ext.target.declName}' has no fields`,
      );
    }
    const field = decl.fieldByName.get(ext.target.fieldName);
    if (field === undefined) {
      throw new CompileError(
        ext.target.fieldPos.line,
        ext.target.fieldPos.col,
        `unknown field '${ext.target.fieldName}' on declaration '${ext.target.declName}'`,
      );
    }

    if (isSerializedNameKey(annKey)) {
      field.serializedName = requireSerializedNameString(ext.value, ext.line, ext.col);
    } else {
      setAnn(field.annMap, annKey, ext.value);
    }
  }
}

function resolveField(
  field: ParsedField,
  typeParams: ReadonlySet<string>,
  scope: ModuleScope,
  allSymbols: ReadonlyMap<string, ModuleSymbols>,
): {
  readonly name: string;
  serializedName: string;
  readonly typeExpr: adlast.TypeExpr;
  readonly default: { kind: 'nothing' } | { kind: 'just'; value: {} | null };
  readonly annMap: MutableAnnMap;
} {
  const annMap = createAnnMap();
  const serializedName =
    applyInlineAnnotations(field.annotations, annMap, scope, allSymbols, true) ?? field.name;

  return {
    name: field.name,
    serializedName,
    typeExpr: resolveTypeExpr(field.typeExpr, typeParams, scope, allSymbols),
    default:
      field.default === null
        ? { kind: 'nothing' }
        : { kind: 'just', value: field.default.value as {} | null },
    annMap,
  };
}

function resolveTypeExpr(
  te: ParsedTypeExpr,
  typeParams: ReadonlySet<string>,
  scope: ModuleScope,
  allSymbols: ReadonlyMap<string, ModuleSymbols>,
): adlast.TypeExpr {
  const parts = te.name.parts;

  if (parts.length === 1) {
    const id = parts[0];

    if (typeParams.has(id)) {
      if (te.parameters.length !== 0) {
        throw new CompileError(
          te.line,
          te.col,
          `type parameter '${id}' does not accept type arguments`,
        );
      }
      return {
        typeRef: { kind: 'typeParam', value: id },
        parameters: [],
      };
    }

    const primArity = PRIMITIVE_ARITY.get(id);
    if (primArity !== undefined) {
      if (te.parameters.length !== primArity) {
        throw new CompileError(
          te.line,
          te.col,
          `primitive '${id}' expects ${primArity} type ${primArity === 1 ? 'argument' : 'arguments'}, got ${te.parameters.length}`,
        );
      }
      return {
        typeRef: { kind: 'primitive', value: id },
        parameters: te.parameters.map((p) => resolveTypeExpr(p, typeParams, scope, allSymbols)),
      };
    }

    const summary = resolveBareDecl(id, te.line, te.col, 'type', scope, allSymbols);
    checkTypeArity(summary, te.parameters.length, te.line, te.col);
    return {
      typeRef: {
        kind: 'reference',
        value: { moduleName: summary.moduleName, name: summary.name },
      },
      parameters: te.parameters.map((p) => resolveTypeExpr(p, typeParams, scope, allSymbols)),
    };
  }

  const summary = resolveQualifiedDecl(te.name, 'type', allSymbols);
  checkTypeArity(summary, te.parameters.length, te.line, te.col);
  return {
    typeRef: {
      kind: 'reference',
      value: { moduleName: summary.moduleName, name: summary.name },
    },
    parameters: te.parameters.map((p) => resolveTypeExpr(p, typeParams, scope, allSymbols)),
  };
}

function checkTypeArity(summary: DeclSummary, got: number, line: number, col: number): void {
  if (got !== summary.arity) {
    throw new CompileError(
      line,
      col,
      `type '${summary.moduleName}.${summary.name}' expects ${summary.arity} type ${summary.arity === 1 ? 'argument' : 'arguments'}, got ${got}`,
    );
  }
}

function resolveAnnotationName(
  name: ParsedScopedName,
  scope: ModuleScope,
  allSymbols: ReadonlyMap<string, ModuleSymbols>,
): adlast.ScopedName {
  const summary =
    name.parts.length === 1
      ? resolveBareDecl(name.parts[0], name.line, name.col, 'annotation', scope, allSymbols)
      : resolveQualifiedDecl(name, 'annotation', allSymbols);

  if (summary.arity !== 0) {
    throw new CompileError(
      name.line,
      name.col,
      `annotation type '${summary.moduleName}.${summary.name}' cannot take type parameters`,
    );
  }
  return { moduleName: summary.moduleName, name: summary.name };
}

function resolveBareDecl(
  id: string,
  line: number,
  col: number,
  what: 'type' | 'annotation',
  scope: ModuleScope,
  allSymbols: ReadonlyMap<string, ModuleSymbols>,
): DeclSummary {
  const local = scope.localDecls.get(id);
  if (local !== undefined) return local;

  const explicit = scope.explicitImports.get(id);
  if (explicit !== undefined) {
    const found = allSymbols.get(explicit.moduleName)?.get(explicit.name);
    if (found !== undefined) return found;
  }

  const matches: DeclSummary[] = [];
  for (const modName of scope.wildcardImports) {
    const found = allSymbols.get(modName)?.get(id);
    if (found !== undefined) matches.push(found);
  }

  if (matches.length === 1) return matches[0];
  if (matches.length > 1) {
    const names = matches.map((m) => `${m.moduleName}.${m.name}`).join(', ');
    throw new CompileError(line, col, `ambiguous ${what} '${id}' (matches ${names})`);
  }

  throw new CompileError(line, col, `unresolved ${what} '${id}'`);
}

function resolveQualifiedDecl(
  name: ParsedScopedName,
  what: 'type' | 'annotation',
  allSymbols: ReadonlyMap<string, ModuleSymbols>,
): DeclSummary {
  const modPath = name.parts.slice(0, -1).join('.');
  const declName = name.parts[name.parts.length - 1];
  const modSyms = allSymbols.get(modPath);
  if (modSyms === undefined) {
    throw new CompileError(name.line, name.col, `unknown module '${modPath}' in ${what} '${name.text}'`);
  }
  const summary = modSyms.get(declName);
  if (summary === undefined) {
    throw new CompileError(name.line, name.col, `unresolved ${what} '${name.text}'`);
  }
  return summary;
}

function applyInlineAnnotations(
  anns: readonly ParsedAnnotation[],
  target: MutableAnnMap,
  scope: ModuleScope,
  allSymbols: ReadonlyMap<string, ModuleSymbols>,
  extractSerializedName: boolean,
): string | null {
  let serializedName: string | null = null;
  for (const ann of anns) {
    if (ann.kind === 'doc') {
      setAnn(target, { moduleName: SYS_ANNOTATIONS_MODULE_NAME, name: 'Doc' }, ann.value);
      continue;
    }
    const key = resolveAnnotationName(ann.name!, scope, allSymbols);
    if (extractSerializedName && isSerializedNameKey(key)) {
      serializedName = requireSerializedNameString(ann.value, ann.line, ann.col);
    } else {
      setAnn(target, key, ann.value);
    }
  }
  return serializedName;
}

function isSerializedNameKey(key: adlast.ScopedName): boolean {
  return key.moduleName === SYS_ANNOTATIONS_MODULE_NAME && key.name === 'SerializedName';
}

function requireSerializedNameString(value: JsonValue, line: number, col: number): string {
  if (typeof value !== 'string') {
    throw new CompileError(line, col, '@SerializedName requires a string value');
  }
  return value;
}

function createAnnMap(): MutableAnnMap {
  return { entries: new Map() };
}

function setAnn(map: MutableAnnMap, key: adlast.ScopedName, value: JsonValue): void {
  map.entries.set(`${key.moduleName}\0${key.name}`, {
    key,
    value: value as {} | null,
  });
}

function finalizeAnnMap(map: MutableAnnMap): adlast.Annotations {
  return [...map.entries.values()].sort((a, b) => compareScopedName(a.key, b.key));
}

function compareScopedName(a: adlast.ScopedName, b: adlast.ScopedName): number {
  if (a.moduleName !== b.moduleName) return a.moduleName < b.moduleName ? -1 : 1;
  if (a.name !== b.name) return a.name < b.name ? -1 : 1;
  return 0;
}

function referencedModulesOf(mod: adlast.Module): Set<string> {
  const deps = new Set<string>();
  const add = (name: string): void => {
    if (name !== '' && name !== mod.name) deps.add(name);
  };
  const visitAnns = (anns: adlast.Annotations): void => {
    for (const a of anns) add(a.key.moduleName);
  };
  const visitTypeExpr = (te: adlast.TypeExpr): void => {
    if (te.typeRef.kind === 'reference') add(te.typeRef.value.moduleName);
    for (const p of te.parameters) visitTypeExpr(p);
  };

  for (const imp of mod.imports) {
    add(imp.kind === 'moduleName' ? imp.value : imp.value.moduleName);
  }
  visitAnns(mod.annotations);

  for (const decl of Object.values(mod.decls)) {
    visitAnns(decl.annotations);
    switch (decl.type_.kind) {
      case 'struct_':
      case 'union_':
        for (const f of decl.type_.value.fields) {
          visitAnns(f.annotations);
          visitTypeExpr(f.typeExpr);
        }
        break;
      case 'type_':
        visitTypeExpr(decl.type_.value.typeExpr);
        break;
      case 'newtype_':
        visitTypeExpr(decl.type_.value.typeExpr);
        break;
    }
  }

  return deps;
}
