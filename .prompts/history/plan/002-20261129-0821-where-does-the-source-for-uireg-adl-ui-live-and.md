# 002 — where does the source for @uireg/adl-ui live? and how do you intend to import it

- **When:** 2026-11-29 08:21:54 AEDT
- **Branch:** `plan`  ·  **HEAD:** `5dc9c18`
- **Model:** `gemini-4-neon-high`
- **Wall clock:** 37s
- **Tokens:** 2,793 output  ·  ~252,833 peak context
- **Agents:** 0
- **Session:** `94b6aabd-1153-429b-8761-231a833e087b`

## Phases

| # | Phase | Duration | Assistant steps | Tool calls | Output tokens |
|---|-------|---------:|----------------:|-----------:|--------------:|
| 1 | Editing | 23s | 1 | 1 | 2,219 |
| 2 | Thinking | 13s | 1 | 0 | 574 |
| | **Total** | **37s** | **2** | **1** | **2,793** |

## Prompt

```
where does the source for @uireg/adl-ui live? and how do you intend to import it?
does @uireg/adl-ui need to published somewhere first?
```

## What was done

**Files written/edited this turn:**

- `.prompts/output/20261129-0821__plan__adl-ui-source-and-imports.md`

**Worktree status after turn:**

```
 M docs/features/README.md
```

**Summary:**

**No, `@uireg/adl-ui` does not need to be published.** Its source lives right inside this repository at `web/adl-ui/src/`, and `web/playground` imports it directly through the local pnpm workspace.

## Where the source lives

- Package manifest: [web/adl-ui/package.json](file:///home/garym/devel/sheafdb-workspace/uireg/web/adl-ui/package.json#L1-L12) (`"private": true`).
- Existing source directories: `web/adl-ui/src/model/` and `web/adl-ui/src/solid/`.
- Planned compiler source: `web/adl-ui/src/compiler/`.

## How `web/playground` imports it

- [web/pnpm-workspace.yaml](file:///home/garym/devel/sheafdb-workspace/uireg/web/pnpm-workspace.yaml#L12-L13) includes every directory under `web/` as a local workspace package.
- [web/playground/package.json](file:///home/garym/devel/sheafdb-workspace/uireg/web/playground/package.json#L15-L18) already declares `"@uireg/adl-ui": "workspace:*"`.
- [web/adl-ui/package.json](file:///home/garym/devel/sheafdb-workspace/uireg/web/adl-ui/package.json#L7-L12) maps each subpath export straight to its TypeScript entry (`./src/...`), so Vite, TypeScript, and Vitest compile it from source.
- Phase 3 adds `"./compiler": "./src/compiler/index.ts"` to that `exports` map. `web/playground` then imports `@uireg/adl-ui/compiler`, the same way [form.ts](file:///home/garym/devel/sheafdb-workspace/uireg/web/playground/src/form.ts#L10-L22) imports `@uireg/adl-ui/model` and `@uireg/adl-ui/solid` today.

No publish step, no `pnpm install`, and no network call are needed.

20261129 - 08:21 **Next**: Say go if you want to start implementing Phase 1 of [plan.md](file:///home/garym/devel/sheafdb-workspace/uireg/docs/features/014-playground-in-tab-compiler/plan.md).
