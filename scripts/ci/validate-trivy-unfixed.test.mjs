// scripts/ci/validate-trivy-unfixed.test.mjs
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  BLOCKING_SEVERITIES,
  UNFIXED_STATUSES,
  collectUnfixedFindings,
  indexActiveExceptions,
  unsuppressed,
} from './validate-trivy-unfixed.mjs';

const SCRIPT = resolve('scripts/ci/validate-trivy-unfixed.mjs');
const TODAY = '2026-12-02';

const report = (
  vulnerabilities,
  target = 'node:22-alpine (alpine 3.24.4)'
) => ({
  SchemaVersion: 2,
  ArtifactName: 'node:22-alpine',
  Results: [
    { Target: target, Class: 'os-pkgs', Vulnerabilities: vulnerabilities },
  ],
});

const vuln = (overrides = {}) => ({
  VulnerabilityID: 'CVE-2026-0001',
  PkgName: 'libssl3',
  InstalledVersion: '3.3.2-r0',
  Severity: 'CRITICAL',
  Status: 'will_not_fix',
  ...overrides,
});

const exception = (overrides = {}) => ({
  id: 'EXC-2026-001',
  tool: 'trivy',
  finding: 'CVE-2026-0001',
  scope: 'apps/server/Dockerfile',
  reason: 'sin fix upstream; mitigación en WAF',
  owner: 'devops-team',
  created: '2026-11-15',
  expires: '2027-02-10',
  ticket: 'https://github.com/Freelancer-soluctions/Project-one/issues/1',
  ...overrides,
});

describe('collectUnfixedFindings', () => {
  it('detecta CRITICAL/HIGH en will_not_fix, fix_deferred y end_of_life', () => {
    const { findings } = collectUnfixedFindings(
      report([
        vuln({ VulnerabilityID: 'CVE-1', Status: 'will_not_fix' }),
        vuln({
          VulnerabilityID: 'CVE-2',
          Status: 'fix_deferred',
          Severity: 'HIGH',
        }),
        vuln({ VulnerabilityID: 'CVE-3', Status: 'end_of_life' }),
      ])
    );
    expect(findings.map((f) => f.id)).toEqual(['CVE-1', 'CVE-2', 'CVE-3']);
    expect(findings[0]).toMatchObject({
      severity: 'CRITICAL',
      status: 'will_not_fix',
      packageName: 'libssl3',
      target: 'node:22-alpine (alpine 3.24.4)',
    });
  });

  it('ignora status fixed/affected (los cubre el gate bloqueante)', () => {
    const { findings } = collectUnfixedFindings(
      report([
        vuln({ VulnerabilityID: 'CVE-1', Status: 'fixed' }),
        vuln({ VulnerabilityID: 'CVE-2', Status: 'affected' }),
      ])
    );
    expect(findings).toHaveLength(0);
  });

  it('ignora severidades no bloqueantes', () => {
    const { findings } = collectUnfixedFindings(
      report([
        vuln({ VulnerabilityID: 'CVE-1', Severity: 'MEDIUM' }),
        vuln({ VulnerabilityID: 'CVE-2', Severity: 'LOW' }),
        vuln({ VulnerabilityID: 'CVE-3', Severity: 'UNKNOWN' }),
      ])
    );
    expect(findings).toHaveLength(0);
  });

  it('acepta el status en cualquier capitalización', () => {
    const { findings } = collectUnfixedFindings(
      report([vuln({ Status: 'WILL_NOT_FIX' })])
    );
    expect(findings).toHaveLength(1);
    expect(findings[0].status).toBe('will_not_fix');
  });

  it('acepta un reporte sin vulnerabilidades', () => {
    const { findings, errors } = collectUnfixedFindings({
      Results: [{ Target: 'x' }],
    });
    expect(findings).toHaveLength(0);
    expect(errors).toHaveLength(0);
  });

  it('falla cerrado si el reporte no tiene Results', () => {
    expect(collectUnfixedFindings({}).errors.join(' ')).toContain('Results');
    expect(collectUnfixedFindings(null).errors).toHaveLength(1);
    expect(collectUnfixedFindings([]).errors).toHaveLength(1);
  });

  it('falla cerrado si Vulnerabilities no es una lista', () => {
    const { errors } = collectUnfixedFindings({
      Results: [{ Target: 'x', Vulnerabilities: {} }],
    });
    expect(errors.join(' ')).toContain('Vulnerabilities');
  });

  it('expone los conjuntos usados (documentación ejecutable)', () => {
    expect([...UNFIXED_STATUSES].sort()).toEqual([
      'end_of_life',
      'fix_deferred',
      'will_not_fix',
    ]);
    expect([...BLOCKING_SEVERITIES].sort()).toEqual(['CRITICAL', 'HIGH']);
  });
});

describe('indexActiveExceptions', () => {
  it('indexa excepciones de trivy no vencidas por finding', () => {
    const { active, errors } = indexActiveExceptions(
      { exceptions: [exception()] },
      TODAY
    );
    expect(errors).toHaveLength(0);
    expect(active.get('CVE-2026-0001')).toBeDefined();
  });

  it('no indexa excepciones vencidas', () => {
    const { active, errors } = indexActiveExceptions(
      {
        exceptions: [
          exception({ created: '2026-09-01', expires: '2026-11-30' }),
        ],
      },
      TODAY
    );
    expect(errors).toHaveLength(0);
    expect(active.size).toBe(0);
  });

  it('ignora excepciones de otras herramientas', () => {
    const { active } = indexActiveExceptions(
      { exceptions: [exception({ tool: 'hadolint' })] },
      TODAY
    );
    expect(active.size).toBe(0);
  });

  it('acepta una lista vacía', () => {
    expect(indexActiveExceptions({ exceptions: [] }, TODAY)).toEqual({
      active: new Map(),
      errors: [],
    });
  });

  it('falla cerrado con YAML sin `exceptions` o con forma inesperada', () => {
    expect(indexActiveExceptions({}, TODAY).errors.join(' ')).toContain(
      'exceptions'
    );
    expect(indexActiveExceptions(null, TODAY).errors).toHaveLength(1);
    expect(indexActiveExceptions([], TODAY).errors).toHaveLength(1);
  });

  it('falla cerrado si una entrada no tiene tool/finding o su expires es inválida', () => {
    const { errors } = indexActiveExceptions(
      {
        exceptions: [
          { expires: '2027-01-01' },
          exception({ finding: '', id: 'EXC-2' }),
          exception({ expires: '31/12/2026', id: 'EXC-3' }),
        ],
      },
      TODAY
    );
    expect(errors).toHaveLength(3);
  });

  it('rechaza una fecha de referencia inválida', () => {
    expect(
      indexActiveExceptions({ exceptions: [] }, 'hoy').errors
    ).toHaveLength(1);
  });
});

describe('unsuppressed', () => {
  it('quita los hallazgos cubiertos por excepción activa', () => {
    const findings = [
      { id: 'CVE-1', severity: 'CRITICAL', status: 'will_not_fix' },
      { id: 'CVE-2', severity: 'HIGH', status: 'end_of_life' },
    ];
    const active = new Map([['CVE-1', exception()]]);
    expect(unsuppressed(findings, active).map((f) => f.id)).toEqual(['CVE-2']);
  });
});

describe('CLI (fail-closed)', () => {
  const run = (args) =>
    execFileSync(process.execPath, [SCRIPT, ...args], {
      encoding: 'utf8',
      stdio: 'pipe',
    });

  const withTempFiles = (files, callback) => {
    const dir = mkdtempSync(join(tmpdir(), 'trivy-unfixed-'));
    try {
      const paths = {};
      for (const [name, content] of Object.entries(files)) {
        paths[name] = join(dir, name);
        writeFileSync(paths[name], content);
      }
      return callback(paths, dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  const yamlFor = (entries) =>
    `exceptions:\n${entries
      .map(
        (e) =>
          `  - id: ${e.id}\n    tool: ${e.tool}\n    finding: ${e.finding}\n    scope: ${e.scope}\n` +
          `    reason: ${e.reason}\n    owner: ${e.owner}\n    created: '${e.created}'\n` +
          `    expires: '${e.expires}'\n    ticket: ${e.ticket}\n`
      )
      .join('')}`;

  it('exit 0 cuando el grupo sin-fix está vacío', () => {
    withTempFiles(
      {
        'trivy.json': JSON.stringify(report([vuln({ Status: 'fixed' })])),
        'exceptions.yml': 'exceptions: []\n',
      },
      (paths) => {
        expect(run([paths['trivy.json'], paths['exceptions.yml']])).toContain(
          'Sin hallazgos'
        );
      }
    );
  });

  it('exit 1 con un hallazgo sin excepción', () => {
    withTempFiles(
      {
        'trivy.json': JSON.stringify(report([vuln()])),
        'exceptions.yml': 'exceptions: []\n',
      },
      (paths) => {
        expect(() =>
          run([paths['trivy.json'], paths['exceptions.yml']])
        ).toThrow();
      }
    );
  });

  it('exit 0 cuando el hallazgo está cubierto por una excepción activa', () => {
    withTempFiles(
      {
        'trivy.json': JSON.stringify(report([vuln()])),
        'exceptions.yml': yamlFor([exception({ expires: '2099-12-31' })]),
      },
      (paths) => {
        expect(run([paths['trivy.json'], paths['exceptions.yml']])).toContain(
          'Sin hallazgos'
        );
      }
    );
  });

  it('exit 1 si el reporte no existe o no es JSON', () => {
    withTempFiles({ 'exceptions.yml': 'exceptions: []\n' }, (paths, dir) => {
      expect(() =>
        run([join(dir, 'missing.json'), paths['exceptions.yml']])
      ).toThrow();
    });
    withTempFiles(
      { 'trivy.json': '{ nope', 'exceptions.yml': 'exceptions: []\n' },
      (paths) => {
        expect(() =>
          run([paths['trivy.json'], paths['exceptions.yml']])
        ).toThrow();
      }
    );
  });

  it('exit 1 si las excepciones no existen o no son YAML', () => {
    withTempFiles(
      { 'trivy.json': JSON.stringify(report([vuln()])) },
      (paths, dir) => {
        expect(() =>
          run([paths['trivy.json'], join(dir, 'missing.yml')])
        ).toThrow();
      }
    );
    withTempFiles(
      {
        'trivy.json': JSON.stringify(report([vuln()])),
        'exceptions.yml': 'exceptions: [\n',
      },
      (paths) => {
        expect(() =>
          run([paths['trivy.json'], paths['exceptions.yml']])
        ).toThrow();
      }
    );
  });

  it('exit 1 sin argumentos', () => {
    expect(() => run([])).toThrow();
  });

  it('lee las excepciones reales del repo con un reporte vacío', () => {
    withTempFiles(
      { 'trivy.json': JSON.stringify({ Results: [] }) },
      (paths) => {
        const out = execFileSync(
          process.execPath,
          [SCRIPT, paths['trivy.json']],
          {
            encoding: 'utf8',
            stdio: 'pipe',
          }
        );
        expect(out).toContain('Sin hallazgos');
      }
    );
  });
});
