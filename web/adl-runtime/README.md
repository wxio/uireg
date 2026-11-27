# @uireg/adl-runtime

**The ADL TypeScript runtime, and the ADL standard library.** A
generated type is data and a few functions; this package is what those
functions call. `adl.ts` resolves a declaration, `json.ts` binds a
value to JSON, `dynamic.ts` carries a value with its type, and
`sys/adlast.ts` is the AST every walk reads.

## It is generated, and it is not edited

Every file under `src/` comes from `adlc`, the ADL compiler that
`flake.nix` pins. `task generate` writes them. A hand edit is lost at
the next run, and a defect in one of these files is a defect in
`adlc`.

The layout is the compiler's, not a choice: `src/runtime/` is the
runtime, `src/sys/` is the standard library's two modules, and the
relative imports between them are the compiler's own.

## The exports

| specifier                               | what it holds                              |
|-----------------------------------------|--------------------------------------------|
| `@uireg/adl-runtime/adl`                | the declaration resolver, and `ATypeExpr`  |
| `@uireg/adl-runtime/json`               | a value to and from JSON, by its type      |
| `@uireg/adl-runtime/dynamic`            | a value carried with its type              |
| `@uireg/adl-runtime/utils`              | the small helpers a generated module needs |
| `@uireg/adl-runtime/sys/adlast`         | the AST: a module, a declaration, a type   |
| `@uireg/adl-runtime/stdlib/annotations` | `sys.annotations`                          |
| `@uireg/adl-runtime/stdlib/types`       | `sys.types`: `Maybe`, `Either`, `Map`      |

`base64-js` is the one dependency, which `json.ts` uses for a
`Bytes` field.
