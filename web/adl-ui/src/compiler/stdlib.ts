// Bundled standard ADL modules for the in-tab compiler.
//
// `sys.annotations` and `sys.types` derive directly from `@uireg/adl-runtime`'s
// generated `_AST_MAP` values so there is one source of truth. `common.ui`
// matches `web/playground/samples/adl/common/ui.adl`.

import type * as adlast from '@uireg/adl-runtime/sys/adlast';
import { _AST_MAP as ANNOTATIONS_AST_MAP } from '@uireg/adl-runtime/stdlib/annotations';
import { _AST_MAP as TYPES_AST_MAP } from '@uireg/adl-runtime/stdlib/types';
import type { ModuleMap } from '../model/ast';

export const SYS_ANNOTATIONS_MODULE_NAME = 'sys.annotations';
export const SYS_TYPES_MODULE_NAME = 'sys.types';
export const COMMON_UI_MODULE_NAME = 'common.ui';

function moduleFromAstMap(
  moduleName: string,
  astMap: Record<string, adlast.ScopedDecl>,
  imports: readonly adlast.Import[],
): adlast.Module {
  const entries = Object.values(astMap)
    .filter((sd) => sd.moduleName === moduleName)
    .sort((a, b) => (a.decl.name < b.decl.name ? -1 : a.decl.name > b.decl.name ? 1 : 0));

  const decls: Record<string, adlast.Decl> = {};
  for (const sd of entries) {
    decls[sd.decl.name] = structuredClone(sd.decl);
  }

  return {
    name: moduleName,
    imports: structuredClone([...imports]),
    decls,
    annotations: [],
  };
}

function stringTypeAlias(name: string, doc: string): adlast.Decl {
  return {
    name,
    version: { kind: 'nothing' },
    type_: {
      kind: 'type_',
      value: {
        typeParams: [],
        typeExpr: {
          typeRef: { kind: 'primitive', value: 'String' },
          parameters: [],
        },
      },
    },
    annotations: [
      {
        key: { moduleName: SYS_ANNOTATIONS_MODULE_NAME, name: 'Doc' },
        value: doc,
      },
    ],
  };
}

/** Build the bundled `sys.annotations` module from `@uireg/adl-runtime`. */
export function sysAnnotationsModule(): adlast.Module {
  return moduleFromAstMap(SYS_ANNOTATIONS_MODULE_NAME, ANNOTATIONS_AST_MAP, []);
}

/** Build the bundled `sys.types` module from `@uireg/adl-runtime`. */
export function sysTypesModule(): adlast.Module {
  return moduleFromAstMap(SYS_TYPES_MODULE_NAME, TYPES_AST_MAP, [
    { kind: 'moduleName', value: SYS_ANNOTATIONS_MODULE_NAME },
  ]);
}

/** Build the bundled `common.ui` module (`CustomRenderer`, `FormLabel`). */
export function commonUiModule(): adlast.Module {
  return {
    name: COMMON_UI_MODULE_NAME,
    imports: [{ kind: 'moduleName', value: SYS_ANNOTATIONS_MODULE_NAME }],
    decls: {
      CustomRenderer: stringTypeAlias(
        'CustomRenderer',
        'The key a custom renderer is registered under.\n',
      ),
      FormLabel: stringTypeAlias(
        'FormLabel',
        'The label a form shows for a field, in place of its name.\n',
      ),
    },
    annotations: [],
  };
}

/** Return a fresh `ModuleMap` containing `common.ui`, `sys.annotations`, and `sys.types`. */
export function bundledStdlib(): ModuleMap {
  return {
    [COMMON_UI_MODULE_NAME]: commonUiModule(),
    [SYS_ANNOTATIONS_MODULE_NAME]: sysAnnotationsModule(),
    [SYS_TYPES_MODULE_NAME]: sysTypesModule(),
  };
}
