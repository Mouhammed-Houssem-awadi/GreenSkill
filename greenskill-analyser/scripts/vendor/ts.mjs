// Vendored TypeScript compiler (Apache-2.0, see typescript/LICENSE.txt). Subset: compiler + ES libs (no DOM libs).
// Vendored under "vendor/" because skill packagers drop any node_modules directory.
import { createRequire } from 'node:module';
const ts = createRequire(import.meta.url)('./typescript/lib/typescript.js');
export default ts;
export const version = ts.version;
