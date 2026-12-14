import { describe, expect, it } from 'vitest';
import {
  commitTouchesIac,
  evaluateIacPlanScan,
  matchesRequired,
  normalizeCheckRuns,
  REQUIRED_CHECKS,
} from './iac-plan-scan-verify.mjs';

function greenRuns() {
  return REQUIRED_CHECKS.map((name) => ({
    name,
    status: 'completed',
    conclusion: 'success',
  }));
}

describe('matchesRequired', () => {
  it('acepta coincidencia exacta y prefijo con sufijo', () => {
    expect(matchesRequired(REQUIRED_CHECKS[0])).toBe(true);
    expect(matchesRequired(`${REQUIRED_CHECKS[0]} (retry)`)).toBe(true);
    expect(matchesRequired('Terraform: Something else')).toBe(false);
    expect(matchesRequired(undefined)).toBe(false);
  });
});

describe('commitTouchesIac', () => {
  it('detecta cambios de infraestructura y workflow/config de Terraform', () => {
    expect(commitTouchesIac(['infrastructure/envs/staging/main.tf'])).toBe(
      true
    );
    expect(commitTouchesIac(['.github/workflows/terraform.yml'])).toBe(true);
    expect(commitTouchesIac(['.config/.checkov.yml'])).toBe(true);
    expect(commitTouchesIac(['apps/server/src/app.ts'])).toBe(false);
  });

  it('sin lista es fail-closed (asume IaC)', () => {
    expect(commitTouchesIac(undefined)).toBe(true);
  });
});

describe('evaluateIacPlanScan', () => {
  it('pasa con ambos checks verdes', () => {
    expect(evaluateIacPlanScan({ checkRuns: greenRuns() })).toEqual({
      ok: true,
      pending: false,
      missing: [],
      failed: [],
    });
  });

  it('sin cambios de IaC no exige checks (skip explícito)', () => {
    expect(
      evaluateIacPlanScan({
        checkRuns: [],
        changedFiles: ['apps/server/src/app.ts'],
      })
    ).toMatchObject({ ok: true, skipped: true, reason: 'no-iac-change' });
  });

  it('con cambios de IaC sí exige checks', () => {
    const result = evaluateIacPlanScan({
      checkRuns: [],
      changedFiles: ['infrastructure/modules/ecs/main.tf'],
    });
    expect(result.ok).toBe(false);
    expect(result.skipped).toBeUndefined();
  });

  it('tolera renombres del sufijo del job', () => {
    const runs = [
      {
        name: 'Terraform: Static (fmt + validate + Checkov HCL) v2',
        status: 'completed',
        conclusion: 'success',
      },
      {
        name: 'Terraform: Plan + plan-scan (staging, retry)',
        status: 'completed',
        conclusion: 'success',
      },
    ];
    expect(evaluateIacPlanScan({ checkRuns: runs }).ok).toBe(true);
  });

  it('falla fail-closed si falta el scan (sin ejecución)', () => {
    const result = evaluateIacPlanScan({ checkRuns: [] });
    expect(result.ok).toBe(false);
    expect(result.missing).toEqual(REQUIRED_CHECKS);
    expect(result.pending).toBe(true);
  });

  it('falla si un check terminó sin success', () => {
    const runs = greenRuns();
    runs[1] = {
      name: REQUIRED_CHECKS[1],
      status: 'completed',
      conclusion: 'failure',
    };
    const result = evaluateIacPlanScan({ checkRuns: runs });
    expect(result.ok).toBe(false);
    expect(result.failed).toEqual([`${REQUIRED_CHECKS[1]}: completed/failure`]);
  });

  it('marca pendiente (no fallido) un check en progreso', () => {
    const runs = greenRuns();
    runs[0] = {
      name: REQUIRED_CHECKS[0],
      status: 'in_progress',
      conclusion: null,
    };
    const result = evaluateIacPlanScan({ checkRuns: runs });
    expect(result.ok).toBe(false);
    expect(result.pending).toBe(true);
    expect(result.failed).toEqual([]);
  });

  it('un fallo gana sobre lo pendiente (no se reintenta)', () => {
    const result = evaluateIacPlanScan({
      checkRuns: [
        {
          name: REQUIRED_CHECKS[1],
          status: 'completed',
          conclusion: 'failure',
        },
      ],
    });
    expect(result.ok).toBe(false);
    expect(result.pending).toBe(false);
    expect(result.failed).toEqual([`${REQUIRED_CHECKS[1]}: completed/failure`]);
  });
});

describe('normalizeCheckRuns', () => {
  it('acepta payload de la API y array directo', () => {
    expect(normalizeCheckRuns({ check_runs: [1] })).toEqual([1]);
    expect(normalizeCheckRuns([1])).toEqual([1]);
  });

  it('falla si no hay check_runs', () => {
    expect(() => normalizeCheckRuns({})).toThrow('check_runs');
  });
});
