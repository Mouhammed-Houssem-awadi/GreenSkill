import { useEffect } from 'react';
export function C() {
  useEffect(() => { const h = () => {}; window.addEventListener('resize', h); return () => window.removeEventListener('resize', h); }, []);
  useEffect(() => { const t = setInterval(() => {}, 1000); return () => clearInterval(t); }, []);
  useEffect(() => { document.title = 'x'; }, []);
  return null;
}
