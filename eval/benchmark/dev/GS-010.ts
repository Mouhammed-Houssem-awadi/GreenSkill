// @planted GS-010
export async function configEach(items: string[]) {
  for (const it of items) { const r = await fetch('https://api.example.com/config'); void r; void it; }
}

// @planted GS-010
export async function mapped(items: string[]) {
  return Promise.all(items.map(async () => (await fetch('https://api.example.com/rates')).json()));
}

// @planted GS-010
import axios from 'axios';
export async function viaAxios(items: string[]) {
  for (const _ of items) { await axios.get('https://api.example.com/flags'); }
}

// @planted GS-010
export async function whileLoop(n: number) {
  let i = 0; while (i < n) { await fetch('/api/health'); i++; }
}

// @decoy GS-010
export async function perItem(items: string[]) {
  for (const it of items) { await fetch(`https://api.example.com/items/${it}`); }
}

// @decoy GS-010
export async function post(items: string[]) {
  for (const it of items) { await fetch('https://api.example.com/log', { method: 'POST', body: it }); }
}

// @decoy GS-010
import axios2 from 'axios';
export async function axiosPost(items: string[]) {
  for (const it of items) { await axios2.post('https://api.example.com/log', { it }); }
}

// @decoy GS-010
export const once = () => fetch('https://api.example.com/config');

// @decoy GS-010
export async function perItemMapped(items: string[]) {
  return Promise.all(items.map((id) => fetch('https://api.example.com/x?id=' + id)));
}
