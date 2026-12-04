import { fetchOrders } from '../lib/api';

const warm = ['a', 'b'];
// @expect MEASURE-FIRST
for (const w of warm) { await fetchOrders(w); }
