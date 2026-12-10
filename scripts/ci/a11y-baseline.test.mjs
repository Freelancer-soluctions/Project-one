import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import {
  BLOCKING_IMPACTS,
  MAX_NEW_MODERATE,
  compareBaseline,
  emptyBaseline,
  fingerprint,
  readReports,
} from './a11y-baseline.mjs';

const SCRIPT = fileURLToPath(new URL('./a11y-baseline.mjs', import.meta.url));

const tempDirs = [];

function tempDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'a11y-baseline-'));
  tempDirs.push(dir);
  return dir;
}

function violation(id, impact, target = '.main') {
  return {
    id,
    impact,
    help: `${id} help`,
    nodes: [{ target: [target], failureSummary: 'fix it' }],
  };
}

function report(url, violations) {
  return { url, violations };
}

function writeReport(dir, name, body) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), JSON.stringify(body, null, 2));
}

afterEach(() => {
  for (const dir of tempDirs.splice(0))
    fs.rmSync(dir, { recursive: true, force: true });
});

describe('a11y-baseline (fingerprints y lectura)', () => {
  it('fingerprint usa url + regla + selector', () => {
    expect(
      fingerprint('/signIn', { id: 'color-contrast' }, { target: ['#email'] })
    ).toBe('/signIn::color-contrast::#email');
  });

  it('readReports expande nodos y falla si un report no tiene violations', () => {
    const dir = tempDir();
    writeReport(
      dir,
      'signIn.json',
      report('/signIn', [violation('label', 'critical')])
    );
    expect(readReports(dir)).toHaveLength(1);

    writeReport(dir, 'broken.json', { url: '/signUp' });
    expect(() => readReports(dir)).toThrow(/sin array "violations"/);
  });

  it('un directorio sin reports falla en vez de reportar limpio', () => {
    expect(() => readReports(path.join(tempDir(), 'missing'))).toThrow(
      /no se pudo leer/
    );
  });
});

describe('a11y-baseline (ratchet)', () => {
  it('el baseline vacío bloquea una violación critical nueva', () => {
    const current = readReports(
      (() => {
        const dir = tempDir();
        writeReport(
          dir,
          'a.json',
          report('/home', [violation('x', 'critical')])
        );
        return dir;
      })()
    );
    const result = compareBaseline(current, emptyBaseline());
    expect(result.blocking).toHaveLength(1);
    expect(result.newViolations).toHaveLength(1);
  });

  it('una violación conocida del baseline no bloquea', () => {
    const current = readReports(
      (() => {
        const dir = tempDir();
        writeReport(
          dir,
          'a.json',
          report('/home', [violation('x', 'critical')])
        );
        return dir;
      })()
    );
    const baseline = {
      ...emptyBaseline(),
      violations: current.map((entry) => ({ fingerprint: entry.fingerprint })),
    };
    const result = compareBaseline(current, baseline);
    expect(result.blocking).toEqual([]);
    expect(result.known).toHaveLength(1);
  });

  it(`tolera hasta ${MAX_NEW_MODERATE} moderate nuevas y bloquea una más`, () => {
    const make = (count) => {
      const dir = tempDir();
      writeReport(
        dir,
        'a.json',
        report(
          '/home',
          Array.from({ length: count }, (_, index) =>
            violation(`rule-${index}`, 'moderate', `#node-${index}`)
          )
        )
      );
      return readReports(dir);
    };

    expect(
      compareBaseline(make(MAX_NEW_MODERATE), emptyBaseline()).blocking
    ).toEqual([]);
    expect(
      compareBaseline(make(MAX_NEW_MODERATE + 1), emptyBaseline()).blocking
    ).toHaveLength(MAX_NEW_MODERATE + 1);
  });

  it('minor nueva nunca bloquea', () => {
    const dir = tempDir();
    writeReport(dir, 'a.json', report('/home', [violation('x', 'minor')]));
    expect(compareBaseline(readReports(dir), emptyBaseline()).blocking).toEqual(
      []
    );
  });

  it('reporta huellas obsoletas del baseline', () => {
    const dir = tempDir();
    writeReport(dir, 'a.json', report('/home', [violation('new', 'minor')]));
    const result = compareBaseline(readReports(dir), {
      ...emptyBaseline(),
      violations: [{ fingerprint: '/home::old::#legacy' }],
    });
    expect(result.stale).toEqual(['/home::old::#legacy']);
  });

  it('los impactos bloqueantes son critical y serious', () => {
    expect(BLOCKING_IMPACTS).toEqual(['critical', 'serious']);
  });
});

describe('a11y-baseline (CLI)', () => {
  it('--update escribe un baseline reproducible y una segunda corrida pasa', () => {
    const root = tempDir();
    const reportsDir = path.join(root, 'violations');
    const baseline = path.join(root, 'a11y-baseline.json');
    writeReport(
      reportsDir,
      'signIn.json',
      report('/signIn', [
        violation('label', 'serious'),
        violation('x', 'minor'),
      ])
    );

    execFileSync(
      process.execPath,
      [
        SCRIPT,
        `--reports-dir=${reportsDir}`,
        `--baseline=${baseline}`,
        '--update',
      ],
      { stdio: 'pipe' }
    );
    const written = JSON.parse(fs.readFileSync(baseline, 'utf8'));
    expect(written.violations).toHaveLength(2);

    const output = execFileSync(
      process.execPath,
      [SCRIPT, `--reports-dir=${reportsDir}`, `--baseline=${baseline}`],
      { stdio: 'pipe', encoding: 'utf8' }
    );
    expect(output).toContain('Sin violaciones nuevas que bloqueen');
  });

  it('falla con exit 1 cuando hay una violación serious nueva', () => {
    const root = tempDir();
    const reportsDir = path.join(root, 'violations');
    const baseline = path.join(root, 'a11y-baseline.json');
    writeReport(
      reportsDir,
      'a.json',
      report('/home', [violation('x', 'serious')])
    );

    expect(() =>
      execFileSync(
        process.execPath,
        [SCRIPT, `--reports-dir=${reportsDir}`, `--baseline=${baseline}`],
        { stdio: 'pipe' }
      )
    ).toThrow(/Command failed/);
  });
});
