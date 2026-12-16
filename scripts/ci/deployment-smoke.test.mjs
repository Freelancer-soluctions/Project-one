import { describe, expect, it, vi } from 'vitest';
import {
  certificateEndDate,
  checkCanary,
  checkCertificate,
  checkDigest,
  checkMigrateStatus,
  checkStatus,
  evaluateDeploymentSmoke,
  httpGet,
  runMigrateStatusTask,
} from './deployment-smoke.mjs';

const DIGEST = `sha256:${'a'.repeat(64)}`;
const NOW = new Date('2026-12-12T00:00:00Z');

function response(status, body = '') {
  return { status, text: async () => body };
}

describe('httpGet', () => {
  it('devuelve ok en 200 y el body', async () => {
    const fetchImpl = vi.fn(async () => response(200, '{"status":"ok"}'));
    await expect(
      httpGet({ fetchImpl, url: 'https://x/health' })
    ).resolves.toEqual({
      ok: true,
      status: 200,
      body: '{"status":"ok"}',
    });
  });

  it('no lanza con error de red o 503', async () => {
    expect(
      await httpGet({ fetchImpl: vi.fn(async () => response(503)), url: 'u' })
    ).toMatchObject({ ok: false, status: 503 });
    const failing = await httpGet({
      fetchImpl: vi.fn(async () => {
        throw new Error('ECONNREFUSED');
      }),
      url: 'u',
    });
    expect(failing).toMatchObject({
      ok: false,
      status: 0,
      error: 'ECONNREFUSED',
    });
  });
});

describe('checkStatus', () => {
  it('solo 200 pasa', () => {
    expect(checkStatus({ name: 'health', status: 200 }).ok).toBe(true);
    expect(checkStatus({ name: 'ready', status: 503 }).ok).toBe(false);
  });
});

describe('checkCertificate', () => {
  it('pasa con >= 7 días restantes', () => {
    expect(
      checkCertificate({ name: 'x', endDate: '2026-12-30T00:00:00Z', now: NOW })
        .ok
    ).toBe(true);
  });

  it('falla con menos de 7 días o expirado', () => {
    expect(
      checkCertificate({ name: 'x', endDate: '2026-12-15T00:00:00Z', now: NOW })
        .ok
    ).toBe(false);
    expect(
      checkCertificate({ name: 'x', endDate: '2026-12-11T00:00:00Z', now: NOW })
        .ok
    ).toBe(false);
  });

  it('falla con fecha inválida (TLS roto)', () => {
    const result = checkCertificate({ name: 'x', endDate: 'nope', now: NOW });
    expect(result.ok).toBe(false);
    expect(result.detail).toContain('inválida');
  });

  it('parsea el formato real de openssl (notAfter=… GMT)', () => {
    expect(
      checkCertificate({
        name: 'x',
        endDate: 'Dec 30 00:00:00 2026 GMT',
        now: NOW,
      }).ok
    ).toBe(true);
  });
});

describe('checkDigest', () => {
  it('pasa si coincide y falla si difiere o falta', () => {
    expect(
      checkDigest({ expectedDigest: DIGEST, deployedDigest: DIGEST }).ok
    ).toBe(true);
    const mismatch = checkDigest({
      expectedDigest: DIGEST,
      deployedDigest: `sha256:${'b'.repeat(64)}`,
    });
    expect(mismatch.ok).toBe(false);
    expect(mismatch.detail).toContain('MISMATCH');
    expect(
      checkDigest({ expectedDigest: DIGEST, deployedDigest: undefined }).ok
    ).toBe(false);
  });
});

describe('checkMigrateStatus', () => {
  it('solo exit 0 pasa', () => {
    expect(checkMigrateStatus({ exitCode: 0 }).ok).toBe(true);
    expect(checkMigrateStatus({ exitCode: 1 }).ok).toBe(false);
  });
});

describe('checkCanary', () => {
  it('off por defecto (skip ok)', () => {
    expect(checkCanary({ enabled: false })).toMatchObject({
      ok: true,
      skipped: true,
    });
  });

  it('falla sin muestra y evalúa el umbral', () => {
    expect(checkCanary({ enabled: true }).ok).toBe(false);
    expect(checkCanary({ enabled: true, requests: 100, errors: 0 }).ok).toBe(
      true
    );
    expect(checkCanary({ enabled: true, requests: 100, errors: 5 }).ok).toBe(
      false
    );
  });
});

describe('evaluateDeploymentSmoke', () => {
  it('agrega fallos y pasa solo con todos ok', () => {
    expect(
      evaluateDeploymentSmoke({ checks: [{ name: 'a', ok: true }] }).passed
    ).toBe(true);
    const result = evaluateDeploymentSmoke({
      checks: [
        { name: 'health', ok: false, detail: 'health -> 503' },
        { name: 'tls', ok: true },
      ],
    });
    expect(result.passed).toBe(false);
    expect(result.failed).toEqual(['health: health -> 503']);
  });
});

describe('certificateEndDate', () => {
  it('consulta openssl con SNI y devuelve la fecha', () => {
    const runCommand = vi
      .fn()
      .mockReturnValueOnce('PEM')
      .mockReturnValueOnce('notAfter=Dec 30 00:00:00 2026 GMT');
    expect(
      certificateEndDate({ hostname: 'ecs.example.com', runCommand })
    ).toContain('notAfter');
    expect(runCommand.mock.calls[0][1]).toContain('-servername');
    expect(runCommand.mock.calls[0][1]).toContain('ecs.example.com:443');
    expect(runCommand.mock.calls[0][1]).toContain('-verify_return_error');
    expect(runCommand.mock.calls[0][1]).toContain('-verify_hostname');
    expect(runCommand.mock.calls[1][2]).toEqual({ input: 'PEM' });
  });
});

describe('runMigrateStatusTask', () => {
  function fakeAws({ arn = `arn:task/1`, exitCodes = [0] } = {}) {
    return vi.fn((cmd, args) => {
      if (args.includes('run-task')) return `${arn}\n`;
      if (args.includes('tasks-stopped')) return '';
      return JSON.stringify(exitCodes);
    });
  }

  it('lanza la task one-off, espera y devuelve el exit code', () => {
    const runCommand = fakeAws({ exitCodes: [0] });
    expect(
      runMigrateStatusTask({
        runCommand,
        cluster: 'c',
        taskDefinition: 'td',
        subnets: ['s-1'],
        securityGroups: ['sg-1'],
      })
    ).toEqual({ exitCode: 0 });
    const runTaskArgs = runCommand.mock.calls[0][1].join(' ');
    expect(runTaskArgs).toContain('prisma');
    expect(runTaskArgs).toContain('migrate');
    expect(runTaskArgs).toContain('status');
    // La red es la del servicio, sin forzar DISABLED (paridad con C3).
    expect(runTaskArgs).toContain('"assignPublicIp":"DISABLED"');
  });

  it('hereda assignPublicIp del servicio cuando viene ENABLED', () => {
    const runCommand = fakeAws({ exitCodes: [0] });
    runMigrateStatusTask({
      runCommand,
      cluster: 'c',
      taskDefinition: 'td',
      subnets: ['s-1'],
      securityGroups: ['sg-1'],
      assignPublicIp: 'ENABLED',
    });
    expect(runCommand.mock.calls[0][1].join(' ')).toContain(
      '"assignPublicIp":"ENABLED"'
    );
  });

  it('falla si run-task no devuelve ARN', () => {
    expect(() =>
      runMigrateStatusTask({
        runCommand: fakeAws({ arn: '' }),
        cluster: 'c',
        taskDefinition: 'td',
        subnets: [],
        securityGroups: [],
      })
    ).toThrow('ARN');
  });

  it('falla si la task no arrancó (sin exitCode)', () => {
    expect(() =>
      runMigrateStatusTask({
        runCommand: fakeAws({ exitCodes: [null] }),
        cluster: 'c',
        taskDefinition: 'td',
        subnets: [],
        securityGroups: [],
      })
    ).toThrow('exitCode');
  });
});
