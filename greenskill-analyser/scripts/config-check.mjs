#!/usr/bin/env node
// node config-check.mjs <project-root>: validate .greenskill.json and print the effective config.
import { resolve } from 'node:path';
import { loadConfig } from './config.mjs';
const { config, errors, path } = loadConfig(resolve(process.argv[2] ?? '.'));
if (errors.length) { console.error('.greenskill.json problems:\n- ' + errors.join('\n- ')); process.exit(2); }
console.log(path ? `config: ${path}` : 'config: none (defaults)');
console.log(JSON.stringify(config, null, 1));
