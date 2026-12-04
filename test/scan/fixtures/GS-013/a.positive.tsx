import { createClient } from '@supabase/supabase-js';
export function Profile() { const sb = createClient('u', 'k'); return <div>{String(!!sb)}</div>; }
