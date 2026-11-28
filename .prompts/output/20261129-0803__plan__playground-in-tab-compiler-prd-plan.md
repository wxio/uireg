Created feature `014-playground-in-tab-compiler` with its PRD, implementation plan, and index entry. No network call ran, and nothing is staged or committed.

## Files written

- [prd.md](file:///home/garym/devel/sheafdb-workspace/uireg/docs/features/014-playground-in-tab-compiler/prd.md) — architecture, root cause of the `demo.Order` value-pane defect, in-tab compiler specification, and offline checks.
- [plan.md](file:///home/garym/devel/sheafdb-workspace/uireg/docs/features/014-playground-in-tab-compiler/plan.md) — five-phase checklist plus browser hand pass.
- [README.md](file:///home/garym/devel/sheafdb-workspace/uireg/docs/features/README.md#L32-L48) — added row `014` to the feature index.

## Key decisions and findings

- **Compiler choice**: Build a zero-dependency TypeScript ADL front end in `@uireg/adl-ui` (`@uireg/adl-ui/compiler`). It fits `AdlSourceEditor`'s `CompileFn` contract and avoids waiting on the unreleased 18 MB `adlc.wasm` branch. Tests check parity against committed `adlc` ASTs and live `adlc` on `PATH`.
- **Playground updates**: Replace `<pre data-part="source">` with an editable `<textarea>` and delete the read-only `<p data-part="source-note">`. Add a declaration picker, activate the `waiting` / `failed` / `form` states, and resolve registry components from compiled types.
- **Root cause of the `demo.Order` value-pane bug**: In [App.tsx](file:///home/garym/devel/sheafdb-workspace/uireg/web/playground/src/App.tsx#L58-L62), switching from a valid form (such as `example/geoloc`) to `demo.Order` updates `state()` before `createEffect` clears `value`. [ValuePane.tsx](file:///home/garym/devel/sheafdb-workspace/uireg/web/playground/src/ValuePane.tsx#L20-L30) then calls `demo.Order`'s `toJson` on the old `Geoloc` value during Solid's render pass. `vectorJsonBinding.toJson` throws before `FormBody`'s `createEffect` subscribes to `state`, so later edits never update the pane. Phase 1 binds each value to its `veditor` synchronously and guards `toJson`.

Note: the local sandbox shell was unavailable in this session, so run `md-table-fmt -n` when you next open a shell to confirm table formatting.

20261129 - 08:03 **Next**: Review [prd.md](file:///home/garym/devel/sheafdb-workspace/uireg/docs/features/014-playground-in-tab-compiler/prd.md) and confirm the TypeScript compiler decision before starting Phase 1.
