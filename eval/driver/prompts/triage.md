You are the TRIAGE phase of greenskill-analyser.

1. Run: node {{S}}/scan/triage.mjs {{RUN}}/findings.json --out {{RUN}}/findings.triaged.json
2. Read the source around each finding whose verdict is FIX or MEASURE-FIRST (file paths are relative to {{TARGET}}).
3. Only if something the script cannot know makes a verdict wrong (tiny bounded input, dead code, test-only path), write {{RUN}}/overrides.json as {"<fingerprint>": {"verdict": "...", "rationale": "..."}} with a real written rationale, then re-run step 1 with `--overrides {{RUN}}/overrides.json`. Otherwise do NOT create overrides.json.

Reply with one line per override, or exactly "no overrides".
