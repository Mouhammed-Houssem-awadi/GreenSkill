import { getUser } from './api';

// @expect MEASURE-FIRST
export async function unusedHelper(ids: string[]) {
  const out = [];
  for (const id of ids) { out.push(await getUser(id)); }
  return out;
}
