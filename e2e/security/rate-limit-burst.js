// ============================================================================
// Forma de la ráfaga (caja): "límite + margen" durante POCOS segundos y desde
// una SOLA fuente (una sola IP/cuenta). NO request flooding (AWS lo prohíbe).
// El límite se toma de UNA fuente: env var RATE_LIMIT (config del servidor,
// misma que adjust-global-rate-limit). Margen por RATE_LIMIT_MARGIN.
// Motor: k6 con métrica propia Counter (`rate_limit_429`) y Threshold
// `count>=1`. NO usa la métrica estándar de fallo HTTP (k6 no garantiza que
// 429 cuente como fallo). Cuenta/IP aislada: cuenta dedicada vía
// `RATE_LIMIT_TEST_EMAIL` y runner efímero (el job corre al final del stage,
// tras authz).
// ============================================================================

import http from 'k6/http';
import { Counter } from 'k6/metrics';

const rateLimit429 = new Counter('rate_limit_429');
const BASE_URL = (__ENV.BASE_URL || __ENV.STAGING_URL || '').replace(
  /\/+$/,
  ''
);
const EMAIL = __ENV.RATE_LIMIT_TEST_EMAIL || '';
// RATE_LIMIT viene de una sola fuente: `scripts/ci/rate-limit-parity.mjs`
// (loginLimiter.max de staging validado contra producción). No hardcodear.
const RATE_LIMIT = Number(__ENV.RATE_LIMIT || '10');
const MARGIN = Number(__ENV.RATE_LIMIT_MARGIN || '2');
const BURST_RATE = RATE_LIMIT + MARGIN;

/** Duración de la ráfaga en segundos, acotada a <= 10 s (nunca flooding). */
function parseDurationSeconds(raw) {
  const match = String(raw || '')
    .trim()
    .match(/^(\d+(?:\.\d+)?)(ms|s|m)?$/);
  if (!match) return 5;
  const value = Number(match[1]);
  const unit = match[2] || 's';
  if (unit === 'ms') return value / 1000;
  if (unit === 'm') return value * 60;
  return value;
}

const DURATION_SECONDS = Math.min(
  Math.max(parseDurationSeconds(__ENV.BURST_DURATION || '5s'), 1),
  10
);
const DURATION = `${DURATION_SECONDS}s`;

export const options = {
  scenarios: {
    burst: {
      executor: 'constant-arrival-rate',
      rate: BURST_RATE,
      timeUnit: '1s',
      duration: DURATION,
      preAllocatedVUs: Math.max(1, Math.ceil(BURST_RATE / 2)),
      maxVUs: Math.max(2, BURST_RATE),
    },
  },
  thresholds: {
    rate_limit_429: ['count>=1'],
  },
};

export default function () {
  const endpoints = [
    '/api/v1/auth/signin',
    '/api/v1/auth/verify-otp',
    '/api/v1/auth/forgot-password',
    '/api/v1/auth/change-password',
  ];
  for (const ep of endpoints) {
    const url = `${BASE_URL}${ep}`;
    const payload = JSON.stringify({
      email: EMAIL,
      password: 'wrong-password', // gitleaks:allow
    });
    const params = { headers: { 'Content-Type': 'application/json' } };
    const res = http.post(url, payload, params);
    if (res.status === 429) {
      rateLimit429.add(1);
    }
  }
}
