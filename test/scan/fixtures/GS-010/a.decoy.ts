export async function perItem(items: string[]) {
  for (const it of items) { await fetch(`https://api.example.com/${it}`); }                  // depends on loop variable
  for (const it of items) { await fetch('https://api.example.com/log', { method: 'POST' }); void it; } // not idempotent
}
export const once = () => fetch('https://api.example.com/config');
