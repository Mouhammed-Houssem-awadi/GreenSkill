import { spawnSync, spawn } from 'node:child_process';
export const stripAnsi = (s) => s.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
export function git(cwd, args, { allowFail = false } = {}) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 << 20 });
  if (r.status !== 0 && !allowFail) throw new Error(`git ${args.join(' ')} failed in ${cwd}: ${r.stderr || r.stdout}`);
  return r.status === 0 ? r.stdout : null;
}
/** Run a shell command with a timeout; never throws. */
export function sh(cmd, cwd, { timeout = 600_000, env = {} } = {}) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const p = spawn(cmd, { cwd, shell: true, env: { ...process.env, CI: '1', FORCE_COLOR: '0', ...env } });
    let out = '';
    p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d));
    const timer = setTimeout(() => { p.kill('SIGKILL'); out += '\n[greenskill] timeout'; }, timeout);
    p.on('close', (code) => { clearTimeout(timer); resolve({ code: code ?? 1, out: stripAnsi(out), ms: Date.now() - t0 }); });
  });
}
