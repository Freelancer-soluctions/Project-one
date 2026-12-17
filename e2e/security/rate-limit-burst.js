// ============================================================================
// rate-limit-burst.js — k6 burst test on sensitive auth endpoints (Stage 7).
// Change `ci-stage7-api-security-testing`.
// ============================================================================
// Motor: k6 con métrica propia Counter (`rate_limit_429`) y Threshold
// `count>=1`. NO usa la métrica estándar de fallo HTTP (k6 no garantiza que
// 429 cuente como fallo). Cuenta/IP aislada: cuenta dedicada vía
// `RATE_LIMIT_TEST_EMAIL` y runner efímero (el job corre al final del stage,
// tras authz).
// ============================================================================

/* global __ENV */
import http from 'k6/http';
import { Counter } from 'k6/metrics';

const rateLimit429 = new Counter('rate_limit_429');
const BASE_URL = (__ENV.BASE_URL || __ENV.STAGING_URL || '').replace(
  /\/+$/,
  ''
);
const EMAIL = __ENV.RATE_LIMIT_TEST_EMAIL || '';
const BURST = Number(__ENV.BURST_REQUESTS || '10');

export const options = {
  scenarios: {
    burst: {
      executor: 'shared-iterations',
      vus: 1,
      iterations: BURST,
      maxDuration: '30s',
    },
  },
  thresholds: {
    rate_limit_429: ['count>=1'],
  },
};

export default function () {
  const url = `${BASE_URL}/api/v1/auth/login`;
  const payload = JSON.stringify({ email: EMAIL, password: 'wrong-password' }); // gitleaks:allow
  const params = { headers: { 'Content-Type': 'application/json' } };
  const res = http.post(url, payload, params);
  if (res.status === 429) {
    rateLimit429.add(1);
  }
}
