// The form pane's state: the three states of PRD section 2.
//
// Today every sample is compiled at build time, so the waiting state
// cannot show: the AST is imported, and the form is ready at the
// first paint. The state stays in the code, because the rule it
// keeps -- never draw a form the current source does not back --
// holds either way, and the in-tab compiler of a later phase fills
// it.

import {
  createVEditorFor,
  declChoices,
  jsonBindingFor,
  modulesFromJson,
  resolverFromModules,
  typeExprOf,
  type OVEditor,
} from '@uireg/adl-ui/model';
import { solidFactory, type SolidElement } from '@uireg/adl-ui/solid';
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
 * The form state a sample compiles to.
 *
 * A committed AST compiles, so `failed` here means the checkout is
 * broken -- a hand-edited JSON, or a decl the source lost -- and the
 * page says so rather than drawing a stale form.
 */
export function formStateOf(sample: Sample): FormState {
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
    return {
      kind: 'form',
      veditor: createVEditorFor(typeExpr, resolver, solidFactory()),
      toJson: (value) => binding.toJson(value),
    };
  } catch (e) {
    return { kind: 'failed', message: e instanceof Error ? e.message : String(e) };
  }
}
