import http from 'k6/http';
import { check } from 'k6';

/**
 * Carga de auto-scaling de Stage 8 (change `ci-stage8-autoscaling-validation`).
 *
 * constant-arrival-rate con fases: subida → sostenimiento → bajada (scale-in).
 * El endpoint objetivo viene de `AUTOSCALING_LOAD_PATH` (fail-closed si falta)
 * y la URL base de `STAGING_URL`.
 */
const path = __ENV.AUTOSCALING_LOAD_PATH;
const baseUrl = __ENV.STAGING_URL;

if (!path) {
  throw new Error('AUTOSCALING_LOAD_PATH es obligatorio');
}
if (!baseUrl) {
  throw new Error('STAGING_URL es obligatorio');
}

const targetRate = Number(__ENV.LOAD_RATE || 20);
const upSeconds = Number(__ENV.LOAD_UP_SECONDS || 60);
const holdSeconds = Number(__ENV.LOAD_HOLD_SECONDS || 120);
const downSeconds = Number(__ENV.LOAD_DOWN_SECONDS || 60);

export const options = {
  tags: {
    digest: __ENV.RUN_DIGEST || 'unknown',
    commit: __ENV.RUN_COMMIT || 'unknown',
    runner: __ENV.RUN_RUNNER || 'unknown',
    date: __ENV.RUN_DATE || new Date().toISOString(),
  },
  scenarios: {
    autoscaling: {
      executor: 'ramping-arrival-rate',
      startRate: Math.max(1, Math.round(targetRate / 2)),
      timeUnit: '1s',
      preAllocatedVUs: Number(__ENV.LOAD_VUS || 30),
      maxVUs: Number(__ENV.LOAD_MAX_VUS || 100),
      stages: [
        { target: targetRate, duration: `${upSeconds}s` },
        { target: targetRate, duration: `${holdSeconds}s` },
        { target: 1, duration: `${downSeconds}s` },
      ],
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.05'],
  },
};

export default function () {
  const res = http.get(`${baseUrl}${path}`);
  check(res, { 'status < 500': (r) => r.status < 500 });
}
