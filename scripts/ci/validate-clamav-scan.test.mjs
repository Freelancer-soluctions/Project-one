// scripts/ci/validate-clamav-scan.test.mjs
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  SCAN_ROOT,
  indexActiveExceptions,
  parseClamscanReport,
  unsuppressed,
} from './validate-clamav-scan.mjs';

const SCRIPT = resolve('scripts/ci/validate-clamav-scan.mjs');
const TODAY = '2026-12-02';

// Salida real medida con ClamAV 1.5.5 (`clamscan -r --infected --no-summary`).
const REAL_FOUND_LINE =
  '/scan/usr/local/lib/node_modules/x/eicar.txt: Eicar-Test-Signature FOUND';

const exception = (overrides = {}) => ({
  id: 'EXC-2026-001',
  tool: 'clamav',
  finding: 'Eicar-Test-Signature',
  scope: 'imagen apps/server',
  reason: 'falso positivo verificado',
  owner: 'devops-team',
  created: '2026-11-15',
  expires: '2027-02-10',
  ticket: 'https://github.com/Freelancer-soluctions/Project-one/issues/1',
  ...overrides,
});

describe('parseClamscanReport', () => {
  it('parsea la línea real de clamscan y quita el prefijo /scan', () => {
    const { detections, errors } = parseClamscanReport(`${REAL_FOUND_LINE}\n`);
    expect(errors).toHaveLength(0);
    expect(detections).toEqual([
      {
        signature: 'Eicar-Test-Signature',
        path: 'usr/local/lib/node_modules/x/eicar.txt',
      },
    ]);
  });

  it('acepta un reporte vacío (imagen limpia)', () => {
    expect(parseClamscanReport('')).toEqual({ detections: [], errors: [] });
    expect(parseClamscanReport('\n\n  \n')).toEqual({
      detections: [],
      errors: [],
    });
  });

  it('parsea varias detecciones y rutas con ":"', () => {
    const { detections, errors } = parseClamscanReport(
      [
        '/scan/app/weird:name.txt: Win.Trojan.Agent-1 FOUND',
        '/scan/app/bin/x: Unix.Malware.B-2 FOUND',
      ].join('\n')
    );
    expect(errors).toHaveLength(0);
    expect(detections.map((d) => d.signature)).toEqual([
      'Win.Trojan.Agent-1',
      'Unix.Malware.B-2',
    ]);
    expect(detections[0].path).toBe('app/weird:name.txt');
  });

  it('normaliza /scan a "."', () => {
    const { detections } = parseClamscanReport(
      '/scan: Eicar-Test-Signature FOUND'
    );
    expect(detections[0].path).toBe('.');
  });

  it('falla cerrado con salida inesperada', () => {
    const { errors } = parseClamscanReport(
      'LibClamAV Warning: database is old\n/scan/a.txt: Sig.One FOUND'
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('línea 1');
  });

  it('falla cerrado si no es texto', () => {
    expect(parseClamscanReport(null).errors).toHaveLength(1);
  });

  it('expone la raíz de escaneo del step de CI', () => {
    expect(SCAN_ROOT).toBe('/scan');
  });
});

describe('indexActiveExceptions', () => {
  it('indexa excepciones de clamav no vencidas por firma', () => {
    const { active, errors } = indexActiveExceptions(
      { exceptions: [exception()] },
      TODAY
    );
    expect(errors).toHaveLength(0);
    expect(active.has('Eicar-Test-Signature')).toBe(true);
  });

  it('no indexa excepciones vencidas', () => {
    const { active } = indexActiveExceptions(
      {
        exceptions: [
          exception({ created: '2026-09-01', expires: '2026-11-30' }),
        ],
      },
      TODAY
    );
    expect(active.size).toBe(0);
  });

  it('ignora excepciones de otras herramientas', () => {
    const { active } = indexActiveExceptions(
      { exceptions: [exception({ tool: 'trivy' })] },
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

  it('falla cerrado con YAML sin `exceptions` o forma inesperada', () => {
    expect(indexActiveExceptions({}, TODAY).errors.join(' ')).toContain(
      'exceptions'
    );
    expect(indexActiveExceptions(null, TODAY).errors).toHaveLength(1);
  });

  it('falla cerrado con entradas incompletas o fecha inválida', () => {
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
  it('quita las detecciones cubiertas por firma', () => {
    const detections = [
      { signature: 'Sig.One', path: 'a' },
      { signature: 'Sig.Two', path: 'b' },
    ];
    const active = new Map([['Sig.One', exception()]]);
    expect(unsuppressed(detections, active).map((d) => d.signature)).toEqual([
      'Sig.Two',
    ]);
  });
});

describe('CLI (fail-closed)', () => {
  const run = (args) =>
    execFileSync(process.execPath, [SCRIPT, ...args], {
      encoding: 'utf8',
      stdio: 'pipe',
    });

  const withTempFiles = (files, callback) => {
    const dir = mkdtempSync(join(tmpdir(), 'clamav-scan-'));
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

  it('exit 0 con reporte vacío', () => {
    withTempFiles(
      { 'report.txt': '', 'exceptions.yml': 'exceptions: []\n' },
      (paths) => {
        expect(run([paths['report.txt'], paths['exceptions.yml']])).toContain(
          'Sin malware'
        );
      }
    );
  });

  it('exit 1 con detección sin excepción', () => {
    withTempFiles(
      {
        'report.txt': `${REAL_FOUND_LINE}\n`,
        'exceptions.yml': 'exceptions: []\n',
      },
      (paths) => {
        expect(() =>
          run([paths['report.txt'], paths['exceptions.yml']])
        ).toThrow();
      }
    );
  });

  it('exit 0 con la firma cubierta por una excepción activa', () => {
    withTempFiles(
      {
        'report.txt': `${REAL_FOUND_LINE}\n`,
        'exceptions.yml': yamlFor([exception({ expires: '2099-12-31' })]),
      },
      (paths) => {
        expect(run([paths['report.txt'], paths['exceptions.yml']])).toContain(
          'cubiertas por excepción'
        );
      }
    );
  });

  it('exit 1 si el reporte no existe', () => {
    withTempFiles({ 'exceptions.yml': 'exceptions: []\n' }, (paths, dir) => {
      expect(() =>
        run([join(dir, 'missing.txt'), paths['exceptions.yml']])
      ).toThrow();
    });
  });

  it('exit 1 si las excepciones no existen o no son YAML', () => {
    withTempFiles({ 'report.txt': '' }, (paths, dir) => {
      expect(() =>
        run([paths['report.txt'], join(dir, 'missing.yml')])
      ).toThrow();
    });
    withTempFiles(
      { 'report.txt': '', 'exceptions.yml': 'exceptions: [\n' },
      (paths) => {
        expect(() =>
          run([paths['report.txt'], paths['exceptions.yml']])
        ).toThrow();
      }
    );
  });

  it('exit 1 con salida inesperada de clamscan', () => {
    withTempFiles(
      {
        'report.txt': 'LibClamAV Warning: algo raro\n',
        'exceptions.yml': 'exceptions: []\n',
      },
      (paths) => {
        expect(() =>
          run([paths['report.txt'], paths['exceptions.yml']])
        ).toThrow();
      }
    );
  });

  it('lee las excepciones reales del repo con un reporte vacío', () => {
    withTempFiles({ 'report.txt': '' }, (paths) => {
      const out = execFileSync(
        process.execPath,
        [SCRIPT, paths['report.txt']],
        {
          encoding: 'utf8',
          stdio: 'pipe',
        }
      );
      expect(out).toContain('Sin malware');
    });
  });
});
