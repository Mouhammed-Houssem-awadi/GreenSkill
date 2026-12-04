// Minimal route registry standing in for a web framework (the demo has no runtime dependencies).
type Handler = (req: any) => unknown;
const routes = new Map<string, Handler>();
export const app = {
  get(path: string, handler: Handler) { routes.set(path, handler); },
  listen(_port: number) { /* no-op in the demo */ },
  handle(path: string, req: unknown) { const h = routes.get(path); if (!h) throw new Error('404 ' + path); return h(req); },
};
