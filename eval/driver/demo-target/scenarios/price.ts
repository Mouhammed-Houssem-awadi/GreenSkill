import { priceAll } from '../src/routes.ts';
const ids = Array.from({ length: 30 }, (_, i) => 'id' + i);
(globalThis as any).__gs.mark('start');
const out = await priceAll(ids);
(globalThis as any).__gs.mark('end');
if (out.length !== 30 || out[3] !== 30) throw new Error("scenario sanity check failed");
