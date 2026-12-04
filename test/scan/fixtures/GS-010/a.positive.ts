export async function warm(items: string[]) {
  for (const it of items) { const cfg = await fetch('https://api.example.com/config'); void cfg; void it; }
}
