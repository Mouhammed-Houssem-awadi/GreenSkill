# Planted benchmark

- `dev/`: planted cases + decoys used to tune the scanner. `npm run bench:dev`.
- `test/`: SEALED. Written once after the dev tuning, never read or scored while tuning. Run only for reporting
  (`npm run bench:test`, Phase 11). `test.sha256` records the file hashes at sealing time; verify with
  `cd test && sha256sum -c ../test.sha256` before a reporting run.
- Labels are inline: `// @planted GS-xxx` / `// @decoy GS-xxx` labels the lines up to the next blank line. A file named
  `GS-xxx*` is scored for that rule only.
- Known limits: both sets were written by the same author (an LLM) who also wrote the matchers, so the sealed set is
  not independent of the author's assumptions; the real-repo targets (C) are the unbiased check. Decoy flags are counted
  as scanner false positives for now; once triage exists (Phase 5) the gate becomes "zero decoys with verdict FIX".
- Only admitted rules (GS-001/002/003/005/010/011/012) have cases. Pending rules (GS-013..022) have none yet.
