// A registry of custom editors, keyed the two ways a type names
// itself: its scoped name, and an annotation on the field or the
// declaration that reached it.
//
// `custom_render :: ScopedName -> Maybe<Render>` is the ask. The
// hook it plugs into is the factory seam, which upstream adl-ui has
// already; the map is what is new, and it is this file.
//
// A registered editor is a whole `IVEditor`, built from the context
// it matched, so it can recurse: capture `createVEditorFor` and
// derive the parts it wants generic.

import type { CustomContext, VEditorCustomize } from './factory';
import type { FieldFns } from './fields';
import type { OVEditor } from './veditor';
import { annotationJson } from './annotations';

/** A registry's answer: an editor, or nothing, for one context. */
export type Registered<R> = (ctx: CustomContext) => OVEditor<unknown, R> | null;

/**
 * An ordered list of hooks. The first that answers wins, so a hook
 * registered later is a fallback, not an override.
 */
export class CustomRegistry<R> {
  private readonly veditors: Registered<R>[] = [];
  private readonly fields: ((ctx: CustomContext) => FieldFns<unknown> | null)[] = [];

  /** Register a hook that may answer for any context. */
  addVEditor(hook: Registered<R>): this {
    this.veditors.push(hook);
    return this;
  }

  /** Register a hook that may answer with a leaf field. */
  addField(hook: (ctx: CustomContext) => FieldFns<unknown> | null): this {
    this.fields.push(hook);
    return this;
  }

  /**
   * Register an editor for one type, by its scoped name. It matches
   * every instantiation of a generic, and the parameters stay on
   * `ctx.typeExpr` for the editor to recurse on.
   */
  byType(moduleName: string, name: string, make: Registered<R>): this {
    return this.addVEditor((ctx) =>
      ctx.typeExpr.typeRef.kind === 'reference' &&
      ctx.typeExpr.typeRef.value.moduleName === moduleName &&
      ctx.typeExpr.typeRef.value.name === name
        ? make(ctx)
        : null,
    );
  }

  /**
   * Register an editor for one field of one struct or union, by the
   * declaration that owns it. This is the key upstream cannot form:
   * its struct case recurses with a null context.
   */
  byField(declName: string, fieldName: string, make: Registered<R>): this {
    return this.addVEditor((ctx) =>
      ctx.scopedDecl?.decl.name === declName && ctx.field?.name === fieldName ? make(ctx) : null,
    );
  }

  /**
   * Register an editor for everything an annotation marks. The
   * annotation is matched by scoped name on the field first and the
   * declaration second, and its JSON is passed to the maker, so
   * `@CustomRenderer "mapWidget"` selects from the `.adl` text and
   * not from registration code.
   */
  byAnnotation(
    moduleName: string,
    name: string,
    make: (ctx: CustomContext, value: unknown) => OVEditor<unknown, R> | null,
  ): this {
    return this.addVEditor((ctx) => {
      const onField =
        ctx.field === null ? undefined : annotationJson(ctx.field.annotations, moduleName, name);
      if (onField !== undefined) return make(ctx, onField);
      const onDecl =
        ctx.scopedDecl === null
          ? undefined
          : annotationJson(ctx.scopedDecl.decl.annotations, moduleName, name);
      return onDecl === undefined ? null : make(ctx, onDecl);
    });
  }

  /** The hook the factory calls. */
  get veditorHook(): VEditorCustomize<R> {
    return (ctx) => {
      for (const h of this.veditors) {
        const got = h(ctx);
        if (got !== null) return got;
      }
      return null;
    };
  }

  /** The leaf-field hook the factory calls. */
  get fieldHook(): (ctx: CustomContext) => FieldFns<unknown> | null {
    return (ctx) => {
      for (const h of this.fields) {
        const got = h(ctx);
        if (got !== null) return got;
      }
      return null;
    };
  }
}
