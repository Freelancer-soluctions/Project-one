import fs, { existsSync, readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MAX_DIFF_PIXELS,
  FIXED_TIME_ISO,
  KEY_PAGES,
  MASK_SELECTORS,
  STAGE4_BASELINE_DIR,
  STAGE7_BASELINE_DIR,
  THIRD_PARTY_UPLOADERS,
  evaluatePreconditions,
  maxDiffPixels,
} from '../../e2e/visual/stage7-visual-plan.mjs';

const SCRIPT = fileURLToPath(
  new URL('./stage7-visual-preconditions.mjs', import.meta.url)
);
const deploy = parse(
  readFileSync(
    new URL('../../.github/workflows/deploy.yml', import.meta.url),
    'utf8'
  )
);
const specText = readFileSync(
  new URL('../../e2e/visual/stage7-visual.spec.js', import.meta.url),
  'utf8'
);
const configText = readFileSync(
  new URL('../../e2e/playwright.stage7-visual.config.js', import.meta.url),
  'utf8'
);

describe('Stage 7 visual regression plan', () => {
  it('uses a dedicated staging baseline separate from Stage 4', () => {
    expect(STAGE7_BASELINE_DIR).toBe('e2e/visual-baseline-staging');
    expect(STAGE7_BASELINE_DIR).not.toBe(STAGE4_BASELINE_DIR);
    expect(configText).toMatch(
      /snapshotPathTemplate:\s*'\{testDir\}\/\.\.\/visual-baseline-staging\//
    );
    expect(
      existsSync(
        new URL('../../e2e/visual-baseline-staging/.gitkeep', import.meta.url)
      )
    ).toBe(true);
  });

  it('defaults maxDiffPixels to 0.2 and accepts env override', () => {
    expect(DEFAULT_MAX_DIFF_PIXELS).toBe(0.2);
    expect(maxDiffPixels({})).toBe(0.2);
    expect(maxDiffPixels({ VISUAL_MAX_DIFF_PIXELS: '0.5' })).toBe(0.5);
    expect(maxDiffPixels({ VISUAL_MAX_DIFF_PIXELS: 'bad' })).toBe(0.2);
  });

  it('covers key pages and uses fixed clock + masks + animations disabled', () => {
    const slugs = KEY_PAGES.map((page) => page.slug);
    expect(slugs).toEqual(expect.arrayContaining(['signIn', 'signUp', 'home']));
    expect(FIXED_TIME_ISO).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(MASK_SELECTORS.length).toBeGreaterThan(0);
    expect(specText).toContain('page.clock.setFixedTime');
    expect(specText).toContain("animations: 'disabled'");
    expect(specText).toContain('mask:');
    expect(specText).toContain('toHaveScreenshot');
    expect(specText).toContain('maxDiffPixels');
  });

  it('uses no third-party capture uploader (Chromatic/Percy)', () => {
    for (const name of THIRD_PARTY_UPLOADERS) {
      expect(specText.toLowerCase()).not.toContain(name);
      expect(configText.toLowerCase()).not.toContain(name);
    }
    const packageJson = readFileSync(
      new URL('../../e2e/package.json', import.meta.url),
      'utf8'
    ).toLowerCase();
    expect(packageJson).not.toContain('chromatic');
    expect(packageJson).not.toContain('percy');
  });

  it('evaluates deterministic preconditions as advisory', () => {
    const ok = evaluatePreconditions({
      stagingUrl: 'https://staging.example.com',
      prodUrl: 'https://app.example.com',
      seedOutcome: 'success',
    });
    expect(ok.ok).toBe(true);
    expect(ok.advisory).toBe(true);

    const missing = evaluatePreconditions({
      stagingUrl: 'https://staging.example.com',
      prodUrl: 'https://staging.example.com',
      seedOutcome: 'failure',
    });
    expect(missing.ok).toBe(false);
    expect(missing.advisory).toBe(true);
    expect(missing.errors.join(' ')).toContain('PROD_URL');
    expect(missing.errors.join(' ')).toContain('seed');
  });

  it('CLI writes the preconditions report and stays non-blocking (exit 0)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'visual-pre-'));
    const out = path.join(dir, 'preconditions.json');
    execFileSync(process.execPath, [SCRIPT, '--out', out], {
      env: {
        ...process.env,
        STAGING_URL: 'https://staging.example.com',
        PROD_URL: 'https://app.example.com',
        SEED_OUTCOME: 'success',
      },
      stdio: 'pipe',
    });
    const report = JSON.parse(readFileSync(out, 'utf8'));
    expect(report).toMatchObject({
      version: 1,
      kind: 'stage7-visual-preconditions',
      advisory: true,
      ok: true,
    });
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('Stage 7 visual regression workflow wiring', () => {
  const job = deploy.jobs['quality-visual-regression'];
  const jobText = JSON.stringify(job);
  const workflowText = JSON.stringify(deploy);

  it('runs as a single job after stage7-testing-complete, no matrix', () => {
    expect(job).toBeTruthy();
    expect(job.needs).toContain('stage7-testing-complete');
    expect(job.strategy?.matrix).toBeUndefined();
    expect(job.if).toContain('always()');
  });

  it('uses the pinned Playwright container as single renderer', () => {
    expect(job['runs-on']).toBe('ubuntu-24.04');
    expect(job.container?.image).toBe(
      'mcr.microsoft.com/playwright:v1.65.1-noble'
    );
    expect(jobText).toContain('playwright.stage7-visual.config.js');
    expect(jobText).toContain('visual-baseline-staging');
    expect(jobText).toContain('continue-on-error');
    expect(jobText).toContain('stage7-visual-preconditions.mjs');
  });

  it('is advisory (non-blocking) and reports in the job summary', () => {
    const visualStep = job.steps.find((step) =>
      String(step.run ?? '').includes('playwright.stage7-visual.config.js')
    );
    expect(visualStep['continue-on-error']).toBe(true);
    expect(jobText).toContain('GITHUB_STEP_SUMMARY');
    expect(jobText).toContain('ADVISORY');
    expect(jobText).toContain('evidence-visual-regression-staging-');
    expect(jobText).toContain('STAGING_DATABASE_URL');
    expect(jobText).toContain('prisma-seed');
  });

  it('is a member of stage7-quality-complete with quality-a11y-audit', () => {
    const aggregator = deploy.jobs['stage7-quality-complete'];
    expect(aggregator.needs).toEqual(
      expect.arrayContaining([
        'quality-a11y-audit',
        'quality-visual-regression',
      ])
    );
    expect(workflowText).toContain('stage7-quality-complete');
    expect(deploy.jobs['stage7-complete'].needs).toContain(
      'stage7-quality-complete'
    );
  });

  it('only one stage7 visual baseline directory exists and no parallel Stage 7 visual spec', () => {
    const visualDir = new URL('../../e2e/visual', import.meta.url);
    const files = readdirSync(visualDir);
    expect(files.filter((name) => name.endsWith('.spec.js'))).toEqual([
      'stage7-visual.spec.js',
    ]);
  });
});
