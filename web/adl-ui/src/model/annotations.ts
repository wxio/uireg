// Reading an annotation off a declaration or a field.
//
// ADL carries annotations to run time as `Map<ScopedName, Json>`, so
// a reader needs no generated binding to find one: the key is a
// module name and a name, and the value is JSON. Upstream adl-ui
// reads each one through the annotation type's own `JsonBinding`,
// which means the annotation module must be generated into the page.
// Here the key is matched by name and the value is used as JSON, so
// **an annotation declared in the text a person just typed is read
// as well as one the page was built with**. That is the point:
// nothing is known at build time.
//
// The typed read is still available where the annotation module is
// generated: `getAnnotation` of the runtime's `json.ts` takes a
// binding and the same map.

import type * as adlast from '@uireg/adl-runtime/sys/adlast';

/** The JSON of one annotation, by its scoped name, or undefined. */
export function annotationJson(
  anns: adlast.Annotations,
  moduleName: string,
  name: string,
): unknown {
  for (const e of anns) {
    if (e.key.moduleName === moduleName && e.key.name === name) {
      return e.value;
    }
  }
  return undefined;
}

/** The scoped name of an annotation, as `module.Name`, for a registry key. */
export function annotationNames(anns: adlast.Annotations): string[] {
  return anns.map((e) => `${e.key.moduleName}.${e.key.name}`);
}

/**
 * The label a field shows. `common.ui.FormLabel` wins, then the
 * field's own name, humanised: `firstName` becomes "First Name" and
 * `first_name` becomes "First name".
 */
export function fieldLabel(field: adlast.Field): string {
  const ann = annotationJson(field.annotations, 'common.ui', 'FormLabel');
  if (typeof ann === 'string') return ann;
  return humanise(field.name);
}

/**
 * The help text under a field: its `///` docstring, which ADL
 * desugars to a `sys.annotations.Doc` annotation. The value is a
 * string, and a multi-line docstring arrives with its newlines.
 */
export function docText(anns: adlast.Annotations): string | undefined {
  const ann = annotationJson(anns, 'sys.annotations', 'Doc');
  if (typeof ann !== 'string') return undefined;
  const text = ann.trim();
  return text === '' ? undefined : text;
}

/** A name with a space before each capital, and underscores as spaces. */
export function humanise(name: string): string {
  return name
    .replace(/([A-Z])/g, ' $1')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^./, (c) => c.toUpperCase());
}
