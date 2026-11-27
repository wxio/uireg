// A leaf of the form: the four functions that make one text box an
// editor of one value.
//
// A `FieldFns<T>` is smaller than an `IVEditor` and carries no state
// of its own: the state of a field editor is the text in the box.
// `validate` is what makes the text a value or an error, and
// `fromText` is only ever called on text that validated.

/** A value that reads and writes as text. */
export interface FieldFns<T> {
  /** The text that shows the value. */
  toText(value: T): string;

  /** null when the text is a value, else the reason it is not. */
  validate(text: string): null | string;

  /** The value the text holds. Only called on validated text. */
  fromText(text: string): T;

  /** Whether two values are the same. */
  equals(v1: T, v2: T): boolean;
}

export const stringField: FieldFns<string> = {
  toText: (v) => v,
  validate: () => null,
  fromText: (t) => t,
  equals: (a, b) => a === b,
};

/**
 * A string that must match a pattern. With a capture group, the
 * value is the group, so a pattern can allow and then drop the
 * spaces around a value.
 */
export function regexField(regex: string, description: string, group = 0): FieldFns<string> {
  const re = new RegExp(regex);
  return {
    toText: (v) => v,
    validate: (t) => (re.test(t) ? null : `must be ${description}`),
    fromText: (t) => {
      const m = t.match(re);
      return m && m.length > group ? m[group] : t;
    },
    equals: (a, b) => a === b,
  };
}

/** A whole number, with the bounds of its ADL primitive. */
export function intField(min: number | null, max: number | null): FieldFns<number> {
  return {
    toText: (v) => `${v}`,
    validate: (t) => {
      const v = Number.parseInt(t, 10);
      if (Number.isNaN(v)) return 'must be a whole number';
      if (min !== null && v < min) return `must be ${min} or more`;
      if (max !== null && v > max) return `must be ${max} or less`;
      return null;
    },
    fromText: (t) => Number.parseInt(t, 10),
    equals: (a, b) => a === b,
  };
}

/** Any number, with optional bounds. */
export function numberField(min: number | null, max: number | null): FieldFns<number> {
  const re = /^\s*[+-]?(\d+(\.\d+)?|\.\d+)([eE][+-]?\d+)?\s*$/;
  return {
    toText: (v) => `${v}`,
    validate: (t) => {
      if (!re.test(t)) return 'must be a number';
      const v = Number.parseFloat(t);
      if (Number.isNaN(v)) return 'must be a number';
      if (min !== null && v < min) return `must be ${min} or more`;
      if (max !== null && v > max) return `must be ${max} or less`;
      return null;
    },
    fromText: (t) => Number.parseFloat(t),
    equals: (a, b) => a === b,
  };
}

/**
 * A boolean. The view draws it as a checkbox, and a checkbox has no
 * empty state, so the empty text is false rather than an error. A
 * fresh form is then valid, which is what a checkbox promises.
 */
export const boolField: FieldFns<boolean> = {
  toText: (v) => (v ? 'true' : 'false'),
  validate: (t) => (t === '' || t === 'true' || t === 'false' ? null : 'must be true or false'),
  fromText: (t) => t === 'true',
  equals: (a, b) => a === b,
};

/** Arbitrary JSON, as the text a person types. */
export const jsonField: FieldFns<unknown> = {
  toText: (v) => JSON.stringify(v, null, 2),
  validate: (t) => {
    try {
      JSON.parse(t);
      return null;
    } catch {
      return 'must be well formed JSON';
    }
  },
  fromText: (t) => JSON.parse(t) as unknown,
  equals: (a, b) => JSON.stringify(a) === JSON.stringify(b),
};

/**
 * Bytes, which ADL serialises as base64. The field edits the base64
 * itself: a byte editor is a widget, and this library has none.
 */
export const bytesField: FieldFns<string> = regexField('^[A-Za-z0-9+/_-]*={0,2}$', 'base64');

/** The field for an ADL primitive, or null when it has none. */
export function primitiveField(ptype: string): FieldFns<unknown> | null {
  const f = PRIMITIVES[ptype];
  return f === undefined ? null : f;
}

// The table is typed loosely on purpose: the walk holds a field
// whose value type it does not know, as `FieldFns<unknown>`, and
// the editor above it is the only thing that knows what goes in.
const PRIMITIVES = {
  String: stringField,
  Int8: intField(-128, 127),
  Int16: intField(-32768, 32767),
  Int32: intField(-2147483648, 2147483647),
  Int64: intField(null, null),
  Word8: intField(0, 255),
  Word16: intField(0, 65535),
  Word32: intField(0, 4294967295),
  Word64: intField(0, null),
  Float: numberField(null, null),
  Double: numberField(null, null),
  Bool: boolField,
  Json: jsonField,
  Bytes: bytesField,
} as unknown as Record<string, FieldFns<unknown>>;

/** The ADL `Maybe<T>` of a field, where the empty text is `nothing`. */
export function maybeField<T>(inner: FieldFns<T>): FieldFns<AdlMaybe<T>> {
  return {
    toText: (v) => (v.kind === 'just' ? inner.toText(v.value) : ''),
    validate: (t) => (t === '' ? null : inner.validate(t)),
    fromText: (t) => (t === '' ? { kind: 'nothing' } : { kind: 'just', value: inner.fromText(t) }),
    equals: (a, b) =>
      a.kind === 'nothing' || b.kind === 'nothing'
        ? a.kind === b.kind
        : inner.equals(a.value, b.value),
  };
}

/** The ADL `Nullable<T>` of a field, where the empty text is null. */
export function nullableField<T>(inner: FieldFns<T>): FieldFns<T | null> {
  return {
    toText: (v) => (v === null ? '' : inner.toText(v)),
    validate: (t) => (t === '' ? null : inner.validate(t)),
    fromText: (t) => (t === '' ? null : inner.fromText(t)),
    equals: (a, b) => (a === null || b === null ? a === b : inner.equals(a, b)),
  };
}

/** ADL's `sys.types.Maybe<T>`, as the generated TypeScript writes it. */
export type AdlMaybe<T> = { kind: 'nothing' } | { kind: 'just'; value: T };
