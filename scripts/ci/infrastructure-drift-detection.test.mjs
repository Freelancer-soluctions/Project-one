import { describe, expect, it } from 'vitest';
import {
  buildDriftReport,
  evaluateDrift,
  parseResourceChanges,
} from './infrastructure-drift-detection.mjs';

const plan = {
  resource_changes: [
    { address: 'aws_s3_bucket.new', change: { actions: ['create'] } },
    { address: 'aws_security_group.sg', change: { actions: ['update'] } },
    { address: 'aws_iam_role.old', change: { actions: ['delete'] } },
    { address: 'aws_ecs_service.api', change: { actions: ['no-op'] } },
    { change: { actions: ['create'] } },
  ],
};

describe('parseResourceChanges', () => {
  it('clasifica create/update/delete e ignora no-op', () => {
    expect(parseResourceChanges(plan)).toEqual({
      added: ['aws_s3_bucket.new'],
      modified: ['aws_security_group.sg'],
      deleted: ['aws_iam_role.old'],
    });
  });

  it('lee resource_drift (un plan -refresh-only deja resource_changes vacío)', () => {
    expect(
      parseResourceChanges({
        resource_changes: [],
        resource_drift: [
          { address: 'aws_db_instance.main', change: { actions: ['update'] } },
          { address: 'aws_s3_bucket.new', change: { actions: ['create'] } },
        ],
      })
    ).toEqual({
      added: ['aws_s3_bucket.new'],
      modified: ['aws_db_instance.main'],
      deleted: [],
    });
  });

  it('no duplica un address presente en las dos listas', () => {
    expect(
      parseResourceChanges({
        resource_drift: [{ address: 'a.b', change: { actions: ['update'] } }],
        resource_changes: [{ address: 'a.b', change: { actions: ['create'] } }],
      })
    ).toEqual({ added: [], modified: ['a.b'], deleted: [] });
  });

  it('tolera planes vacíos o sin resource_changes', () => {
    expect(parseResourceChanges({})).toEqual({
      added: [],
      modified: [],
      deleted: [],
    });
    expect(parseResourceChanges(null)).toEqual({
      added: [],
      modified: [],
      deleted: [],
    });
  });
});

describe('evaluateDrift', () => {
  it('exit 0 = limpio', () => {
    expect(evaluateDrift({ exitCode: 0 })).toMatchObject({
      ok: true,
      status: 'clean',
    });
  });

  it('exit 1 = error, siempre falla', () => {
    expect(evaluateDrift({ exitCode: 1 }).ok).toBe(false);
  });

  it('exit 2 bloquea por defecto y permite alert/override', () => {
    expect(evaluateDrift({ exitCode: 2 }).ok).toBe(false);
    expect(evaluateDrift({ exitCode: 2, driftMode: 'alert' })).toMatchObject({
      ok: true,
      status: 'drift',
    });
    expect(evaluateDrift({ exitCode: 2, override: true })).toMatchObject({
      ok: true,
      status: 'override',
    });
  });

  it('exit code inesperado falla', () => {
    expect(evaluateDrift({ exitCode: 9 }).ok).toBe(false);
  });
});

describe('buildDriftReport', () => {
  it('incluye cambios y total', () => {
    const report = buildDriftReport({ exitCode: 2, plan });
    expect(report.passed).toBe(false);
    expect(report.total).toBe(3);
    expect(report.changes.added).toHaveLength(1);
  });

  it('override deja pasar con auditoría', () => {
    const report = buildDriftReport({ exitCode: 2, plan, override: true });
    expect(report.passed).toBe(true);
    expect(report.status).toBe('override');
  });
});
