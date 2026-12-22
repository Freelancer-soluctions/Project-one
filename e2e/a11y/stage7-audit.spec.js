import fs from 'node:fs';
import path from 'node:path';
import { test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { LoginPage } from '../tests/page-objects/LoginPage.js';
import {
  ADVISORY_TAGS,
  BLOCKING_TAGS,
  buildAuditPlan,
  buildManualChecklistReport,
  buildViolationFingerprints,
} from './audit-plan.mjs';

/**
 * Auditoría de accesibilidad de Stage 7 sobre staging con datos reales
 * (change `ci-stage7-a11y-audit`).
 *
 * Un solo job recorre todos los roles y páginas clave. El test no decide el
 * veredicto: escribe las violaciones bloqueantes WCAG 2.1 AA por página y
 * `scripts/ci/a11y-baseline.mjs` aplica el MISMO baseline-ratchet de Stage 4
 * (`e2e/a11y-baseline.json`). WCAG 2.2 AA y el checklist manual se escriben en
 * un directorio advisory separado: se reportan pero no bloquean.
 */
const REPORT_ROOT = path.resolve(
  process.env.A11Y_STAGE7_REPORT_DIR || 'a11y-reports/stage7'
);
const VIOLATIONS_DIR = path.join(REPORT_ROOT, 'violations');
const ADVISORY_DIR = path.join(REPORT_ROOT, 'advisory');

const plan = buildAuditPlan(process.env);
const manualChecklist = buildManualChecklistReport();
const accountByRole = new Map(
  plan.accounts.map((account) => [account.role, account])
);

function writeJson(filePath, body) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(body, null, 2)}\n`);
}

async function loginAs(page, account) {
  const loginPage = new LoginPage(page);
  await loginPage.goto();
  await loginPage.login(account.email, account.password);
  await page.waitForURL(/.*\/home/);
}

test.describe('Stage 7 accessibility audit (staging, all roles)', () => {
  test.beforeAll(() => {
    fs.rmSync(REPORT_ROOT, { recursive: true, force: true });
    fs.mkdirSync(VIOLATIONS_DIR, { recursive: true });
    fs.mkdirSync(ADVISORY_DIR, { recursive: true });
    writeJson(
      path.join(REPORT_ROOT, 'manual-checklist-2.2-aa.json'),
      manualChecklist
    );
  });

  for (const target of plan.targets) {
    test(`${target.role} ${target.slug} (${target.path})`, async ({
      page,
    }, testInfo) => {
      if (target.auth) await loginAs(page, accountByRole.get(target.role));
      await page.goto(target.path);
      await page.waitForLoadState('networkidle');

      const blocking = await new AxeBuilder({ page })
        .withTags(BLOCKING_TAGS)
        .analyze();
      const advisory = await new AxeBuilder({ page })
        .withTags(ADVISORY_TAGS)
        .analyze();

      const blockingReport = {
        url: target.path,
        role: target.role,
        tags: BLOCKING_TAGS,
        violations: blocking.violations,
        violationFingerprints: buildViolationFingerprints(
          target.path,
          blocking.violations
        ),
      };
      const advisoryReport = {
        url: target.path,
        role: target.role,
        tags: ADVISORY_TAGS,
        blocking: false,
        violations: advisory.violations,
        violationFingerprints: buildViolationFingerprints(
          target.path,
          advisory.violations
        ),
      };

      writeJson(path.join(VIOLATIONS_DIR, `${target.id}.json`), blockingReport);
      writeJson(path.join(ADVISORY_DIR, `${target.id}.json`), advisoryReport);

      await testInfo.attach('a11y-blocking-report', {
        body: JSON.stringify(blockingReport, null, 2),
        contentType: 'application/json',
      });
      await testInfo.attach('a11y-advisory-wcag22aa', {
        body: JSON.stringify(advisoryReport, null, 2),
        contentType: 'application/json',
      });
      await testInfo.attach('a11y-manual-checklist-2.2-aa', {
        body: JSON.stringify(manualChecklist, null, 2),
        contentType: 'application/json',
      });
    });
  }
});
