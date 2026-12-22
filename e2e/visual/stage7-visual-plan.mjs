/**
 * Plan de la regresión visual de Stage 7 (change `ci-stage7-visual-regression`).
 *
 * Advisory en fase 1 (calibración de `maxDiffPixels`). Baseline PROPIA de
 * staging (`e2e/visual-baseline-staging/`), separada de la baseline de Stage 4
 * (`e2e/tests/visual/visual.spec.js-snapshots/`). Precondición de datos
 * deterministas: seed idempotente (upsert), reloj fijo y regiones dinámicas
 * enmascaradas. Sin Chromatic/Percy (comparación self-hosted con Playwright
 * `toHaveScreenshot`).
 */

export const STAGE7_BASELINE_DIR = 'e2e/visual-baseline-staging';
export const STAGE4_BASELINE_DIR = 'e2e/tests/visual/visual.spec.js-snapshots';
export const DEFAULT_MAX_DIFF_PIXELS = 0.2;
export const FIXED_TIME_ISO = '2026-01-15T12:00:00.000Z';
export const MASK_SELECTORS = [
  'time',
  '[data-visual-dynamic]',
  '.animate-pulse',
];
export const THIRD_PARTY_UPLOADERS = ['chromatic', 'percy'];

export const KEY_PAGES = [
  { slug: 'signIn', path: '/signIn', auth: false },
  { slug: 'signUp', path: '/signUp', auth: false },
  { slug: 'home', path: '/home', auth: true },
];

/** Threshold de píxeles distintos (default 0.2, calibrable por env). */
export function maxDiffPixels(env = process.env) {
  const raw = env.VISUAL_MAX_DIFF_PIXELS;
  if (raw === undefined || raw === '') return DEFAULT_MAX_DIFF_PIXELS;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : DEFAULT_MAX_DIFF_PIXELS;
}

/**
 * Evalúa la precondición de datos deterministas (seed + reloj + máscaras +
 * target de staging). En fase 1 es advisory: si no se cumple, se reporta
 * ADVISORY sin fallar el job ni el agregador.
 *
 * @param {object} input
 * @param {string} [input.stagingUrl]
 * @param {string} [input.prodUrl]
 * @param {string} [input.seedOutcome] resultado del step de seed (`success`/`failure`/`skipped`)
 * @param {string} [input.fixedClock]
 * @param {string[]} [input.masks]
 * @returns {{ok: boolean, advisory: boolean, errors: string[], checks: object}}
 */
export function evaluatePreconditions({
  stagingUrl = '',
  prodUrl = '',
  seedOutcome = 'skipped',
  fixedClock = FIXED_TIME_ISO,
  masks = MASK_SELECTORS,
} = {}) {
  const errors = [];
  const checks = {
    stagingUrl: false,
    prodNotStaging: false,
    seed: false,
    fixedClock: false,
    masks: false,
  };

  if (!stagingUrl) {
    errors.push('STAGING_URL ausente (advisory)');
  } else {
    try {
      const staging = new URL(stagingUrl);
      checks.stagingUrl = true;
      if (prodUrl) {
        try {
          const prod = new URL(prodUrl);
          if (prod.origin === staging.origin) {
            errors.push('STAGING_URL coincide con PROD_URL (advisory)');
          } else {
            checks.prodNotStaging = true;
          }
        } catch {
          errors.push('PROD_URL inválida (advisory)');
        }
      } else {
        checks.prodNotStaging = true;
      }
    } catch {
      errors.push('STAGING_URL inválida (advisory)');
    }
  }

  if (seedOutcome === 'success') {
    checks.seed = true;
  } else {
    errors.push(
      `seed determinista no ejecutado (${seedOutcome}) — datos pueden no ser deterministas (advisory)`
    );
  }

  if (fixedClock && !Number.isNaN(Date.parse(fixedClock))) {
    checks.fixedClock = true;
  } else {
    errors.push('reloj fijo inválido (advisory)');
  }

  if (Array.isArray(masks) && masks.length > 0) {
    checks.masks = true;
  } else {
    errors.push('regiones dinámicas sin máscara (advisory)');
  }

  return { ok: errors.length === 0, advisory: true, errors, checks };
}
