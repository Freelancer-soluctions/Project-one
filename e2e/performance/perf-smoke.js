import http from 'k6/http';
import { check } from 'k6';

/**
 * Perf smoke de Stage 8 (change `ci-stage8-load-test-gate`): carga mínima
 * (1 VU, 10 s) contra staging antes del load test gate. Si falla, el load
 * test gate se salta y el agregador falla (no se promueve el deploy).
 */
const baseUrl = __ENV.STAGING_URL;
const loadPath = __ENV.AUTOSCALING_LOAD_PATH || __ENV.LOAD_PATH;

if (!baseUrl) throw new Error('STAGING_URL es obligatorio');
if (!loadPath) throw new Error('LOAD_PATH es obligatorio');

export const options = {
  tags: {
    digest: __ENV.RUN_DIGEST || 'unknown',
    commit: __ENV.RUN_COMMIT || 'unknown',
    runner: __ENV.RUN_RUNNER || 'unknown',
    date: __ENV.RUN_DATE || new Date().toISOString(),
  },
  vus: 1,
  duration: '10s',
  thresholds: {
    http_req_failed: ['rate<0.05'],
  },
};

export default function () {
  const res = http.get(`${baseUrl}${loadPath}`);
  check(res, { 'status < 500': (r) => r.status < 500 });
}
