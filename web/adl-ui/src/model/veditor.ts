// The value editor: one cell of the derivation, and the whole of its
// contract.
//
// It is upstream adl-ui's `IVEditor`, with **one change for
// Solid**: `render` takes a thunk of the state, not the state.
//
// # Why render takes a thunk
//
// React re-runs a component on each state change, so upstream can
// hand `render` the state itself and let the new tree replace the
// old. Solid runs JSX once and updates what a signal touched. A
// `render(state)` there would have to rebuild the DOM on every
// keystroke, which loses the caret and the focus.
//
// So `render` is called **once per editor instance** and reads
// `state()` inside the JSX. A struct passes each child a thunk of
// that child's slice, and only the input a keystroke reached is
// written to.
//
// The other four members are unchanged and framework-free: the state
// is plain immutable data, `update` is pure, and the owner of the
// editor holds the state in whatever cell it likes.

/**
 * A thunk of a value. It is Solid's `Accessor<T>`, spelled here so
 * that the model layer imports no framework.
 */
export type Thunk<T> = () => T;

/** The callback an editor calls with an event of its own type. */
export type UpdateFn<E> = (e: E) => void;

/**
 * An editor of a value.
 *
 * - `T` is the value edited;
 * - `S` is the editing state, which holds text that is not yet a
 *   value;
 * - `E` is the event the view sends back;
 * - `R` is what `render` produces, so the walk is view-layer
 *   generic. The Solid factory sets `R` to `JSX.Element`.
 */
export interface IVEditor<T, S, E, R> {
  /** The state of an editor that was given no value. */
  initialState: S;

  /** The state that shows an existing value. */
  stateFromValue(value: T): S;

  /** The value the state holds, or the reasons it holds none. */
  valueFromState(state: S): Validated<T>;

  /** The state after an event. It does not change the state given. */
  update(state: S, event: E): S;

  /** The editor's UI. Called once; it reads `state()` as it draws. */
  render(state: Thunk<S>, onUpdate: UpdateFn<E>): R;
}

/**
 * An editor whose state and event types the holder does not know.
 * Every recursion of the walk returns one of these.
 */
export type OVEditor<T, R> = IVEditor<T, unknown, unknown, R>;

/** A value, or the errors that stopped it being one. */
export type Validated<T> = { isValid: false; errors: string[] } | { isValid: true; value: T };

export function valid<T>(value: T): Validated<T> {
  return { isValid: true, value };
}

export function invalid<T>(errors: string[]): Validated<T> {
  return { isValid: false, errors };
}

export function mapValidated<A, B>(fn: (a: A) => B, vv: Validated<A>): Validated<B> {
  return vv.isValid ? valid(fn(vv.value)) : vv;
}

/**
 * An editor over `B`, from an editor over `A` and the two maps
 * between them. It is how an enum reaches the union editor and how a
 * `Nullable<T>` reaches the `Maybe<T>` one.
 */
export function mappedVEditor<A, B, S, E, R>(
  veditor: IVEditor<A, S, E, R>,
  aFromB: (b: B) => A,
  bFromA: (a: A) => B,
): IVEditor<B, S, E, R> {
  return {
    initialState: veditor.initialState,
    stateFromValue: (b) => veditor.stateFromValue(aFromB(b)),
    valueFromState: (s) => mapValidated(bFromA, veditor.valueFromState(s)),
    update: veditor.update,
    render: veditor.render,
  };
}

/**
 * An editor with one more check on the way out. The check runs only
 * when the editor itself is satisfied.
 */
export function validatedVEditor<A, S, E, R>(
  veditor: IVEditor<A, S, E, R>,
  check: (v: A) => Validated<A>,
): IVEditor<A, S, E, R> {
  return {
    ...veditor,
    valueFromState: (s) => {
      const va = veditor.valueFromState(s);
      return va.isValid ? check(va.value) : va;
    },
  };
}
