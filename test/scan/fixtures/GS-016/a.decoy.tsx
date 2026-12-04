import { useEffect, useMemo } from 'react';
export function C({ id }: { id: string }) {
  const opts = useMemo(() => ({ id }), [id]);
  useEffect(() => { void opts; }, [opts, id]);
  return null;
}
