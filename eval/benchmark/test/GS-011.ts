import { createClient } from '@supabase/supabase-js';
const sb = createClient('https://x.supabase.co', 'anon');

// @planted GS-011
export async function authorsFor(posts: { authorId: string }[]) {
  const authors = [];
  for (const p of posts) {
    const { data } = await sb.from('authors').select('id, name').eq('id', p.authorId).single();
    authors.push(data);
  }
  return authors;
}

// @planted GS-011
export async function commentsPerPost(posts: { id: string }[]) {
  return Promise.all(posts.map((p) => sb.from('comments').select('id, body').eq('post_id', p.id)));
}

// @planted GS-011
export async function stockFor(skus: string[]) {
  const res: unknown[] = [];
  skus.forEach(async (sku) => { res.push(await sb.from('stock').select('qty').eq('sku', sku).maybeSingle()); });
  return res;
}

// @decoy GS-011
export async function authorsBatched(ids: string[]) {
  return sb.from('authors').select('id, name').in('id', ids);
}

// @decoy GS-011
export async function settingsEach(posts: unknown[]) {
  for (const _ of posts) { await sb.from('settings').select('v').eq('k', 'locale'); }
}

// @decoy GS-011
export async function markRead(ids: string[]) {
  for (const id of ids) { await sb.from('notifications').update({ read: true }).eq('id', id); }
}

// @decoy GS-011
export async function oneAuthor(id: string) {
  return sb.from('authors').select('id, name').eq('id', id).single();
}
