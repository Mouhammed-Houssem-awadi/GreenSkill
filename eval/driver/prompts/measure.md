You are the MEASURE phase of greenskill-analyser. For every file {{RUN}}/fix/<fingerprint>.json whose "status" is "committed":

1. Look up the rule's scenario command in {{TARGET}}/.greenskill.json -> measure.scenarios[<rule>].
2. Run: node {{S}}/measure/run.mjs --repo {{TARGET}} --base <base from the fix json> --commit <commit from the fix json> --config {{TARGET}}/.greenskill.json --scenario "<scenario command>" --file <file from the fix json> --runs 9 --out {{RUN}}/measure/<fingerprint>.json
   Add `--proxy` if the rule is listed in measure.proxy.
Do not edit the scenario or the code. Reply with one line per fix: rule and the verdict printed by the command.
