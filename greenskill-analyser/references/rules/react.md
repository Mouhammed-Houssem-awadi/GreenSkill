# Rules — pack `react`

Matchers: `scripts/scan/rules/react.mjs` (hooks recognised by name, components by capitalised name returning JSX). All rules are `pending` (no render-counter benchmark yet): findings are `report-only`, verdict `REPORT`, never auto-fixed. They need the Phase-7 render counter (`__gs.count` from a Profiler) to be promoted.

| ID | Detection | Fix idea | Semantic risks |
|---|---|---|---|
| GS-016 | `useEffect/useLayoutEffect/useMemo/useCallback` dependency that is an inline object/array/function/`new`, or a component-body `const` initialised with one (re-created every render, effect re-runs every render) | `useMemo`/`useCallback` or hoist | stale closures if the memo's own deps are wrong |
| GS-017 | `useEffect` that calls `addEventListener`, `setInterval`, `.subscribe`, `.channel`, or `new WebSocket/EventSource/*Observer` and returns nothing | return a cleanup that undoes exactly that | same handler reference needed; StrictMode double-invokes effects |
| GS-018 | `useEffect(() => setX(f(deps)), [deps])` whose only statement sets state from the dependencies (resets like `setX(null)` are not flagged) | compute during render or `useMemo` | first-paint value changes; expensive derivations need memo |
| GS-019 | `.sort()`, `.reduce()`, `JSON.parse()` directly in a component body (not in a hook callback or handler) | `useMemo` over the right deps | `.sort()` mutates its receiver: copy first |

`MEASURE-FIRST`/`REPORT` findings here are hints for a human or for a render-count measurement, not patches.
