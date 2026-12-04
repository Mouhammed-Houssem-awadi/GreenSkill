// Proxy for "*Sync fs in handler": concurrent requests each read a file. Sync blocks the loop; async lets them overlap.
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os'; import { join } from 'node:path';
export default {
  id: 'GS-008', title: 'readFileSync in request handler vs fs.promises (K concurrent requests, wall time)', sizes: [4, 32, 128], minGain: 1.2,
  setup(n) { const f = join(mkdtempSync(join(tmpdir(), 'gs8-')), 'a.bin'); writeFileSync(f, Buffer.alloc(4 << 20, 1)); return { n, f }; },
  async before({ n, f }) { await Promise.all(Array.from({ length: n }, async () => { await null; return readFileSync(f).length; })); },
  async after({ n, f }) { await Promise.all(Array.from({ length: n }, () => readFile(f).then(b => b.length))); },
};
