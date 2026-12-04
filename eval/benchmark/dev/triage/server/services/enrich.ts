import { fetchOrders } from '../../lib/api';

// @expect FIX
export async function enrich(rows: { id: string }[]) {
  const out = [];
  for (const r of rows) { out.push(await fetchOrders(r.id)); }
  return out;
}
