declare function getUser(id: string): Promise<{ name: string }>;
export async function load(ids: string[]) {
  const out = [];
  for (const id of ids) { out.push(await getUser(id)); }
  return out;
}
