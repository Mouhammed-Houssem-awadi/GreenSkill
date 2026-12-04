import { fetchOrders } from '../lib/api';

// @expect SKIP
export async function backfill(ids: string[]) {
  for (const id of ids) { await fetchOrders(id); }
}
