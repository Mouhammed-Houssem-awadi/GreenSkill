// Git worktree lifecycle + setup step (deps, env files, nested node_modules, pnpm symlinks).
import { existsSync, mkdirSync, cpSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, basename, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { git, sh } from './util.mjs';

export async function createWorktree(repo, { rule, config = {} }) {
  repo = git(resolve(repo), ['rev-parse', '--show-toplevel']).trim();
  const sha = git(repo, ['rev-parse', 'HEAD']).trim();
  const key = createHash('sha1').update(repo).digest('hex').slice(0, 8);
  const dir = join(tmpdir(), 'greenskill-wt', `${basename(repo)}-${key}`, `${rule}-${sha.slice(0, 8)}`);
  const branch = `green/${rule}`;
  if (existsSync(dir)) git(repo, ['worktree', 'remove', '--force', dir], { allowFail: true });
  git(repo, ['worktree', 'prune']);
  mkdirSync(dirname(dir), { recursive: true });
  const exists = git(repo, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`], { allowFail: true });
  if (exists) git(repo, ['worktree', 'add', dir, branch]); else git(repo, ['worktree', 'add', '-b', branch, dir, sha]);
  const setup = await setupWorktree(repo, dir, config);
  return { repo, dir, branch, base: sha, setup };
}

/** Directories (depth <= 3, skipping node_modules/.git) that contain a package.json. */
function packageDirs(root) {
  const out = [];
  const walk = (d, depth) => {
    if (existsSync(join(d, 'package.json'))) out.push(d);
    if (depth >= 3) return;
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory() && !['node_modules', '.git', 'dist', 'build', '.next', 'coverage'].includes(e.name) && !e.name.startsWith('.')) walk(join(d, e.name), depth + 1);
    }
  };
  walk(root, 0);
  return out;
}

export async function setupWorktree(repo, dir, config = {}) {
  const log = [];
  // 1. untracked-but-needed files: .env*, plus config.copy_files
  const ignored = (git(repo, ['ls-files', '--others', '--ignored', '--exclude-standard', '--directory'], { allowFail: true }) ?? '').split('\n').filter(Boolean);
  for (const f of ignored) {
    const name = basename(f.replace(/\/$/, ''));
    const isEnv = /^\.env(\..+)?$/.test(name) && !/\.(example|sample)$/.test(name);
    const isNm = name === 'node_modules' && f.split('/').length <= 4;
    if (isEnv || (config.copy_files ?? []).includes(f)) { cpSync(join(repo, f), join(dir, f), { recursive: true }); log.push(`copied ${f}`); }
    else if (isNm && !config.install) { // hardlink copy: independent tree, no reinstall, preserves pnpm relative symlinks
      const src = JSON.stringify(join(repo, f)), dst = JSON.stringify(join(dir, f.replace(/\/$/, '')));
      let r = await sh(`cp -al ${src} ${dst}`, repo);
      if (r.code === 0) log.push(`hardlinked ${f}`);
      else { // cross-device (worktree in tmpdir, repo on another disk): plain copy
        await sh(`rm -rf ${dst}`, repo);
        r = await sh(`cp -a ${src} ${dst}`, repo);
        log.push(r.code === 0 ? `copied ${f} (hardlink impossible: ${r.out.trim() || 'cross-device'})` : `copy failed for ${f}: ${r.out.trim()}`);
      }
    }
  }
  // 2. install in every package directory (root and workspaces/sub-packages such as backend/) that has no reusable node_modules
  if (!config.install_skip) {
    for (const pkgDir of packageDirs(dir)) {
      if (existsSync(join(pkgDir, 'node_modules'))) continue;
      const rel = pkgDir === dir ? '.' : pkgDir.slice(dir.length + 1);
      const pj = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
      const hasDeps = Object.keys({ ...pj.dependencies, ...pj.devDependencies }).length > 0;
      if (!hasDeps && !config.install) continue;
      const cmd = config.install ?? (existsSync(join(pkgDir, 'pnpm-lock.yaml')) ? 'pnpm install --frozen-lockfile --ignore-scripts'
        : existsSync(join(pkgDir, 'yarn.lock')) ? 'yarn install --frozen-lockfile --ignore-scripts'
        : existsSync(join(pkgDir, 'package-lock.json')) ? 'npm ci --ignore-scripts --prefer-offline' : 'npm install --ignore-scripts --prefer-offline');
      const r = await sh(cmd, pkgDir, { timeout: 900_000 });
      log.push(`install in ${rel}: ${cmd} -> exit ${r.code}`);
      if (r.code !== 0) throw new Error(`setup install failed in ${rel}: ${r.out.slice(-800)}`);
    }
  }
  return log;
}

/** Detached worktree at an arbitrary ref (used to measure base vs fixed commit). */
export async function createDetached(repo, ref, name, config = {}) {
  repo = git(resolve(repo), ['rev-parse', '--show-toplevel']).trim();
  const key = createHash('sha1').update(repo).digest('hex').slice(0, 8);
  const dir = join(tmpdir(), 'greenskill-wt', `${basename(repo)}-${key}`, `${name}-${ref.slice(0, 8)}`);
  if (existsSync(dir)) git(repo, ['worktree', 'remove', '--force', dir], { allowFail: true });
  git(repo, ['worktree', 'prune']);
  mkdirSync(dirname(dir), { recursive: true });
  git(repo, ['worktree', 'add', '--detach', dir, ref]);
  const setup = await setupWorktree(repo, dir, config);
  return { repo, dir, ref, setup };
}

export function removeWorktree(wt) { git(wt.repo, ['worktree', 'remove', '--force', wt.dir], { allowFail: true }); }

export function detectGates(dir) {
  const pj = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const s = pj.scripts ?? {}, g = {};
  if (s.typecheck) g.typecheck = 'npm run typecheck'; else if (s['type-check']) g.typecheck = 'npm run type-check';
  else if (existsSync(join(dir, 'tsconfig.json'))) g.typecheck = 'npx tsc --noEmit';
  if (s.lint) g.lint = 'npm run lint';
  if (s.test && !/no test specified/.test(s.test)) g.test = 'npm test';
  return g;
}
