// Stands in for a remote price service: 2 ms of latency per call.
export async function fetchPrice(id: string): Promise<number> {
  await new Promise((r) => setTimeout(r, 2));
  return id.length * 10;
}
