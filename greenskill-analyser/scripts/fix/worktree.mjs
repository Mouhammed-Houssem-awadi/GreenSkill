// Git worktree lifecycle + setup step (deps, env files, nested node_modules, pnpm symlinks).
import { existsSync, mkdirSync, cpSync, readFileSync } from 'node:fs';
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
      const r = await sh(`cp -al ${JSON.stringify(join(repo, f))} ${JSON.stringify(join(dir, f.replace(/\/$/, '')))}`, repo);
      log.push(r.code === 0 ? `hardlinked ${f}` : `hardlink failed for ${f}: ${r.out.trim()}`);
    }
  }
  // 2. install when no node_modules could be reused
  if (!existsSync(join(dir, 'node_modules')) && existsSync(join(dir, 'package.json'))) {
    const cmd = config.install ?? (existsSync(join(dir, 'pnpm-lock.yaml')) ? 'pnpm install --frozen-lockfile --ignore-scripts'
      : existsSync(join(dir, 'yarn.lock')) ? 'yarn install --frozen-lockfile --ignore-scripts'
      : existsSync(join(dir, 'package-lock.json')) ? 'npm ci --ignore-scripts --prefer-offline' : 'npm install --ignore-scripts --prefer-offline');
    const r = await sh(cmd, dir, { timeout: 900_000 });
    log.push(`install: ${cmd} -> exit ${r.code}`);
    if (r.code !== 0) throw new Error(`setup install failed: ${r.out.slice(-800)}`);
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
