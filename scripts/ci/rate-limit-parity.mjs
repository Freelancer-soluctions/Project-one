#!/usr/bin/env node

// ============================================================================
// rate-limit-parity.mjs — precondición de paridad de config de rate-limit
// staging vs producción (change `ci-stage7-api-security-testing`).
// ============================================================================
// Compara SOLO los limiters auth-specific (loginLimiter, refreshTokenLimiter,
// changePasswordLimiter, forgotPasswordLimiter); ignora RATE_LIMIT_GLOBAL_MAX /
// RATE_LIMIT_GLOBAL_WINDOW_MS (van después de verifyToken y no aplican a
// requests sin JWT). Fail-closed si falta config, JSON inválido o difieren.
//
// Entrada: STAGING_RATE_LIMIT_CONFIG y PROD_RATE_LIMIT_CONFIG (JSON).
// ============================================================================

import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const AUTH_LIMITER_KEYS = [
  'loginLimiter',
  'refreshTokenLimiter',
  'changePasswordLimiter',
  'forgotPasswordLimiter',
];

export function parseRateLimitConfig(raw, label = 'config') {
  if (typeof raw !== 'string' || raw.trim() === '') {
    throw new Error(`${label} ausente (fail-closed)`);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error(
      `${label} JSON inválido: ${error instanceof Error ? error.message : String(error)}`
    );
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${label} debe ser un objeto JSON`);
  }
  return parsed;
}

export function normalizeAuthLimiters(config, label = 'config') {
  const normalized = {};
  for (const key of AUTH_LIMITER_KEYS) {
    const limiter = config?.[key];
    if (!limiter || typeof limiter !== 'object') {
      throw new Error(`${label} sin limiter auth-specific: ${key}`);
    }
    const { windowMs, max, skipSuccessfulRequests } = limiter;
    if (
      !Number.isFinite(windowMs) ||
      windowMs <= 0 ||
      !Number.isFinite(max) ||
      max <= 0
    ) {
      throw new Error(`${label}.${key} inválido (windowMs/max)`);
    }
    normalized[key] = {
      windowMs,
      max,
      skipSuccessfulRequests: Boolean(skipSuccessfulRequests),
    };
  }
  return normalized;
}

/**
 * @param {{stagingRaw?: string, prodRaw?: string}} input
 * @returns {{ok: boolean, errors: string[], differences: string[], config?: object}}
 */
export function compareRateLimitParity({ stagingRaw, prodRaw }) {
  try {
    const stagingConfig = parseRateLimitConfig(
      stagingRaw,
      'STAGING_RATE_LIMIT_CONFIG'
    );
    const prodConfig = parseRateLimitConfig(prodRaw, 'PROD_RATE_LIMIT_CONFIG');
    const staging = normalizeAuthLimiters(stagingConfig, 'staging');
    const prod = normalizeAuthLimiters(prodConfig, 'prod');
    const differences = [];
    for (const key of AUTH_LIMITER_KEYS) {
      for (const field of ['windowMs', 'max', 'skipSuccessfulRequests']) {
        if (staging[key][field] !== prod[key][field]) {
          differences.push(
            `${key}.${field}: staging=${String(staging[key][field])} prod=${String(prod[key][field])}`
          );
        }
      }
    }
    if (differences.length > 0) {
      return {
        ok: false,
        errors: [
          'config de rate-limit auth-specific difiere entre staging y producción (fail-closed)',
        ],
        differences,
      };
    }
    return { ok: true, errors: [], differences: [], config: staging };
  } catch (error) {
    return {
      ok: false,
      errors: [error instanceof Error ? error.message : String(error)],
      differences: [],
    };
  }
}

function main() {
  const result = compareRateLimitParity({
    stagingRaw: process.env.STAGING_RATE_LIMIT_CONFIG,
    prodRaw: process.env.PROD_RATE_LIMIT_CONFIG,
  });
  if (!result.ok) {
    console.error('❌ Rate-limit config parity (fail-closed):');
    for (const error of result.errors) console.error(`   ${error}`);
    for (const difference of result.differences) {
      console.error(`   - ${difference}`);
    }
    process.exit(1);
  }
  console.log(
    `✅ Rate-limit config parity OK (${AUTH_LIMITER_KEYS.join(', ')})`
  );
  process.exit(0);
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}
