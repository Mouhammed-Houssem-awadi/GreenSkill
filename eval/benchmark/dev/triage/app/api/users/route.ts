import { getUser } from '../../../lib/api';

// @expect FIX
export async function GET(req: Request) {
  const ids: string[] = await req.json();
  const out = [];
  for (const id of ids) { out.push(await getUser(id)); }
  return Response.json(out);
}
