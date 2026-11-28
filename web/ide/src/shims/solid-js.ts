// The page's own copy of solid-js, as a URL the import map can name.
//
// A previewed component imports `solid-js` as a bare specifier, and
// the import map in index.html answers it with this entry. The entry
// re-exports the copy the page's chunks share — Rollup splits the
// common module out, so the page and a component read **one** Solid.
// A second copy breaks every signal that crosses the boundary, and
// the production build does not warn (example/*/AGENTS.md, rule 1).
export * from 'solid-js';
