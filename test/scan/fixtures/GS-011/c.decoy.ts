// Pagination: each page depends on the previous one (offset advances); .range() makes it sequential by design.
declare const supabase: any;
export async function fetchAll(userId: string) {
  const PAGE_SIZE = 1000;
  let from = 0;
  const rows: unknown[] = [];
  while (true) {
    const { data } = await supabase.from('transaksi').select('id').eq('user_id', userId).range(from, from + PAGE_SIZE - 1);
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }
  return rows;
}
