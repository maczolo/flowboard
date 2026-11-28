# Types and the optional TS build

The browser app stays zero-build and `file://`-friendly: `src/*.js` are classic scripts, and `types.d.ts` documents the state model and shared globals for editors. The Node-side CLI has a real TypeScript source at `ts/cli.ts`; `npm run build:ts` compiles it to `cli.js`, while `npm run typecheck` validates the whole repo.

## What is typed
- `AppState`, `FlowBoard`, `FlowList`, `FlowCard` and all nested models (labels, members, checklist items, comments, attachments, fields, rules, templates)
- `UIState`, including view modes, filters, theme, selection, server connection and remote cursors
- Shared functions such as `activeBoard()`, `save()`, `render()`, `runRules()` and `mergeStates()`

## Turning on type checking
Type checking is off by default because it would require annotating ~4k lines of legacy script. To opt in during development:

```json
// jsconfig.json
"checkJs": true
```

Then fix the reported errors incrementally, or use JSDoc annotations (`/** @type {FlowCard} */`) on the functions you touch. No bundler, transpiler or package install is needed for that workflow.

## Full TypeScript migration
A full migration to `.ts` files would require a compiler and a build/watch step, which breaks the "double-click `index.html`" guarantee. If that trade-off becomes acceptable, split the code into ES modules, compile with `tsc` into `dist/`, and serve `dist/index.html` (PWA mode already expects an HTTP server).
