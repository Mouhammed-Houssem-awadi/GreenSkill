// Preloaded into every node process of a scenario run (NODE_OPTIONS=--import=<this file>).
// Collects: cpu, sampled peak heap, event-loop delay, fs/fetch/http call counts, custom counters, region timing, probe hits.
// Writes one JSON line per process to $GS_METRICS_FILE on exit. Exposes globalThis.__gs for scenarios.
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { syncBuiltinESMExports } from 'node:module';
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';

const out = process.env.GS_METRICS_FILE;
if (out) {
  const origAppend = fs.appendFileSync.bind(fs);
  const counts = {};
  const bump = (k, n = 1) => { counts[k] = (counts[k] ?? 0) + n; };
  const marks = {}, cpuAt = {};
  const probes = {};

  // --- fs counters (wrapped on the default export; syncBuiltinESMExports updates named imports)
  const wrap = (obj, name, key) => {
    const orig = obj[name]; if (typeof orig !== 'function') return;
    obj[name] = function (...a) { bump(key); return orig.apply(this, a); };
  };
  for (const n of ['readFileSync', 'readFile', 'readdirSync', 'readdir', 'statSync', 'stat', 'existsSync', 'createReadStream']) wrap(fs, n, `fs.read:${n.replace(/Sync$/, '')}${/Sync$/.test(n) ? ':sync' : ''}`);
  for (const n of ['writeFileSync', 'writeFile', 'appendFile', 'createWriteStream']) wrap(fs, n, `fs.write:${n.replace(/Sync$/, '')}${/Sync$/.test(n) ? ':sync' : ''}`);
  for (const n of ['readFile', 'readdir', 'stat', 'writeFile']) wrap(fs.promises, n, `fs.${n.startsWith('write') ? 'write' : 'read'}:${n}:promises`);
  syncBuiltinESMExports();

  // --- http(s) counters
  for (const m of [http, https]) wrap(m, 'request', 'http.request');
  // --- fetch: count, optionally replace with a latency mock (PROXY measurement, labelled as such by the runner)
  const mock = process.env.GS_FETCH_MOCK ? JSON.parse(process.env.GS_FETCH_MOCK) : null;
  const realFetch = globalThis.fetch;
  if (realFetch || mock) {
    globalThis.fetch = async function (...a) {
      bump('fetch');
      if (!mock) return realFetch.apply(this, a);
      await new Promise((r) => setTimeout(r, mock.latency_ms ?? 0));
      return new Response(mock.body ?? '{}', { status: mock.status ?? 200, headers: { 'content-type': 'application/json' } });
    };
  }

  // --- samplers
  const lag = monitorEventLoopDelay({ resolution: 1 }); lag.enable();
  let peakHeap = 0;
  const sample = () => { const h = process.memoryUsage().heapUsed; if (h > peakHeap) peakHeap = h; };
  sample(); const iv = setInterval(sample, 5); iv.unref();
  const t0 = performance.now();

  globalThis.__gs = {
    count: bump,
    hit: (id) => { probes[id] = (probes[id] ?? 0) + 1; },
    mark: (name) => { marks[name] = performance.now(); cpuAt[name] = process.cpuUsage(); },
    /** Count `from()`/`rpc()` calls (one per query) on a supabase-like client; returns the same client shape via Proxy. */
    instrument(client, label = 'supabase') {
      return new Proxy(client, { get(t, p, r) { const v = Reflect.get(t, p, r); if ((p === 'from' || p === 'rpc') && typeof v === 'function') return (...a) => { bump(`${label}.${String(p)}`); return v.apply(t, a); }; return v; } });
    },
  };

  process.on('exit', () => {
    sample(); lag.disable();
    const cpu = process.cpuUsage();
    const rec = {
      pid: process.pid, argv: process.argv.slice(1, 3), process_ms: +(performance.now() - t0).toFixed(3),
      region_ms: marks.start != null && marks.end != null ? +(marks.end - marks.start).toFixed(3) : null,
      // CPU of the marked region when the scenario marks one (excludes runtime/transpiler startup), else of the whole process
      cpu_ms: +((cpuAt.start && cpuAt.end ? cpuAt.end.user + cpuAt.end.system - cpuAt.start.user - cpuAt.start.system : cpu.user + cpu.system) / 1000).toFixed(3), cpu_total_ms: +((cpu.user + cpu.system) / 1000).toFixed(3), peak_heap_mb: +(peakHeap / 1048576).toFixed(3),
      lag_p99_ms: +(lag.percentile(99) / 1e6).toFixed(3), lag_max_ms: +(lag.max / 1e6).toFixed(3), counts, probes,
    };
    origAppend(out, JSON.stringify(rec) + '\n');
  });
}
