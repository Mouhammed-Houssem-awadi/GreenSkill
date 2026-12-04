import { createClient } from '@supabase/supabase-js';
import { useMemo } from 'react';
const shared = createClient('u', 'k');
export function makeClient() { return createClient('u', 'k'); }                 // factory, not render
export function Profile() { const sb = useMemo(() => createClient('u', 'k'), []); return <div>{String(!!sb && !!shared)}</div>; }
