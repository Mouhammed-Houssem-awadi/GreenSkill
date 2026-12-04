export async function load(client: { from(t: string): any }, ids: string[]) {
  const out = [];
  for (const id of ids) { out.push(await client.from('profiles').select('id,name').eq('id', id)); }  // untyped client: not claimed
  return out;
}
