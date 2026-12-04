# `.greenskill.json`

Read from the git top level of the analysed project. Unknown sections/keys are errors (typos must not silently change behavior). Loader: `scripts/config.mjs`.

```json
{
  "scan":    { "include": [], "exclude": [], "rules": null, "diff": null },
  "fix":     { "gates": { "typecheck": "npm run typecheck", "lint": "npm run lint", "test": "npm test" },
               "flaky_reruns": 3, "max_files": 3, "max_changed_lines": 60, "allow_verdicts": ["FIX"],
               "coverage_cmd": "npx vitest run --coverage --coverage.reporter=lcov", "coverage_lcov": "coverage/lcov.info",
               "install": null, "copy_files": [], "allow_files": [], "differential": null },
  "measure": { "runs": 9, "warmup": 1, "scenarios": { "GS-001": "node scenarios/x.mjs" }, "proxy": ["GS-003"] },
  "report":  { "lang": "fr", "executions_per_day": { "low": 1000, "mid": 100000, "high": 10000000 },
               "assumptions": { "wh_per_1k_tokens": { "low": 0.05, "mid": 0.3, "high": 1.5 }, "cpu_watts": { "low": 10, "mid": 30, "high": 65 } } }
}
```

| key | meaning |
|---|---|
| `scan.include/exclude` | globs relative to the scan root (`**`, `*`, `?`); excludes are added to the defaults (node_modules, dist, tests, ...) |
| `scan.rules` | restrict to rule IDs (default: all) |
| `scan.diff` | git ref: scan only files changed vs the ref (also `--diff <ref>` on the CLI) |
| `fix.gates` | command per gate; default: detected from `package.json` scripts (typecheck / lint / test) |
| `fix.coverage_cmd` | produces an lcov file; used to prove the changed lines are executed by tests. Without it, a differential check or `unverified` |
| `fix.differential` | `{file, export, inputs:[[args...]]}` for a self-contained module |
| `fix.allow_verdicts` | verdicts that may be fixed (`MEASURE-FIRST` only after a measurement says so) |
| `measure.scenarios` | scenario command per rule ID; no scenario = no measurement = no claim |
| `measure.proxy` | rules whose scenario simulates latency/clients |
| `report.executions_per_day` | `{low, mid, high}`; no default: absent means no conclusion in days |
| `report.assumptions` | energy assumptions (placeholders if omitted; always labelled estimates) |
| `report.lang` | `fr` or `en` |

Suppress a finding in code: `// greenskill-ignore GS-001: <reason>` on the line above or the same line.
