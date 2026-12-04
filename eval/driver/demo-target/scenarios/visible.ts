import { visibleItems } from '../src/routes.ts';
const items = Array.from({ length: 6000 }, (_, i) => ({ id: 'i' + i, qty: i }));
const hidden = Array.from({ length: 6000 }, (_, i) => 'i' + i * 2);
(globalThis as any).__gs.mark('start');
let n = 0;
for (let k = 0; k < 3; k++) n += visibleItems({ items, hidden }).length;
(globalThis as any).__gs.mark('end');
if (n !== 9000) throw new Error("scenario sanity check failed");
