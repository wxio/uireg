// @uireg/adl-ui: a form derived from an ADL type at run time.
//
// The package is in two halves, and the split is the point:
//
//   - `./model` is the walk over `sys.adlast` and the editor
//     contract. It imports no framework;
//   - `./solid` is one view layer over that walk.
//
// README.md is the page: what came from adl-ui, what changed for
// Solid, and what is left out.

export * from './model/index';
export * from './solid/index';
