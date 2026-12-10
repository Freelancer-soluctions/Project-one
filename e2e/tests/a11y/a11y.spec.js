import fs from 'node:fs';
import path from 'node:path';
import { test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { LoginPage } from '../page-objects/LoginPage.js';

/**
 * Gate de accesibilidad — WCAG 2.1 AA con `@axe-core/playwright` (change
 * `ci-a11y-gate`).
 *
 * Tags verificadas (D1): `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`. WCAG 2.2
 * NO se automatiza aquí (axe solo trae `target-size`, deshabilitada por
 * defecto): sus criterios se validan manualmente en Stage 7.
 *
 * El test NO decide el veredicto: escribe las violaciones por página y
 * `scripts/ci/a11y-baseline.mjs` aplica el baseline-ratchet (D2/D3).
 */
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const REPORT_DIR = path.resolve(
  process.env.A11Y_REPORT_DIR || 'a11y-reports/violations'
);
const EXCLUSIONS_FILE = path.resolve(
  process.env.A11Y_EXCLUSIONS || 'a11y-exclusions.json'
);

/** Páginas públicas del build + home autenticada si hay fixture de auth. */
function targets() {
  const pages = [
    { slug: 'signIn', url: '/signIn', auth: false },
    { slug: 'signUp', url: '/signUp', auth: false },
  ];
  // La fixture de auth compartida con `ci-security-functional` todavía no
  // existe; se activa por env cuando esté disponible y, mientras tanto, las
  // páginas autenticadas quedan documentadas como cobertura pendiente.
  if (process.env.A11Y_AUTH_EMAIL && process.env.A11Y_AUTH_PASSWORD) {
    pages.push({ slug: 'home', url: '/home', auth: true });
  }
  return pages;
}

/**
 * Exclusiones documentadas: cada regla deshabilitada exige `id`, `reason`,
 * `owner` y `expires` (YYYY-MM-DD). Una exclusión expirada se re-habilita y se
 * avisa; no puede renovarse sola.
 */
function activeExclusionRuleIds() {
  if (!fs.existsSync(EXCLUSIONS_FILE)) return [];
  const parsed = JSON.parse(fs.readFileSync(EXCLUSIONS_FILE, 'utf8'));
  const rules = Array.isArray(parsed.rules) ? parsed.rules : [];
  const today = new Date().toISOString().slice(0, 10);
  const active = [];
  for (const rule of rules) {
    if (!rule.id || !rule.reason || !rule.owner || !rule.expires) {
      throw new Error(
        `Exclusión a11y inválida (${EXCLUSIONS_FILE}): id, reason, owner y expires son obligatorios: ${JSON.stringify(rule)}`
      );
    }
    if (rule.expires < today) {
      console.log(
        `::warning::exclusión a11y expirada para "${rule.id}" (${rule.expires}) — la regla vuelve a evaluarse`
      );
      continue;
    }
    active.push(rule.id);
  }
  return active;
}

async function login(page) {
  const loginPage = new LoginPage(page);
  await loginPage.goto();
  await loginPage.login(
    process.env.A11Y_AUTH_EMAIL,
    process.env.A11Y_AUTH_PASSWORD
  );
  await page.waitForURL(/.*home/);
}

test.describe('WCAG 2.1 AA — axe-core sobre el frontend construido', () => {
  test.beforeAll(() => {
    fs.rmSync(REPORT_DIR, { recursive: true, force: true });
    fs.mkdirSync(REPORT_DIR, { recursive: true });
  });

  for (const target of targets()) {
    test(`${target.slug} (${target.url})`, async ({ page }, testInfo) => {
      if (target.auth) await login(page);
      await page.goto(target.url);
      await page.waitForLoadState('networkidle');

      const builder = new AxeBuilder({ page }).withTags(TAGS);
      const disabledRules = activeExclusionRuleIds();
      if (disabledRules.length) builder.disableRules(disabledRules);

      const results = await builder.analyze();
      const report = {
        url: target.url,
        tags: TAGS,
        disabledRules,
        violations: results.violations,
      };

      fs.writeFileSync(
        path.join(REPORT_DIR, `${target.slug}.json`),
        `${JSON.stringify(report, null, 2)}\n`
      );
      await testInfo.attach('axe-violations', {
        body: JSON.stringify(report, null, 2),
        contentType: 'application/json',
      });
    });
  }
});
