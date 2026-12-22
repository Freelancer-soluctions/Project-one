#!/usr/bin/env node

// ============================================================================
// access-review-check.mjs — Periodic access review validation (Stage 11).
// Change `cd-stage11-access-review`.
// ============================================================================
// Valida la evidencia de revisión de accesos:
//   - scope completo: approvers, rulesetBypass, environmentReviewers,
//     oidcRoles, serviceAccounts, emergencyAccounts
//   - inventario de service accounts, OIDC roles y cuentas de emergencia con
//     owner, purpose y permissions
//   - frecuencia de política (privileged <= 90 días, standard <= 365 días)
//   - evidencia fechada (completedAt, reviewer, environment, changesApplied)
//   - revisión completada en el entorno pedido (`--environment staging`)
//
// Governance: no es gate de merge. Sale 0 PASS, 1 FAIL, 2 uso/escritura.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';

export const REPORT_KIND = 'stage11-access-review';
export const DEFAULT_INVENTORY_PATH = 'config/access-review.inventory.json';
export const DEFAULT_OUT_PATH = 'access-review/access-review-report.json';
export const REQUIRED_SCOPE_CATEGORIES = [
  'approvers',
  'rulesetBypass',
  'environmentReviewers',
  'oidcRoles',
  'serviceAccounts',
  'emergencyAccounts',
];
export const REQUIRED_INVENTORY_SECTIONS = [
  'serviceAccounts',
  'oidcRoles',
  'emergencyAccounts',
];
export const MAX_DAYS = { privileged: 90, standard: 365 };
export const REVIEW_ENVIRONMENTS = ['staging', 'production'];
const DAY_MS = 86_400_000;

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
      args[token.slice(2)] = true;
    }
  }
  return args;
}

function parseDate(value) {
  if (typeof value !== 'string' || value.trim() === '') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

function isStringArray(value) {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((entry) => isNonEmptyString(entry))
  );
}

function validateScope(scope) {
  const errors = [];
  if (!Array.isArray(scope)) {
    return ['scope must be an array'];
  }
  const byCategory = new Map();
  for (const entry of scope) {
    if (!entry || typeof entry !== 'object') {
      errors.push('scope entry must be an object');
      continue;
    }
    if (!isNonEmptyString(entry.category)) {
      errors.push('scope entry must have a category');
      continue;
    }
    if (!isNonEmptyString(entry.description)) {
      errors.push(`scope category "${entry.category}" must have a description`);
    }
    byCategory.set(entry.category, entry);
  }
  for (const category of REQUIRED_SCOPE_CATEGORIES) {
    if (!byCategory.has(category)) {
      errors.push(`scope is missing required category "${category}"`);
    }
  }
  return errors;
}

function validateInventoryEntries(section, entries) {
  const errors = [];
  if (!Array.isArray(entries) || entries.length === 0) {
    errors.push(`${section} must be a non-empty array`);
    return errors;
  }
  entries.forEach((entry, index) => {
    const label = `${section}[${index}]`;
    if (!entry || typeof entry !== 'object') {
      errors.push(`${label} must be an object`);
      return;
    }
    const id = isNonEmptyString(entry.id) ? entry.id : label;
    if (!isNonEmptyString(entry.id)) errors.push(`${label} must have an id`);
    if (!isNonEmptyString(entry.owner)) {
      errors.push(`${section} "${id}" must have an owner`);
    }
    if (!isNonEmptyString(entry.purpose)) {
      errors.push(`${section} "${id}" must have a purpose`);
    }
    if (!isStringArray(entry.permissions)) {
      errors.push(`${section} "${id}" must have a non-empty permissions list`);
    }
    if (entry.tier !== 'privileged' && entry.tier !== 'standard') {
      errors.push(`${section} "${id}" must have tier privileged or standard`);
    }
  });
  return errors;
}

function validatePolicy(policy) {
  const errors = [];
  if (!policy || typeof policy !== 'object') {
    return ['policy must be an object'];
  }
  for (const [tier, maxDays] of Object.entries(MAX_DAYS)) {
    const value = policy[`${tier}MaxDays`];
    if (!Number.isFinite(value) || value <= 0) {
      errors.push(`policy.${tier}MaxDays must be a positive number`);
    } else if (value > maxDays) {
      errors.push(`policy.${tier}MaxDays must be <= ${maxDays}`);
    }
  }
  return errors;
}

function validateReview(review, index) {
  const errors = [];
  const label = `reviews[${index}]`;
  if (!review || typeof review !== 'object') {
    return [`${label} must be an object`];
  }
  const id = isNonEmptyString(review.id) ? review.id : label;
  if (!isNonEmptyString(review.id)) errors.push(`${label} must have an id`);
  if (!parseDate(review.completedAt)) {
    errors.push(`review "${id}" must have a valid ISO completedAt date`);
  }
  if (!isNonEmptyString(review.reviewer)) {
    errors.push(`review "${id}" must have a reviewer`);
  }
  if (!REVIEW_ENVIRONMENTS.includes(review.environment)) {
    errors.push(
      `review "${id}" environment must be one of ${REVIEW_ENVIRONMENTS.join(', ')}`
    );
  }
  if (
    !Array.isArray(review.covers) ||
    review.covers.length === 0 ||
    !review.covers.every((tier) => tier === 'privileged' || tier === 'standard')
  ) {
    errors.push(`review "${id}" must cover privileged and/or standard`);
  }
  if (!Array.isArray(review.changesApplied)) {
    errors.push(`review "${id}" must list changesApplied`);
  } else if (!review.changesApplied.every((entry) => isNonEmptyString(entry))) {
    errors.push(`review "${id}" changesApplied entries must be non-empty`);
  }
  return errors;
}

function latestReviewForTier(reviews, tier) {
  let latest = null;
  for (const review of reviews) {
    if (!Array.isArray(review.covers) || !review.covers.includes(tier)) {
      continue;
    }
    const date = parseDate(review.completedAt);
    if (!date) continue;
    if (!latest || date.getTime() > latest.getTime()) latest = date;
  }
  return latest;
}

export function evaluateAccessReview({
  inventory,
  now = new Date(),
  environment = 'all',
} = {}) {
  const errors = [];
  const checks = {};
  const nowDate = now instanceof Date ? now : parseDate(now);
  if (!nowDate) {
    return {
      verdict: 'FAIL',
      checks: {},
      errors: ['now must be a valid date'],
      inventoryCounts: {},
      reviews: [],
    };
  }
  if (!inventory || typeof inventory !== 'object' || Array.isArray(inventory)) {
    return {
      verdict: 'FAIL',
      checks: {},
      errors: ['inventory must be an object'],
      inventoryCounts: {},
      reviews: [],
    };
  }

  const scopeErrors = validateScope(inventory.scope);
  checks.scope = { ok: scopeErrors.length === 0, errors: scopeErrors };
  errors.push(...scopeErrors);

  const inventoryErrors = [];
  for (const section of REQUIRED_INVENTORY_SECTIONS) {
    inventoryErrors.push(
      ...validateInventoryEntries(section, inventory[section])
    );
  }
  checks.inventory = {
    ok: inventoryErrors.length === 0,
    errors: inventoryErrors,
  };
  errors.push(...inventoryErrors);

  const policyErrors = validatePolicy(inventory.policy);
  checks.policy = { ok: policyErrors.length === 0, errors: policyErrors };
  errors.push(...policyErrors);

  const reviews = Array.isArray(inventory.reviews) ? inventory.reviews : [];
  const reviewErrors = [];
  if (reviews.length === 0) {
    reviewErrors.push('reviews must be a non-empty array');
  } else {
    reviews.forEach((review, index) => {
      reviewErrors.push(...validateReview(review, index));
    });
  }
  checks.evidence = { ok: reviewErrors.length === 0, errors: reviewErrors };
  errors.push(...reviewErrors);

  for (const review of reviews) {
    const date = parseDate(review?.completedAt);
    if (date && date.getTime() > nowDate.getTime()) {
      const message = `review "${review.id ?? 'unknown'}" is dated in the future`;
      errors.push(message);
      checks.evidence.ok = false;
      checks.evidence.errors.push(message);
    }
  }

  const frequencyErrors = [];
  const policy = inventory.policy ?? {};
  for (const tier of ['privileged', 'standard']) {
    const maxDays = Math.min(
      Number.isFinite(policy[`${tier}MaxDays`])
        ? policy[`${tier}MaxDays`]
        : MAX_DAYS[tier],
      MAX_DAYS[tier]
    );
    const latest = latestReviewForTier(reviews, tier);
    if (!latest) {
      frequencyErrors.push(`no completed review covers tier "${tier}"`);
      continue;
    }
    const ageDays = (nowDate.getTime() - latest.getTime()) / DAY_MS;
    if (ageDays > maxDays) {
      frequencyErrors.push(
        `tier "${tier}" review is ${Math.floor(ageDays)} days old (max ${maxDays})`
      );
    }
  }
  checks.frequency = {
    ok: frequencyErrors.length === 0,
    errors: frequencyErrors,
    latest: {
      privileged:
        latestReviewForTier(reviews, 'privileged')?.toISOString() ?? null,
      standard: latestReviewForTier(reviews, 'standard')?.toISOString() ?? null,
    },
  };
  errors.push(...frequencyErrors);

  const environmentErrors = [];
  if (environment !== 'all') {
    if (!REVIEW_ENVIRONMENTS.includes(environment)) {
      environmentErrors.push(
        `environment must be all, ${REVIEW_ENVIRONMENTS.join(' or ')}`
      );
    } else if (
      !reviews.some(
        (review) =>
          review?.environment === environment &&
          parseDate(review?.completedAt) &&
          Array.isArray(review.changesApplied)
      )
    ) {
      environmentErrors.push(
        `no completed access review recorded for environment "${environment}"`
      );
    }
  }
  checks.environment = {
    ok: environmentErrors.length === 0,
    errors: environmentErrors,
    requested: environment,
  };
  errors.push(...environmentErrors);

  const inventoryCounts = {};
  for (const section of REQUIRED_INVENTORY_SECTIONS) {
    inventoryCounts[section] = Array.isArray(inventory[section])
      ? inventory[section].filter(
          (entry) =>
            entry &&
            typeof entry === 'object' &&
            isNonEmptyString(entry.owner) &&
            isNonEmptyString(entry.purpose) &&
            isStringArray(entry.permissions)
        ).length
      : 0;
  }

  return {
    verdict: errors.length === 0 ? 'PASS' : 'FAIL',
    checks,
    errors,
    inventoryCounts,
    reviews: reviews.map((review) => ({
      id: review?.id ?? null,
      completedAt: review?.completedAt ?? null,
      environment: review?.environment ?? null,
      reviewer: review?.reviewer ?? null,
      changesApplied: Array.isArray(review?.changesApplied)
        ? review.changesApplied.length
        : 0,
    })),
  };
}

function formatSummary(result, generatedAt, inventoryPath, environment) {
  const lines = [
    `# Access Review Report`,
    '',
    `- Kind: ${REPORT_KIND}`,
    `- Generated: ${generatedAt}`,
    `- Inventory: ${inventoryPath}`,
    `- Environment: ${environment}`,
    `- Verdict: **${result.verdict}**`,
    '',
    '## Checks',
    '',
  ];
  for (const [name, check] of Object.entries(result.checks)) {
    lines.push(`- ${name}: ${check.ok ? 'PASS' : 'FAIL'}`);
  }
  lines.push('', '## Errors', '');
  if (result.errors.length === 0) {
    lines.push('- None');
  } else {
    for (const error of result.errors) lines.push(`- ${error}`);
  }
  lines.push('');
  return `${lines.join('\n')}`;
}

function main(argv) {
  const args = parseArgs(argv);
  const inventoryPath = args.inventory || DEFAULT_INVENTORY_PATH;
  const outPath = args.out || DEFAULT_OUT_PATH;
  const nowValue = args.now || new Date().toISOString();
  const environment = args.environment || 'all';
  const nowDate = parseDate(nowValue);
  if (!nowDate) {
    console.error(`Invalid --now value: ${nowValue}`);
    return 2;
  }
  let raw;
  try {
    raw = fs.readFileSync(inventoryPath, 'utf8');
  } catch (error) {
    console.error(`Cannot read inventory ${inventoryPath}: ${error.message}`);
    return 2;
  }
  let inventory;
  try {
    inventory = JSON.parse(raw);
  } catch (error) {
    console.error(`Invalid JSON in ${inventoryPath}: ${error.message}`);
    return 2;
  }
  const result = evaluateAccessReview({
    inventory,
    now: nowDate,
    environment,
  });
  const report = {
    kind: REPORT_KIND,
    generatedAt: nowDate.toISOString(),
    inventory: inventoryPath,
    environment,
    ...result,
  };
  try {
    const outDir = path.dirname(outPath);
    if (outDir && outDir !== '.') fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
    fs.writeFileSync(
      outPath.replace(/\.json$/i, '') + '.md',
      formatSummary(result, nowDate.toISOString(), inventoryPath, environment)
    );
  } catch (error) {
    console.error(`Cannot write report ${outPath}: ${error.message}`);
    return 2;
  }
  console.log(
    `Access review ${result.verdict} (${result.errors.length} error(s))`
  );
  return result.verdict === 'PASS' ? 0 : 1;
}

const isDirectRun = (() => {
  if (!process.argv[1]) return false;
  return (
    path.resolve(process.argv[1]) ===
    path.resolve(
      new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
    )
  );
})();

if (isDirectRun) {
  process.exitCode = main(process.argv.slice(2));
}
