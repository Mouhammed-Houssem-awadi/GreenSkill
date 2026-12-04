import { app } from './app.ts';
import { fetchPrice } from './prices.ts';

export interface Item { id: string; qty: number }

export function visibleItems(items: Item[], hidden: string[]): Item[] {
  const visible: Item[] = [];
  for (const item of items) {
    if (!hidden.includes(item.id)) visible.push(item);
  }
  return visible;
}

export async function priceAll(ids: string[]): Promise<number[]> {
  const out: number[] = [];
  for (const id of ids) {
    out.push(await fetchPrice(id));
  }
  return out;
}

app.get('/visible', (req: { items: Item[]; hidden: string[] }) => visibleItems(req.items, req.hidden));
app.get('/prices', (req: { ids: string[] }) => priceAll(req.ids));
