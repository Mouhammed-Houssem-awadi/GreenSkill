import { useEffect } from 'react';
export function Panel() {
  // @expect REPORT
  useEffect(() => { window.addEventListener('resize', () => {}); }, []);
  return <div />;
}
