import { useEffect } from 'react';
export function C({ id }: { id: string }) {
  const opts = { id };
  useEffect(() => { void opts; }, [opts]);
  useEffect(() => {}, [{ id }]);
  return null;
}
