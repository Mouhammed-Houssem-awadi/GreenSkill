You are the FIX phase of greenskill-analyser. Input: {{RUN}}/findings.triaged.json. Handle every finding whose verdict is FIX, one at a time, with exactly ONE attempt each:

node {{S}}/fix/fix.mjs --repo {{TARGET}} --findings {{RUN}}/findings.triaged.json --fingerprint <fingerprint> --config {{TARGET}}/.greenskill.json --out {{RUN}}/fix/<fingerprint>.json

If the status is "refused" only because there is no codemod for the rule (fix_class template), write a template-guided patch as {{RUN}}/edits/<fingerprint>.json (a JSON list of {"file","old","new"}; each "old" must occur exactly once in the file) and run the same command again with `--edits {{RUN}}/edits/<fingerprint>.json`.
Patch rules: minimal change, one pattern, same exported signatures, no new dependencies, keep result order and error behavior. For sequential awaits use capped concurrency (limit 5) through a small inline helper in the same file.
If a patch is reverted or refused for any other reason, do NOT retry or adjust it: report it.

Reply with one line per finding: fingerprint, rule, status.
