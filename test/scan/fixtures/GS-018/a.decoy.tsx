import { useEffect, useState } from 'react';
export function C({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<string | null>(null);
  useEffect(() => { setOpen(false); }, [id]);                       // reset to a constant
  useEffect(() => { setData(fetch(id) as unknown as string); }, [id]); // side effect
  useEffect(() => { setOpen(true); }, []);                          // mount init
  return <div>{String(open)}{data}</div>;
}
