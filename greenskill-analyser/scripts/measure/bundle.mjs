// Bundle-size diff via the esbuild metafile (deterministic: one value per side, no noise rule needed).
import { build } from 'esbuild';
import { resolve } from 'node:path';

export async function bundleBytes(dir, entry, { minify = true, platform = 'browser', external = [] } = {}) {
  const r = await build({ entryPoints: [resolve(dir, entry)], bundle: true, minify, write: false, metafile: true, platform, format: 'esm', logLevel: 'silent', external, absWorkingDir: dir });
  const out = Object.values(r.metafile.outputs)[0];
  const inputs = Object.entries(r.metafile.inputs).map(([k, v]) => [k, v.bytes]).sort((a, b) => b[1] - a[1]);
  return { bytes: out.bytes, top_inputs: inputs.slice(0, 5) };
}
export async function bundleDiff(beforeDir, afterDir, entry, opts) {
  const [before, after] = [await bundleBytes(beforeDir, entry, opts), await bundleBytes(afterDir, entry, opts)];
  return { entry, before_bytes: before.bytes, after_bytes: after.bytes, delta_bytes: after.bytes - before.bytes, delta_pct: before.bytes ? +(((after.bytes - before.bytes) / before.bytes) * 100).toFixed(1) : null, deterministic: true };
}
