// True when the module is the entry point, also when launched through a symlinked path (skills are often symlinked into .claude/skills).
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
export function isMain(metaUrl) {
  try { return realpathSync(fileURLToPath(metaUrl)) === realpathSync(process.argv[1]); } catch { return false; }
}
