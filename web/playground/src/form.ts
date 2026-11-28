// The form pane's state: the three states of PRD section 2.
//
// The in-tab compiler turns the source pane's text into a `ModuleMap`.
// This module lists the renderable declarations, extracts the type
// names and `@CustomRenderer` keys the registry loader needs, and
// builds the `FormState` directly from the compiled modules.

import {
  CustomRegistry,
  annotationJson,
  createVEditorFor,
  declChoices,
  jsonBindingFor,
  makeHost,
  resolverFromModules,
  typeExprOf,
  type DeclChoice,
  type ModuleMap,
  type OVEditor,
  type RemoteComponent,
} from '@uireg/adl-ui/model';
import { solidFactory, type SolidElement } from '@uireg/adl-ui/solid';
import type { LoadedComponent } from './loader';

/** The three states of the form pane. */
export type FormState =
  | { kind: 'waiting' }
  | { kind: 'failed'; message: string }
  | {
      kind: 'form';
      veditor: OVEditor<unknown, SolidElement>;
      /** The form's value as ADL JSON, for the value pane. */
      toJson: (value: unknown) => unknown;
    };

/** The status line's words, one per state: the table of PRD section 2. */
export function statusText(kind: FormState['kind']): string {
  switch (kind) {
    case 'waiting':
      return 'waiting for the compiler…';
    case 'failed':
      return 'the source does not compile';
    case 'form':
      return 'drawn from the ADL source';
  }
}

/**
 * Every renderable declaration in the user-declared modules, sorted by
 * key. A generic has no standalone form until its type parameters are
 * given, so it is left out of the declaration picker.
 */
export function renderableDecls(modules: ModuleMap, requested: string[]): DeclChoice[] {
  return declChoices(modules, requested).filter((c) => c.typeParams.length === 0);
}

/**
 * Keep the current declaration if it is still in `choices`, otherwise
 * fall back to the first renderable declaration or `null`.
 */
export function pickDecl(choices: DeclChoice[], current: string | null): string | null {
  if (current !== null && choices.some((c) => c.key === current)) {
    return current;
  }
  return choices[0]?.key ?? null;
}

/**
 * Every non-`sys.*` declaration in the compiled AST, as "module.Name",
 * sorted by key for one resolve. `sys.*` stays out: a registry binds a
 * person's types, and the runtime's own are noise in the ask.
 */
export function moduleTypes(modules: ModuleMap): string[] {
  return declChoices(modules)
    .filter((c) => !c.moduleName.startsWith('sys.') && c.moduleName !== 'sys')
    .map((c) => c.key);
}

/**
 * Every `@common.ui.CustomRenderer "<key>"` value declared on a
 * declaration or field in the non-`sys.*` modules, sorted and unique.
 */
export function customRendererKeys(modules: ModuleMap, requested?: string[]): string[] {
  const names = requested ?? Object.keys(modules);
  const found = new Set<string>();
  for (const moduleName of names) {
    if (moduleName === 'sys' || moduleName.startsWith('sys.') || moduleName === 'common.ui') {
      continue;
    }
    const mod = modules[moduleName];
    if (mod === undefined) continue;
    for (const decl of Object.values(mod.decls)) {
      const onDecl = annotationJson(decl.annotations, 'common.ui', 'CustomRenderer');
      if (typeof onDecl === 'string' && onDecl !== '') {
        found.add(onDecl);
      }
      if (decl.type_.kind === 'struct_' || decl.type_.kind === 'union_') {
        for (const field of decl.type_.value.fields) {
          const onField = annotationJson(field.annotations, 'common.ui', 'CustomRenderer');
          if (typeof onField === 'string' && onField !== '') {
            found.add(onField);
          }
        }
      }
    }
  }
  return [...found].sort();
}

/**
 * Build the form state for one declaration of a compiled `ModuleMap`.
 *
 * `loaded` is what the loader fetched from the registry: each one is
 * registered with the custom-component hooks — `byType` for every
 * entry of its `renders`, and a `common.ui.CustomRenderer` check on
 * both the field and the referenced declaration for every entry of its
 * `keys` — so the walk draws matching types with the component, and
 * everything else with the built-in widgets.
 */
export function formStateOf(
  modules: ModuleMap,
  decl: string,
  loaded: LoadedComponent<SolidElement>[] = [],
): FormState {
  try {
    const resolver = resolverFromModules(modules);
    const dot = decl.lastIndexOf('.');
    const moduleName = dot > 0 ? decl.slice(0, dot) : '';
    const choice = declChoices(modules, [moduleName]).find((c) => c.key === decl);
    if (choice === undefined) {
      return { kind: 'failed', message: `${decl} is not in the compiled AST` };
    }
    if (choice.typeParams.length > 0) {
      return {
        kind: 'failed',
        message: `${decl} takes type parameters and has no standalone form`,
      };
    }
    const typeExpr = typeExprOf(choice);
    const binding = jsonBindingFor(resolver, typeExpr);

    // The custom hook, the factory and the host close over each
    // other: a component recurses through the host into the same
    // factory that called it.
    const custom = new CustomRegistry<SolidElement>();
    const factory = solidFactory({
      customVEditor: custom.veditorHook,
      customField: custom.fieldHook,
    });
    const host = makeHost(resolver, factory);
    const seen = new Set<RemoteComponent<SolidElement>>();
    for (const lc of loaded) {
      const mod = lc.module;
      if (seen.has(mod)) continue;
      seen.add(mod);
      for (const t of mod.renders) {
        custom.byType(t.moduleName, t.name, (ctx) => mod.veditor(ctx, host));
      }
      for (const key of mod.keys) {
        custom.addVEditor((ctx) => {
          const onField =
            ctx.field === null
              ? undefined
              : annotationJson(ctx.field.annotations, 'common.ui', 'CustomRenderer');
          if (onField !== undefined) {
            return onField === key ? mod.veditor(ctx, host) : null;
          }
          if (ctx.typeExpr.typeRef.kind === 'reference') {
            const ref = ctx.typeExpr.typeRef.value;
            const target = modules[ref.moduleName]?.decls[ref.name];
            const onTarget =
              target === undefined
                ? undefined
                : annotationJson(target.annotations, 'common.ui', 'CustomRenderer');
            if (onTarget === key) return mod.veditor(ctx, host);
          }
          return null;
        });
      }
    }

    return {
      kind: 'form',
      veditor: createVEditorFor(typeExpr, resolver, factory),
      toJson: (value) => binding.toJson(value),
    };
  } catch (e) {
    return { kind: 'failed', message: e instanceof Error ? e.message : String(e) };
  }
}
