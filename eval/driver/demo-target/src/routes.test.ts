import { describe, expect, it } from 'vitest';
import { priceAll, visibleItems } from './routes.ts';

describe('routes', () => {
  it('visibleItems drops hidden ids and keeps order', () => {
    const items = [{ id: 'a', qty: 1 }, { id: 'b', qty: 2 }, { id: 'c', qty: 3 }];
    expect(visibleItems({ items, hidden: ['b'] })).toEqual([{ id: 'a', qty: 1 }, { id: 'c', qty: 3 }]);
    expect(visibleItems({ items, hidden: [] })).toEqual(items);
    expect(visibleItems({ items: [], hidden: ['x'] })).toEqual([]);
  });
  it('priceAll keeps input order', async () => {
    expect(await priceAll(['a', 'bbb', 'cc'])).toEqual([10, 30, 20]);
    expect(await priceAll([])).toEqual([]);
  });
});
