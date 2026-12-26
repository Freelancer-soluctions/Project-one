#!/usr/bin/env node

// ============================================================================
// stale-branch-cleanup.mjs — limpieza de ramas obsoletas (Stage 11, change
// `ci-stage11-stale-branch-cleanup`).
// ============================================================================
// Borra ramas inactivas > N días (default 30) vía API de GitHub. Reglas (ver
// openspec/changes/ci-stage11-stale-branch-cleanup/):
//
//   - NUNCA se borran: la rama por defecto, ramas protegidas (branch
//     protection clásica o cualquier ruleset activo que las cubra), ramas de
//     release (`release/*`, `releases/*`, `vX.Y.Z`) y ramas con PR abierto.
//   - Dry-run por defecto: el borrado real exige `--apply` (y en el workflow
//     el input `apply=true` del `workflow_dispatch`). Antes de activar se
//     valida una corrida en dry-run.
//   - Tope por corrida (`--max-delete`, default 10): se borran como máximo N
//     ramas (las más antiguas primero).
//   - Fail-closed: rama sin nombre/fecha válida, lista malformada, o error de
//     uso -> no se borra esa rama / error -> exit 1. Un fallo de borrado se
//     reporta y NO se oculta (exit 1).
//   - La rama eliminada se puede restaurar desde la UI de GitHub / API si se
//     conoce el SHA (GitHub lo permite durante 90 días en el PR asociado).
//
// También implementa la task 1.1 (setting "Automatically delete head
// branches"): `--enable-auto-delete` verifica el setting vía token admin,
// PATCH `delete_branch_on_merge=true` solo con `--apply`, y reporta si algún
// ruleset activo con regla `deletion` puede bloquear el borrado de ramas
// head no-default.
//
// Uso:
//   node scripts/ci/stale-branch-cleanup.mjs --branches branches.json \
//     [--protected protected.json] [--rulesets rulesets.json] \
//     [--open-prs open-prs.json] --default-branch main [--inactive-days 30] \
//     [--max-delete 10] [--repo owner/name] [--apply] [--now ISO]
//   node scripts/ci/stale-branch-cleanup.mjs --enable-auto-delete \
//     --repo owner/name [--apply]
//
// Salida: reporte JSON en stdout. Exit 0 = OK (dry-run o apply sin fallos);
// 1 = error de uso, guard violado o algún borrado falló.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPORT_KIND = 'stage11-stale-branch-cleanup';
export const SETTING_REPORT_KIND = 'stage11-auto-delete-branches-setting';
export const DEFAULT_INACTIVE_DAYS = 30;
export const DEFAULT_MAX_DELETE = 10;
export const API_BASE = 'https://api.github.com';
const DAY_MS = 24 * 60 * 60 * 1000;
const REPO_PATTERN = /^[^/\s]+\/[^/\s]+$/;
const RELEASE_PATTERNS = [/^(release|releases)\//i, /^v\d+(\.\d+)*$/i];

/**
 * ¿Es una rama de release? Se excluyen siempre del cleanup (proposal:
 * "exclude default, protected, release, branches with open PR").
 *
 * @param {unknown} name
 * @returns {boolean}
 */
export function isReleaseBranch(name) {
  const value = String(name ?? '').trim();
  if (!value) return false;
  return RELEASE_PATTERNS.some((pattern) => pattern.test(value));
}

/**
 * Convierte fecha (Date, epoch s/ms, ISO) a milisegundos. Lanza si no es
 * válida (fail-closed).
 *
 * @param {unknown} value
 * @param {string} label
 * @returns {number}
 */
function toEpochMs(value, label) {
  let ms;
  if (value instanceof Date) {
    ms = value.getTime();
  } else if (typeof value === 'number') {
    ms = value > 1e12 ? value : value * 1000;
  } else {
    const raw = String(value ?? '').trim();
    if (!raw) throw new Error(`${label} vacío`);
    ms = new Date(raw).getTime();
  }
  if (!Number.isFinite(ms)) throw new Error(`${label} inválido`);
  return ms;
}

/**
 * ¿Está la rama inactiva MÁS de `inactiveDays` días? Límite estricto: un
 * último commit de exactamente 30 días NO es obsoleto (spec: ">30 days").
 *
 * @param {object} input
 * @param {unknown} input.lastCommitAt
 * @param {Date | string | number} [input.now]
 * @param {number} [input.inactiveDays]
 * @returns {boolean}
 */
export function isStale({
  lastCommitAt,
  now = new Date(),
  inactiveDays = DEFAULT_INACTIVE_DAYS,
} = {}) {
  assertInactiveDays(inactiveDays);
  const nowMs = toEpochMs(now, 'now');
  const commitMs = toEpochMs(lastCommitAt, 'lastCommitAt');
  return nowMs - commitMs > inactiveDays * DAY_MS;
}

function branchDateMs(branch) {
  const raw =
    branch?.lastCommitAt ?? branch?.lastCommitDate ?? branch?.committedAt;
  if (raw === undefined || raw === null || raw === '') return null;
  try {
    return toEpochMs(raw, 'lastCommitAt');
  } catch {
    return null;
  }
}

function normalizeBranchList(value, label) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    throw new Error(`${label} debe ser un array (fail-closed)`);
  }
  return value;
}

function normalizeBranchNames(value, label) {
  return normalizeBranchList(value, label)
    .map((entry) => {
      if (typeof entry === 'string') return entry.trim();
      const name = entry?.name ?? entry?.headRefName;
      return String(name ?? '').trim();
    })
    .filter(Boolean);
}

function rulesetIncludePatterns(ruleset) {
  const include = ruleset?.conditions?.ref_name?.include;
  return Array.isArray(include) ? include.map(String) : [];
}

function rulesetExcludePatterns(ruleset) {
  const exclude = ruleset?.conditions?.ref_name?.exclude;
  return Array.isArray(exclude) ? exclude.map(String) : [];
}

function isActiveBranchRuleset(ruleset) {
  if (!ruleset || typeof ruleset !== 'object') return false;
  const enforcement = String(ruleset.enforcement ?? '').toLowerCase();
  if (enforcement === 'disabled') return false;
  const target = String(ruleset.target ?? 'branch').toLowerCase();
  return target === 'branch';
}

function hasDeletionRule(ruleset) {
  const rules = ruleset?.rules;
  return (
    Array.isArray(rules) && rules.some((rule) => rule?.type === 'deletion')
  );
}

function globToRegExp(pattern) {
  const raw = String(pattern ?? '');
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === '*') {
      if (raw[i + 1] === '*') {
        out += '.*';
        i += 1;
      } else {
        out += '[^/]*';
      }
    } else if (ch === '?') {
      out += '[^/]';
    } else if ('\\^$+?.()|{}[]'.includes(ch)) {
      out += `\\${ch}`;
    } else {
      out += ch;
    }
  }
  return new RegExp(`^${out}$`);
}

function patternMatcher(pattern, defaultBranch) {
  const value = String(pattern ?? '').trim();
  if (!value) return () => false;
  if (value === '~ALL') return () => true;
  if (value === '~DEFAULT_BRANCH') {
    return (branch) => Boolean(defaultBranch) && branch === defaultBranch;
  }
  if (!value.startsWith('refs/')) {
    return (branch) => branch === value;
  }
  const normalized = value.startsWith('refs/heads/')
    ? value.slice('refs/heads/'.length)
    : value.replace(/^refs\//, '');
  const regex = globToRegExp(normalized);
  return (branch) => regex.test(branch);
}

/**
 * ¿Aplica el ruleset a esta rama? Respeta `conditions.ref_name` include y
 * exclude; `~DEFAULT_BRANCH` y `~ALL` se interpretan como en GitHub.
 *
 * @param {object} ruleset
 * @param {string} branch
 * @param {string} [defaultBranch]
 * @returns {boolean}
 */
export function rulesetMatchesBranch(ruleset, branch, defaultBranch = '') {
  const name = String(branch ?? '').trim();
  if (!name) return false;
  const includes = rulesetIncludePatterns(ruleset);
  if (includes.length === 0) return false;
  const excluded = rulesetExcludePatterns(ruleset).some((pattern) =>
    patternMatcher(pattern, defaultBranch)(name)
  );
  if (excluded) return false;
  return includes.some((pattern) =>
    patternMatcher(pattern, defaultBranch)(name)
  );
}

/**
 * Conjunto de ramas protegidas: rama por defecto, ramas con branch protection
 * clásica y ramas cubiertas por cualquier ruleset activo (include/exclude).
 *
 * @param {object} [input]
 * @param {Array<{name?: string}>} [input.branches]
 * @param {string} [input.defaultBranch]
 * @param {unknown[]} [input.protectedBranches]
 * @param {unknown[]} [input.rulesets]
 * @returns {Set<string>}
 */
export function collectProtectedBranches({
  branches = [],
  defaultBranch = '',
  protectedBranches = [],
  rulesets = [],
} = {}) {
  const set = new Set();
  const defaultName = String(defaultBranch ?? '').trim();
  if (defaultName) set.add(defaultName);
  for (const name of normalizeBranchNames(
    protectedBranches,
    'protectedBranches'
  )) {
    set.add(name);
  }
  const branchList = normalizeBranchList(branches, 'branches');
  const rulesetList = normalizeBranchList(rulesets, 'rulesets').filter(
    isActiveBranchRuleset
  );
  if (rulesetList.length === 0) return set;
  for (const branch of branchList) {
    const name = String(branch?.name ?? '').trim();
    if (!name) continue;
    if (
      rulesetList.some((ruleset) =>
        rulesetMatchesBranch(ruleset, name, defaultName)
      )
    ) {
      set.add(name);
    }
  }
  return set;
}

function includeCouldMatchNonDefault(ruleset, defaultBranch) {
  return rulesetIncludePatterns(ruleset).some((pattern) => {
    const value = String(pattern ?? '').trim();
    if (!value || value === '~ALL') return Boolean(value);
    if (value === '~DEFAULT_BRANCH') return false;
    if (!value.startsWith('refs/')) return value !== defaultBranch;
    if (value === 'refs/heads/' || value.includes('*')) return true;
    return value.slice('refs/heads/'.length) !== defaultBranch;
  });
}

/**
 * Rulesets activos que pueden bloquear el auto-delete de ramas head: tienen
 * regla `deletion` y su `ref_name.include` cubre alguna rama distinta de la
 * default (un ruleset que solo protege la default no afecta al head branch).
 * Conservador: el auto-delete puede seguir activo, pero esas ramas no se
 * borrarán solas; el cleanup job las excluye por ruleset.
 *
 * @param {object} [input]
 * @param {unknown[]} [input.rulesets]
 * @param {string} [input.defaultBranch]
 * @returns {string[]}
 */
export function rulesetsBlockingHeadDeletion({
  rulesets = [],
  defaultBranch = '',
} = {}) {
  const defaultName = String(defaultBranch ?? '').trim();
  const names = [];
  for (const ruleset of normalizeBranchList(rulesets, 'rulesets')) {
    if (!isActiveBranchRuleset(ruleset)) continue;
    if (!hasDeletionRule(ruleset)) continue;
    if (!includeCouldMatchNonDefault(ruleset, defaultName)) continue;
    const label = String(ruleset?.name ?? ruleset?.id ?? 'unnamed').trim();
    if (label && !names.includes(label)) names.push(label);
  }
  return names.sort();
}

/**
 * Plan de limpieza (determinista, sin efectos secundarios).
 *
 * @param {object} input
 * @param {Array<{name?: string, lastCommitAt?: string | number}>} [input.branches]
 * @param {string} [input.defaultBranch]
 * @param {unknown[]} [input.protectedBranches]
 * @param {unknown[]} [input.openPrBranches]
 * @param {unknown[]} [input.rulesets]
 * @param {number} [input.inactiveDays]
 * @param {number} [input.maxDelete]
 * @param {Date | string | number} [input.now]
 */
export function planCleanup({
  branches = [],
  defaultBranch = '',
  protectedBranches = [],
  openPrBranches = [],
  rulesets = [],
  inactiveDays = DEFAULT_INACTIVE_DAYS,
  maxDelete = DEFAULT_MAX_DELETE,
  now = new Date(),
} = {}) {
  assertInactiveDays(inactiveDays);
  assertMaxDelete(maxDelete);
  const branchList = normalizeBranchList(branches, 'branches');
  const nowMs = toEpochMs(now, 'now');
  const defaultName = String(defaultBranch ?? '').trim();
  const protectedSet = collectProtectedBranches({
    branches: branchList,
    defaultBranch: defaultName,
    protectedBranches,
    rulesets,
  });
  const openPrSet = new Set(
    normalizeBranchNames(openPrBranches, 'openPrBranches')
  );
  const cutoffMs = nowMs - inactiveDays * DAY_MS;
  const candidates = [];
  const skipped = [];
  const seen = new Set();

  for (const branch of branchList) {
    const name = String(branch?.name ?? '').trim();
    const base = { name };
    if (!name) {
      skipped.push({ ...base, reason: 'invalid-name' });
      continue;
    }
    if (seen.has(name)) {
      skipped.push({ ...base, reason: 'duplicate-branch' });
      continue;
    }
    seen.add(name);
    if (defaultName && name === defaultName) {
      skipped.push({ ...base, reason: 'default-branch' });
      continue;
    }
    if (protectedSet.has(name)) {
      skipped.push({ ...base, reason: 'protected' });
      continue;
    }
    if (openPrSet.has(name)) {
      skipped.push({ ...base, reason: 'open-pr' });
      continue;
    }
    if (isReleaseBranch(name)) {
      skipped.push({ ...base, reason: 'release-branch' });
      continue;
    }
    const lastCommitMs = branchDateMs(branch);
    if (lastCommitMs === null) {
      skipped.push({ ...base, reason: 'unknown-age' });
      continue;
    }
    const lastCommitAt = new Date(lastCommitMs).toISOString();
    if (lastCommitMs >= cutoffMs) {
      skipped.push({ ...base, lastCommitAt, reason: 'within-threshold' });
      continue;
    }
    candidates.push({
      name,
      lastCommitAt,
      lastCommitMs,
      ageDays: Math.floor((nowMs - lastCommitMs) / DAY_MS),
    });
  }

  // Las más antiguas primero (determinista).
  candidates.sort(
    (a, b) =>
      a.lastCommitMs - b.lastCommitMs || a.name.localeCompare(b.name, 'en')
  );
  const toDelete = candidates.slice(0, maxDelete).map(stripSortKey);
  const overflow = candidates.slice(maxDelete).map(stripSortKey);

  return {
    inactiveDays,
    maxDelete,
    cutoff: new Date(cutoffMs).toISOString(),
    protectedBranches: [...protectedSet].sort(),
    openPrBranches: [...openPrSet].sort(),
    candidates: candidates.map(stripSortKey),
    toDelete,
    overflow,
    capped: overflow.length > 0,
    skipped,
  };
}

/**
 * URL de la API de GitHub para borrar una rama (`DELETE
 * /repos/{owner}/{repo}/git/refs/heads/{branch}`). Codifica por segmento
 * (conserva `/` de ramas como `feature/foo`).
 *
 * @param {object} input
 * @param {string} input.repo
 * @param {string} input.branch
 * @param {string} [input.apiBase]
 * @returns {string}
 */
export function branchRefUrl({ repo, branch, apiBase = API_BASE }) {
  const repoPath = String(repo ?? '').trim();
  if (!REPO_PATTERN.test(repoPath)) {
    throw new Error(`repo inválido (se espera owner/name): "${repoPath}"`);
  }
  const name = String(branch ?? '').trim();
  if (!name) throw new Error('rama sin nombre');
  const [owner, repoName] = repoPath.split('/');
  const encodedRef = name.split('/').map(encodeURIComponent).join('/');
  return `${apiBase}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/git/refs/heads/${encodedRef}`;
}

function githubHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

/**
 * Cliente de borrado de ramas contra la API de GitHub (DELETE 204).
 *
 * @param {object} input
 * @param {string} input.token
 * @param {string} input.repo
 * @param {typeof fetch} [input.fetchImpl]
 * @param {string} [input.apiBase]
 * @returns {(branch: string | {name?: string}) => Promise<void>}
 */
export function createBranchDeleter({
  token,
  repo,
  fetchImpl = globalThis.fetch,
  apiBase = API_BASE,
}) {
  if (!token) {
    throw new Error('GH_TOKEN requerido para borrar ramas (fail-closed)');
  }
  if (typeof fetchImpl !== 'function') {
    throw new Error('fetch no disponible en este runtime');
  }
  branchRefUrl({ repo, branch: 'main', apiBase });
  return async function deleteBranch(branch) {
    const name = typeof branch === 'string' ? branch : branch?.name;
    if (!name) throw new Error('rama sin nombre');
    const url = branchRefUrl({ repo, branch: name, apiBase });
    const response = await fetchImpl(url, {
      method: 'DELETE',
      headers: githubHeaders(token),
    });
    if (response.status === 204 || response.status === 200) return;
    throw new Error(`DELETE ${url} falló con HTTP ${response.status}`);
  };
}

/**
 * Ejecuta el plan: en dry-run no llama a `deleteBranch`; en apply borra cada
 * rama seleccionada y reporta los fallos sin ocultarlos.
 *
 * @param {object} input
 * @param {ReturnType<typeof planCleanup>} input.plan
 * @param {(branch: object) => Promise<void>} [input.deleteBranch]
 * @param {boolean} [input.apply]
 */
export async function executeCleanup({
  plan,
  deleteBranch,
  apply = false,
} = {}) {
  if (!plan || typeof plan !== 'object') {
    throw new Error('plan requerido');
  }
  if (!apply) {
    return {
      dryRun: true,
      planned: plan.toDelete,
      deleted: [],
      failed: [],
    };
  }
  if (typeof deleteBranch !== 'function') {
    throw new Error('deleteBranch requerido en modo apply');
  }
  const deleted = [];
  const failed = [];
  for (const branch of plan.toDelete) {
    const entry = {
      name: branch.name,
      lastCommitAt: branch.lastCommitAt,
      ageDays: branch.ageDays,
    };
    try {
      await deleteBranch(branch);
      deleted.push(entry);
    } catch (error) {
      failed.push({
        name: branch.name,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return { dryRun: false, planned: [], deleted, failed };
}

async function requestJson(
  fetchImpl,
  url,
  { method = 'GET', token, body } = {}
) {
  if (!token) {
    throw new Error('token requerido para llamar a la API de GitHub');
  }
  if (typeof fetchImpl !== 'function') {
    throw new Error('fetch no disponible en este runtime');
  }
  const headers = githubHeaders(token);
  const init = { method, headers };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const response = await fetchImpl(url, init);
  if (!response.ok) {
    throw new Error(`${method} ${url} falló con HTTP ${response.status}`);
  }
  if (response.status === 204) return null;
  return typeof response.json === 'function' ? response.json() : null;
}

function encodeRepoPath(repo) {
  const repoPath = String(repo ?? '').trim();
  if (!REPO_PATTERN.test(repoPath)) {
    throw new Error(`repo inválido (se espera owner/name): "${repoPath}"`);
  }
  return repoPath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

/**
 * Lista los rulesets de rama activos del repo (con detalle de reglas).
 * Fail-closed: cualquier error de API lanza.
 *
 * @param {object} input
 * @param {string} input.repo
 * @param {string} input.token
 * @param {typeof fetch} [input.fetchImpl]
 * @param {string} [input.apiBase]
 * @returns {Promise<object[]>}
 */
export async function fetchRepositoryRulesets({
  repo,
  token,
  fetchImpl = globalThis.fetch,
  apiBase = API_BASE,
}) {
  const repoPath = encodeRepoPath(repo);
  const base = `${apiBase}/repos/${repoPath}`;
  const list = await requestJson(
    fetchImpl,
    `${base}/rulesets?targets=branch&per_page=100`,
    { token }
  );
  const entries = Array.isArray(list) ? list : [];
  const detailed = [];
  for (const entry of entries) {
    if (String(entry?.enforcement ?? '').toLowerCase() === 'disabled') continue;
    const id = entry?.id;
    if (id === undefined || id === null) {
      detailed.push(entry);
      continue;
    }
    const full = await requestJson(
      fetchImpl,
      `${base}/rulesets/${encodeURIComponent(String(id))}`,
      { token }
    );
    detailed.push(full ?? entry);
  }
  return detailed;
}

/**
 * Verifica y (solo con `apply`) activa `delete_branch_on_merge` ("Automatically
 * delete head branches"). También reporta si algún ruleset activo con regla
 * `deletion` puede bloquear el borrado de ramas head no-default.
 *
 * @param {object} input
 * @param {string} input.repo
 * @param {string} input.token token admin-capable (Administration: write)
 * @param {boolean} [input.apply]
 * @param {typeof fetch} [input.fetchImpl]
 * @param {string} [input.apiBase]
 */
export async function enableAutoDeleteSetting({
  repo,
  token,
  apply = false,
  fetchImpl = globalThis.fetch,
  apiBase = API_BASE,
} = {}) {
  if (!token) {
    throw new Error(
      'token admin requerido para verificar/activar delete_branch_on_merge (fail-closed)'
    );
  }
  const repoPath = encodeRepoPath(repo);
  const base = `${apiBase}/repos/${repoPath}`;
  const repository = await requestJson(fetchImpl, base, { token });
  const defaultBranch = String(repository?.default_branch ?? '').trim();
  const currentlyEnabled = repository?.delete_branch_on_merge === true;
  const rulesets = await fetchRepositoryRulesets({
    repo,
    token,
    fetchImpl,
    apiBase,
  });
  const blockedByRulesets = rulesetsBlockingHeadDeletion({
    rulesets,
    defaultBranch,
  });
  let enabled = currentlyEnabled;
  let status = currentlyEnabled ? 'already-enabled' : 'would-enable';
  if (!currentlyEnabled && apply) {
    const updated = await requestJson(fetchImpl, base, {
      method: 'PATCH',
      token,
      body: { delete_branch_on_merge: true },
    });
    if (updated?.delete_branch_on_merge !== true) {
      throw new Error(
        'PATCH delete_branch_on_merge no devolvió true (fail-closed)'
      );
    }
    enabled = true;
    status = 'enabled';
  }
  return {
    kind: SETTING_REPORT_KIND,
    repo: repoPath,
    status,
    apply: Boolean(apply),
    deleteBranchOnMerge: enabled,
    defaultBranch: defaultBranch || null,
    blockedByRulesets,
  };
}

function stripSortKey(item) {
  return {
    name: item.name,
    lastCommitAt: item.lastCommitAt,
    ageDays: item.ageDays,
  };
}

function assertInactiveDays(value) {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`inactiveDays inválido: ${String(value)}`);
  }
}

function assertMaxDelete(value) {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`maxDelete inválido (entero >= 0): ${String(value)}`);
  }
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const value = argv[i + 1];
    if (value !== undefined && !value.startsWith('--')) {
      args[token.slice(2)] = value;
      i += 1;
    } else {
      args[token.slice(2)] = 'true';
    }
  }
  return args;
}

function readJsonFile(filePath, label) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    throw new Error(
      `no se pudo leer ${label} (${filePath}): ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

function parseIntegerArg(raw, fallback, label) {
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${label} inválido: "${String(raw)}"`);
  }
  return value;
}

async function runAutoDeleteSetting(args) {
  const repo = String(args.repo ?? process.env.GITHUB_REPOSITORY ?? '').trim();
  const apply = args.apply === 'true' || args.apply === true;
  const report = await enableAutoDeleteSetting({
    repo,
    token: process.env.GH_TOKEN,
    apply,
  });
  console.log(JSON.stringify(report, null, 2));
}

async function runCleanup(args) {
  if (!args.branches) {
    throw new Error(
      'Uso: node scripts/ci/stale-branch-cleanup.mjs --branches <file> --default-branch <name> [--protected <file>] [--rulesets <file>] [--open-prs <file>] [--apply]'
    );
  }
  const branches = readJsonFile(args.branches, 'branches');
  const protectedBranches = args.protected
    ? readJsonFile(args.protected, 'protected')
    : [];
  const rulesets = args.rulesets ? readJsonFile(args.rulesets, 'rulesets') : [];
  const openPrBranches = args['open-prs']
    ? readJsonFile(args['open-prs'], 'open-prs')
    : [];
  const defaultBranch = String(
    args['default-branch'] ?? process.env.DEFAULT_BRANCH ?? ''
  ).trim();
  if (!defaultBranch) {
    throw new Error('--default-branch requerido (fail-closed)');
  }
  const inactiveDays = parseIntegerArg(
    args['inactive-days'],
    DEFAULT_INACTIVE_DAYS,
    '--inactive-days'
  );
  if (inactiveDays <= 0) throw new Error('--inactive-days debe ser > 0');
  const maxDelete = parseIntegerArg(
    args['max-delete'],
    DEFAULT_MAX_DELETE,
    '--max-delete'
  );
  const now = args.now ? new Date(args.now) : new Date();
  const repo = String(args.repo ?? '').trim();
  const apply = args.apply === 'true' || args.apply === true;
  if (apply && !repo) {
    throw new Error(
      'modo destructivo bloqueado: --apply requiere --repo owner/name'
    );
  }

  const plan = planCleanup({
    branches,
    defaultBranch,
    protectedBranches,
    openPrBranches,
    rulesets,
    inactiveDays,
    maxDelete,
    now,
  });

  let execution = {
    dryRun: true,
    planned: plan.toDelete,
    deleted: [],
    failed: [],
  };
  if (apply) {
    const deleteBranch = createBranchDeleter({
      token: process.env.GH_TOKEN,
      repo,
    });
    execution = await executeCleanup({ plan, deleteBranch, apply: true });
  }

  const report = {
    kind: REPORT_KIND,
    generatedAt: now.toISOString(),
    mode: execution.dryRun ? 'dry-run' : 'apply',
    repo: repo || null,
    defaultBranch,
    inactiveDays: plan.inactiveDays,
    maxDelete: plan.maxDelete,
    cutoff: plan.cutoff,
    protectedCount: plan.protectedBranches.length,
    openPrCount: plan.openPrBranches.length,
    candidateCount: plan.candidates.length,
    toDelete: plan.toDelete,
    overflowCount: plan.overflow.length,
    capped: plan.capped,
    skipped: plan.skipped,
    deleted: execution.deleted,
    failed: execution.failed,
  };
  console.log(JSON.stringify(report, null, 2));
  if (execution.failed.length > 0) process.exit(1);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (
    args['enable-auto-delete'] === 'true' ||
    args['enable-auto-delete'] === true
  ) {
    await runAutoDeleteSetting(args);
    return;
  }
  await runCleanup(args);
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch((error) => {
    console.error(
      `::error::${error instanceof Error ? error.message : String(error)}`
    );
    process.exit(1);
  });
}
