// @planted GS-010
export async function checkFlagsPerUser(users) {
  const out = [];
  for (const u of users) { const flags = await fetch('/api/flags').then((r) => r.json()); out.push({ u, flags }); }
  return out;
}

// @planted GS-010
export async function pricesForCart(items) {
  return Promise.all(items.map(async (i) => { const fx = await fetch('https://fx.example.com/latest'); return i.price * (await fx.json()).rate; }));
}

// @planted GS-010
import got from 'got';
export async function pingN(n) {
  for (let i = 0; i < n; i++) { await got.get('https://status.example.com/ping'); }
}

// @decoy GS-010
export async function details(ids) {
  for (const id of ids) { await fetch('/api/items/' + id); }
}

// @decoy GS-010
export async function track(events) {
  for (const e of events) { await fetch('/api/track', { method: 'POST', body: JSON.stringify(e) }); }
}

// @decoy GS-010
export async function updates(ids) {
  for (const id of ids) { await got.put('https://api.example.com/x', { json: { id } }); }
}

// @decoy GS-010
export const loadConfig = () => fetch('/api/config').then((r) => r.json());
