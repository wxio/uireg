// The form pane's state: the three states of PRD section 2.
//
// Today every sample is compiled at build time, so the waiting state
// cannot show: the AST is imported, and the form is ready at the
// first paint. The state stays in the code, because the rule it
// keeps -- never draw a form the current source does not back --
// holds either way, and the in-tab compiler of a later phase fills
// it.

import {
  CustomRegistry,
  createVEditorFor,
  declChoices,
  jsonBindingFor,
  makeHost,
  modulesFromJson,
  resolverFromModules,
  typeExprOf,
  type OVEditor,
  type RemoteComponent,
} from '@uireg/adl-ui/model';
import { solidFactory, type SolidElement } from '@uireg/adl-ui/solid';
import type { LoadedComponent } from './loader';
import type { Sample } from './samples';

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
 * Every type the sample's AST declares, as "module.Name", for one
 * resolve. `sys.*` stays out: a registry binds a person's types, and
 * the runtime's own are noise in the ask.
 */
export function sampleTypes(sample: Sample): string[] {
  try {
    const modules = modulesFromJson(sample.ast);
    return declChoices(modules)
      .filter((c) => !c.moduleName.startsWith('sys.') && c.moduleName !== 'sys')
      .map((c) => c.key);
  } catch {
    return [];
  }
}

/**
 * The form state a sample compiles to.
 *
 * `loaded` is what the loader fetched from the registry: each one is
 * registered with the custom-component hooks — `byType` for every
 * entry of its `renders`, `byAnnotation` on `common.ui.CustomRenderer`
 * for every entry of its `keys` — so the walk draws that type with
 * the component, and everything else with the built-in widgets. With
 * nothing loaded, the form draws as it did before the loader ran.
 *
 * A committed AST compiles, so `failed` here means the checkout is
 * broken -- a hand-edited JSON, or a decl the source lost -- and the
 * page says so rather than drawing a stale form.
 */
export function formStateOf(
  sample: Sample,
  loaded: LoadedComponent<SolidElement>[] = [],
): FormState {
  try {
    const modules = modulesFromJson(sample.ast);
    const resolver = resolverFromModules(modules);
    const dot = sample.decl.lastIndexOf('.');
    const moduleName = dot > 0 ? sample.decl.slice(0, dot) : '';
    const choice = declChoices(modules, [moduleName]).find((c) => c.key === sample.decl);
    if (choice === undefined) {
      return { kind: 'failed', message: `${sample.decl} is not in the compiled AST` };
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
        custom.byAnnotation('common.ui', 'CustomRenderer', (ctx, value) =>
          value === key ? mod.veditor(ctx, host) : null,
        );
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
