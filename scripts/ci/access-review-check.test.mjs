import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_INVENTORY_PATH,
  MAX_DAYS,
  REPORT_KIND,
  REQUIRED_INVENTORY_SECTIONS,
  REQUIRED_SCOPE_CATEGORIES,
  evaluateAccessReview,
} from './access-review-check.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const SCRIPT = path.join(ROOT, 'scripts', 'ci', 'access-review-check.mjs');
const INVENTORY_PATH = path.join(ROOT, DEFAULT_INVENTORY_PATH);
const NOW = new Date('2026-12-20T12:00:00Z');

function loadInventory() {
  return JSON.parse(fs.readFileSync(INVENTORY_PATH, 'utf8'));
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

describe('access review inventory (task 1.2)', () => {
  it('ships an inventory with service accounts and OIDC roles (owner/purpose/permissions)', () => {
    const inventory = loadInventory();
    for (const section of REQUIRED_INVENTORY_SECTIONS) {
      expect(Array.isArray(inventory[section])).toBe(true);
      expect(inventory[section].length).toBeGreaterThan(0);
      for (const entry of inventory[section]) {
        expect(typeof entry.id).toBe('string');
        expect(entry.id.length).toBeGreaterThan(0);
        expect(typeof entry.owner).toBe('string');
        expect(entry.owner.length).toBeGreaterThan(0);
        expect(typeof entry.purpose).toBe('string');
        expect(entry.purpose.length).toBeGreaterThan(0);
        expect(Array.isArray(entry.permissions)).toBe(true);
        expect(entry.permissions.length).toBeGreaterThan(0);
        expect(['privileged', 'standard']).toContain(entry.tier);
      }
    }
  });

  it('defines all required scope categories (task 1.1)', () => {
    const inventory = loadInventory();
    const categories = inventory.scope.map((entry) => entry.category);
    for (const category of REQUIRED_SCOPE_CATEGORIES) {
      expect(categories).toContain(category);
    }
  });

  it('defines the policy frequency in the inventory (task 1.3)', () => {
    const inventory = loadInventory();
    expect(inventory.policy.privilegedMaxDays).toBeLessThanOrEqual(
      MAX_DAYS.privileged
    );
    expect(inventory.policy.standardMaxDays).toBeLessThanOrEqual(
      MAX_DAYS.standard
    );
    expect(inventory.policy.privilegedMaxDays).toBe(90);
    expect(inventory.policy.standardMaxDays).toBe(365);
  });

  it('passes with the shipped inventory (task 1.4)', () => {
    const result = evaluateAccessReview({
      inventory: loadInventory(),
      now: NOW,
    });
    expect(result.verdict).toBe('PASS');
    expect(result.errors).toEqual([]);
    expect(result.inventoryCounts.serviceAccounts).toBeGreaterThan(0);
    expect(result.inventoryCounts.oidcRoles).toBeGreaterThan(0);
    expect(result.checks.frequency.ok).toBe(true);
  });

  it('records dated evidence for production and staging (tasks 1.4, 2.3)', () => {
    const inventory = loadInventory();
    const environments = inventory.reviews.map((review) => review.environment);
    expect(environments).toContain('production');
    expect(environments).toContain('staging');
    for (const review of inventory.reviews) {
      expect(Number.isNaN(Date.parse(review.completedAt))).toBe(false);
      expect(typeof review.reviewer).toBe('string');
      expect(Array.isArray(review.changesApplied)).toBe(true);
    }
    for (const environment of ['production', 'staging']) {
      const result = evaluateAccessReview({
        inventory,
        now: NOW,
        environment,
      });
      expect(result.verdict).toBe('PASS');
    }
  });
});

describe('scope and inventory validation', () => {
  it('fails when a scope category is missing', () => {
    const inventory = clone(loadInventory());
    inventory.scope = inventory.scope.filter(
      (entry) => entry.category !== 'rulesetBypass'
    );
    const result = evaluateAccessReview({ inventory, now: NOW });
    expect(result.verdict).toBe('FAIL');
    expect(result.checks.scope.ok).toBe(false);
    expect(result.errors.join(' ')).toMatch(/rulesetBypass/);
  });

  it('fails when scope is not an array', () => {
    const inventory = clone(loadInventory());
    inventory.scope = {};
    const result = evaluateAccessReview({ inventory, now: NOW });
    expect(result.verdict).toBe('FAIL');
    expect(result.checks.scope.ok).toBe(false);
  });

  it('fails when a scope entry has no description', () => {
    const inventory = clone(loadInventory());
    inventory.scope[0].description = '';
    const result = evaluateAccessReview({ inventory, now: NOW });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toMatch(/description/);
  });

  it('fails when an inventory entry has no owner, purpose, or permissions', () => {
    for (const [field, value] of [
      ['owner', ''],
      ['purpose', undefined],
      ['permissions', []],
    ]) {
      const inventory = clone(loadInventory());
      inventory.serviceAccounts[0][field] = value;
      const result = evaluateAccessReview({ inventory, now: NOW });
      expect(result.verdict).toBe('FAIL');
      expect(result.checks.inventory.ok).toBe(false);
      expect(result.errors.join(' ')).toMatch(
        new RegExp(`github-actions-ci-bot.*(owner|purpose|permissions)`)
      );
    }
  });

  it('fails when an entry has an invalid tier', () => {
    const inventory = clone(loadInventory());
    inventory.oidcRoles[0].tier = 'admin';
    const result = evaluateAccessReview({ inventory, now: NOW });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toMatch(/tier/);
  });

  it('fails when service accounts or OIDC roles are empty', () => {
    for (const section of REQUIRED_INVENTORY_SECTIONS) {
      const inventory = clone(loadInventory());
      inventory[section] = [];
      const result = evaluateAccessReview({ inventory, now: NOW });
      expect(result.verdict).toBe('FAIL');
      expect(result.errors.join(' ')).toContain(section);
    }
  });

  it('fails when inventory is not an object', () => {
    for (const inventory of [null, [], 'x']) {
      const result = evaluateAccessReview({ inventory, now: NOW });
      expect(result.verdict).toBe('FAIL');
    }
  });
});

describe('policy frequency (task 1.3)', () => {
  it('fails when the privileged cadence is over 90 days', () => {
    const inventory = clone(loadInventory());
    inventory.policy.privilegedMaxDays = 91;
    const result = evaluateAccessReview({ inventory, now: NOW });
    expect(result.verdict).toBe('FAIL');
    expect(result.checks.policy.ok).toBe(false);
    expect(result.errors.join(' ')).toMatch(/privilegedMaxDays/);
  });

  it('fails when the standard cadence is over 365 days', () => {
    const inventory = clone(loadInventory());
    inventory.policy.standardMaxDays = 366;
    const result = evaluateAccessReview({ inventory, now: NOW });
    expect(result.verdict).toBe('FAIL');
    expect(result.checks.policy.ok).toBe(false);
    expect(result.errors.join(' ')).toMatch(/standardMaxDays/);
  });

  it('fails when policy is missing or non-positive', () => {
    for (const policy of [
      undefined,
      { privilegedMaxDays: 0, standardMaxDays: 365 },
    ]) {
      const inventory = clone(loadInventory());
      inventory.policy = policy;
      const result = evaluateAccessReview({ inventory, now: NOW });
      expect(result.verdict).toBe('FAIL');
      expect(result.checks.policy.ok).toBe(false);
    }
  });

  it('fails when the privileged review is older than 90 days', () => {
    const inventory = clone(loadInventory());
    inventory.reviews[1].completedAt = '2026-09-01T00:00:00Z';
    const result = evaluateAccessReview({
      inventory,
      now: new Date('2026-12-20T12:00:00Z'),
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.checks.frequency.ok).toBe(false);
    expect(result.errors.join(' ')).toMatch(/privileged/);
  });

  it('fails when the standard review is older than 365 days', () => {
    const inventory = clone(loadInventory());
    inventory.reviews[0].completedAt = '2023-01-01T00:00:00Z';
    inventory.reviews[1].completedAt = '2023-01-01T00:00:00Z';
    const result = evaluateAccessReview({ inventory, now: NOW });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toMatch(/standard/);
  });

  it('fails when no review covers a tier', () => {
    const inventory = clone(loadInventory());
    for (const review of inventory.reviews) review.covers = ['standard'];
    const result = evaluateAccessReview({ inventory, now: NOW });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toMatch(/privileged/);
  });

  it('accepts a review exactly at the limit', () => {
    const inventory = clone(loadInventory());
    inventory.reviews = [
      {
        ...inventory.reviews[1],
        completedAt: '2026-09-21T12:00:00Z',
        covers: ['privileged', 'standard'],
      },
    ];
    const result = evaluateAccessReview({ inventory, now: NOW });
    expect(result.verdict).toBe('PASS');
  });
});

describe('dated evidence', () => {
  it('fails when reviews are missing or empty', () => {
    for (const reviews of [undefined, []]) {
      const inventory = clone(loadInventory());
      inventory.reviews = reviews;
      const result = evaluateAccessReview({ inventory, now: NOW });
      expect(result.verdict).toBe('FAIL');
      expect(result.checks.evidence.ok).toBe(false);
    }
  });

  it('fails when evidence has no valid date, reviewer, environment, or changesApplied', () => {
    const cases = [
      [(review) => (review.completedAt = 'not-a-date'), /completedAt/],
      [(review) => (review.completedAt = ''), /completedAt/],
      [(review) => (review.reviewer = ''), /reviewer/],
      [(review) => (review.environment = 'dev'), /environment/],
      [(review) => (review.covers = []), /cover/],
      [(review) => delete review.changesApplied, /changesApplied/],
      [(review) => (review.changesApplied = ['']), /changesApplied/],
    ];
    for (const [mutate, expected] of cases) {
      const inventory = clone(loadInventory());
      mutate(inventory.reviews[0]);
      const result = evaluateAccessReview({ inventory, now: NOW });
      expect(result.verdict).toBe('FAIL');
      expect(result.checks.evidence.ok).toBe(false);
      expect(result.errors.join(' ')).toMatch(expected);
    }
  });

  it('fails when a review is dated in the future', () => {
    const inventory = clone(loadInventory());
    inventory.reviews[0].completedAt = '2027-01-01T00:00:00Z';
    const result = evaluateAccessReview({ inventory, now: NOW });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toMatch(/future/);
  });

  it('summarizes reviews in the report', () => {
    const result = evaluateAccessReview({
      inventory: loadInventory(),
      now: NOW,
    });
    expect(result.reviews).toHaveLength(2);
    expect(result.reviews[0]).toMatchObject({
      id: 'AR-2026-12-staging',
      environment: 'staging',
      reviewer: 'security-lead',
      changesApplied: 1,
    });
  });
});

describe('staging validation (task 2.3)', () => {
  it('passes when staging has a completed review', () => {
    const result = evaluateAccessReview({
      inventory: loadInventory(),
      now: NOW,
      environment: 'staging',
    });
    expect(result.verdict).toBe('PASS');
    expect(result.checks.environment.ok).toBe(true);
  });

  it('fails when staging has no completed review', () => {
    const inventory = clone(loadInventory());
    inventory.reviews = inventory.reviews.filter(
      (review) => review.environment !== 'staging'
    );
    const result = evaluateAccessReview({
      inventory,
      now: NOW,
      environment: 'staging',
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.checks.environment.ok).toBe(false);
    expect(result.errors.join(' ')).toMatch(/staging/);
  });

  it('fails on an unknown environment', () => {
    const result = evaluateAccessReview({
      inventory: loadInventory(),
      now: NOW,
      environment: 'dev',
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.checks.environment.ok).toBe(false);
  });

  it('passes environment all', () => {
    const result = evaluateAccessReview({
      inventory: loadInventory(),
      now: NOW,
      environment: 'all',
    });
    expect(result.verdict).toBe('PASS');
    expect(result.checks.environment.ok).toBe(true);
  });
});

describe('CLI', () => {
  function runCli(args) {
    return spawnSync(process.execPath, [SCRIPT, ...args], {
      cwd: ROOT,
      encoding: 'utf8',
    });
  }

  it('writes a PASS report and markdown summary', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'access-review-'));
    const out = path.join(dir, 'report.json');
    const result = runCli([
      '--now',
      '2026-12-20T12:00:00Z',
      '--environment',
      'staging',
      '--out',
      out,
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/PASS/);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.environment).toBe('staging');
    const markdown = fs.readFileSync(out.replace(/\.json$/, '.md'), 'utf8');
    expect(markdown).toMatch(/Access Review Report/);
    expect(markdown).toMatch(/PASS/);
  });

  it('exits 1 on FAIL with a modified inventory', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'access-review-'));
    const inventory = clone(loadInventory());
    inventory.scope = [];
    const inventoryPath = path.join(dir, 'inventory.json');
    fs.writeFileSync(inventoryPath, JSON.stringify(inventory));
    const out = path.join(dir, 'report.json');
    const result = runCli([
      '--inventory',
      inventoryPath,
      '--now',
      '2026-12-20T12:00:00Z',
      '--out',
      out,
    ]);
    expect(result.status).toBe(1);
    expect(result.stdout).toMatch(/FAIL/);
    expect(JSON.parse(fs.readFileSync(out, 'utf8')).verdict).toBe('FAIL');
  });

  it('exits 2 on invalid --now, missing inventory, or invalid JSON', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'access-review-'));
    expect(runCli(['--now', 'bad']).status).toBe(2);
    expect(runCli(['--inventory', path.join(dir, 'missing.json')]).status).toBe(
      2
    );
    const badPath = path.join(dir, 'bad.json');
    fs.writeFileSync(badPath, '{not json');
    expect(runCli(['--inventory', badPath]).status).toBe(2);
  });
});

describe('documentation wiring', () => {
  it('documents the policy and the pipeline box marks the change as existing', () => {
    const policy = fs.readFileSync(
      path.join(ROOT, 'docs', 'security', 'access-review-policy.md'),
      'utf8'
    );
    expect(policy).toMatch(/privileged/i);
    expect(policy).toMatch(/90 (days|días)/);
    expect(policy).toMatch(/365 (days|días)/);
    expect(policy).toMatch(/service accounts/i);
    expect(policy).toMatch(/OIDC roles/i);
    expect(policy).toMatch(/emergency accounts/i);
    const pipeline = fs.readFileSync(
      path.join(ROOT, 'docs', 'ci-cd', 'ci-cd-pipeline-empresarial.md'),
      'utf8'
    );
    expect(pipeline).toMatch(
      /cd-stage11-access-review \[BLOCKING\] \(exists\)/
    );
  });
});
