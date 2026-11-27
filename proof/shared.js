// The page's own copy of a shared library. In the real page this is
// solid-js, solid-js/web and solid-js/store, behind one module; here
// it is the smallest thing with the same shape.
//
// Two parts make the test:
//
//   - `shared` is an object, so identity says whether the page and
//     the blob module hold one copy or two;
//   - `evaluations` counts the times this module ran. A second copy
//     makes it 1 twice, in two module scopes, and the page sees 1
//     while the global says 2.
//
// `bump` is the module-level mutable state that breaks when a
// framework is loaded twice: Solid keeps its effect stack this way.

globalThis.__proofSharedEvaluations = (globalThis.__proofSharedEvaluations ?? 0) + 1;

/** The count of evaluations at the time this module scope was made. */
export const evaluations = globalThis.__proofSharedEvaluations;

/** One object. Two copies of this module would make two of them. */
export const shared = {
  name: 'proof-shared',
  bumps: 0,
};

/** Change the module's state, and say what it is now. */
export function bump() {
  shared.bumps += 1;
  return shared.bumps;
}
