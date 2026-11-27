// The contract between the page and a component it loaded at run
// time: what the component exports, and what the page hands it.
//
// Two types carry it:
//
//   - `RemoteComponent` is the default export of a loaded module;
//   - `Host` is the one argument the page passes to `veditor`.
//
// # Why `Host` carries values and not just a resolver
//
// A component imports this package **for types only**. It cannot
// import a value from it, because `src/model/ast.ts` and
// `src/model/create.ts` import values from `@uireg/adl-runtime`, so
// a value import would put a second copy of `declResolver` and
// `createJsonBinding` in the component's bundle. The import map
// therefore names the three Solid entries and nothing else, and
// **every value a component needs arrives on `Host`**.
//
// A component that needs something `Host` does not carry is the
// reason to raise `HOST_API`. Adding a member is not: an older
// component ignores a member it does not read.
//
// # The types are the only import
//
// Nothing in this file imports a value at run time, so a build that
// marks `@uireg/adl-ui` external, and a build that does not, give
// the same bundle: the import vanishes.

import type * as adlast from '@uireg/adl-runtime/sys/adlast';
import type { DeclResolver } from '@uireg/adl-runtime/adl';

import type { CustomContext, Factory } from './factory';
import type { FieldFns } from './fields';
import type { IVEditor, OVEditor } from './veditor';

import { annotationJson } from './annotations';
import { createVEditorFor } from './create';
import { boolField, numberField, stringField } from './fields';
import { mappedVEditor } from './veditor';

/**
 * The host contract's major, as a string. The loader refuses a
 * component whose `api` is not this, and names this value in the
 * refusal (PRD section 10.3).
 */
export const HOST_API = '1';

/**
 * What a loaded module's default export is.
 *
 * `R` is the render result of the page's factory. The Solid page sets
 * it to `JSX.Element`, and a component written for that page writes
 * `RemoteComponent<JSX.Element>`.
 */
export interface RemoteComponent<R = unknown> {
  /**
   * The host contract's major this component was written against. The
   * loader compares it with `HOST_API`.
   */
  readonly api: string;

  /**
   * The types this component draws, by scoped name. The page gives
   * each one to `CustomRegistry.byType`, so every instantiation of a
   * generic matches too.
   */
  readonly renders: readonly adlast.ScopedName[];

  /**
   * The `common.ui.CustomRenderer` values this component answers to.
   * The page gives each one to `CustomRegistry.byAnnotation`, so an
   * `@CustomRenderer "mapWidget"` in a person's own ADL reaches this
   * component.
   */
  readonly keys: readonly string[];

  /**
   * The editor for one place in the walk, or `null` to pass. The
   * registry calls it once per derivation, so the editor may hold
   * state of its own and may recurse through `host`.
   */
  veditor(ctx: CustomContext, host: Host<R>): OVEditor<unknown, R> | null;
}

/**
 * Every value a component may need. The page builds one with
 * `makeHost` and passes it to each `veditor` call.
 *
 * The members are the ones PRD section 3.3 names, and each is the
 * same function this package exports to the page. `makeHost` is the
 * check: a signature that drifts stops it compiling.
 */
export interface Host<R = unknown> {
  /** The contract this host implements, as `HOST_API`. */
  readonly api: string;

  /** The resolver of the AST the page compiled. */
  readonly resolver: DeclResolver;

  /** The page's factory, so a component draws in the page's idiom. */
  readonly factory: Factory<R>;

  /**
   * The generic walk. A component recurses with it to derive the
   * parts it does not draw itself: `host.createVEditorFor(te,
   * host.resolver, host.factory)`.
   */
  createVEditorFor(
    typeExpr: adlast.TypeExpr,
    resolver: DeclResolver,
    factory: Factory<R>,
  ): OVEditor<unknown, R>;

  /** An editor over another value, from an editor and the two maps. */
  mappedVEditor<A, B, S, E>(
    veditor: IVEditor<A, S, E, R>,
    aFromB: (b: B) => A,
    bFromA: (a: A) => B,
  ): IVEditor<B, S, E, R>;

  /** The JSON of one annotation, by its scoped name, or undefined. */
  annotationJson(anns: adlast.Annotations, moduleName: string, name: string): unknown;

  /** One text box over a string. */
  readonly stringField: FieldFns<string>;

  /** One text box over a number, with bounds or without. */
  numberField(min: number | null, max: number | null): FieldFns<number>;

  /** One text box over a boolean. */
  readonly boolField: FieldFns<boolean>;
}

/**
 * The host the page hands a component, from the two things the page
 * already holds: the resolver of the AST it compiled, and its own
 * factory.
 */
export function makeHost<R>(resolver: DeclResolver, factory: Factory<R>): Host<R> {
  return {
    api: HOST_API,
    resolver,
    factory,
    createVEditorFor,
    mappedVEditor,
    annotationJson,
    stringField,
    numberField,
    boolField,
  };
}
