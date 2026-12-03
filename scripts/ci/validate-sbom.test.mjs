// scripts/ci/validate-sbom.test.mjs
import { describe, it, expect } from 'vitest';
import { validateSbom, extractToolEntries } from './validate-sbom.mjs';
import { execFileSync } from 'node:child_process';
import { writeFileSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';

const SCRIPT = resolve('scripts/ci/validate-sbom.mjs');

describe('validate-sbom (CISA 2026 minimum elements)', () => {
  const validSbom = {
    bomFormat: 'CycloneDX',
    specVersion: '1.6',
    serialNumber: 'urn:uuid:12345678-1234-1234-1234-123456789abc',
    version: 1,
    metadata: {
      timestamp: '2026-12-01T00:00:00Z',
      tools: [{ vendor: 'anchore', name: 'syft', version: '1.0.0' }],
    },
    components: [
      {
        type: 'library',
        name: 'express',
        version: '4.18.2',
        purl: 'pkg:npm/express@4.18.2',
      },
    ],
  };

  it('accepts a valid SBOM with all CISA 2026 minimum elements', () => {
    const result = validateSbom(validSbom);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('accepts metadata.tools as an object with components (CycloneDX >= 1.5, Trivy)', () => {
    const sbom = {
      ...validSbom,
      metadata: {
        ...validSbom.metadata,
        tools: {
          components: [
            { type: 'application', name: 'trivy', version: '0.77.0' },
          ],
        },
      },
    };
    const result = validateSbom(sbom);
    expect(result.valid).toBe(true);
  });

  it('extracts tool entries from both CycloneDX tools shapes', () => {
    expect(extractToolEntries([{ name: 'syft' }])).toEqual([{ name: 'syft' }]);
    expect(extractToolEntries({ components: [{ name: 'trivy' }] })).toEqual([
      { name: 'trivy' },
    ]);
    expect(extractToolEntries('not-a-tool-list')).toBeNull();
    expect(extractToolEntries(undefined)).toBeNull();
  });

  it('accepts non-dependency components (type application/container) without version or purl', () => {
    const sbom = {
      ...validSbom,
      components: [
        { type: 'application', name: 'package-lock.json' },
        ...validSbom.components,
      ],
    };
    const result = validateSbom(sbom);
    expect(result.valid).toBe(true);
  });

  it('still requires name on non-dependency components', () => {
    const sbom = {
      ...validSbom,
      components: [{ type: 'application' }, ...validSbom.components],
    };
    const result = validateSbom(sbom);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Component 0 missing required field: name');
  });

  it('rejects SBOM without serialNumber', () => {
    const sbom = { ...validSbom, serialNumber: undefined };
    const result = validateSbom(sbom);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Missing required field: serialNumber');
  });

  it('rejects SBOM with empty serialNumber', () => {
    const sbom = { ...validSbom, serialNumber: '' };
    const result = validateSbom(sbom);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Missing required field: serialNumber');
  });

  it('rejects SBOM without version', () => {
    const sbom = { ...validSbom, version: undefined };
    const result = validateSbom(sbom);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Missing required field: version');
  });

  it('rejects SBOM with empty version', () => {
    const sbom = { ...validSbom, version: '' };
    const result = validateSbom(sbom);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Missing required field: version');
  });

  it('rejects SBOM without components', () => {
    const sbom = { ...validSbom, components: undefined };
    const result = validateSbom(sbom);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Missing required field: components');
  });

  it('rejects SBOM with empty components array', () => {
    const sbom = { ...validSbom, components: [] };
    const result = validateSbom(sbom);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('components array must not be empty');
  });

  it('rejects library component without purl', () => {
    const sbom = {
      ...validSbom,
      components: [{ type: 'library', name: 'express', version: '4.18.2' }],
    };
    const result = validateSbom(sbom);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Component 0 missing required field: purl');
  });

  it('rejects component without type (treated as dependency) and without purl', () => {
    const sbom = {
      ...validSbom,
      components: [{ name: 'express', version: '4.18.2' }],
    };
    const result = validateSbom(sbom);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Component 0 missing required field: purl');
  });

  it('rejects component without name', () => {
    const sbom = {
      ...validSbom,
      components: [
        { type: 'library', version: '4.18.2', purl: 'pkg:npm/express@4.18.2' },
      ],
    };
    const result = validateSbom(sbom);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Component 0 missing required field: name');
  });

  it('rejects component without version', () => {
    const sbom = {
      ...validSbom,
      components: [
        { type: 'library', name: 'express', purl: 'pkg:npm/express@4.18.2' },
      ],
    };
    const result = validateSbom(sbom);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain(
      'Component 0 missing required field: version'
    );
  });

  it('rejects component with empty version', () => {
    const sbom = {
      ...validSbom,
      components: [
        {
          type: 'library',
          name: 'express',
          version: '',
          purl: 'pkg:npm/express@4.18.2',
        },
      ],
    };
    const result = validateSbom(sbom);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain(
      'Component 0 missing required field: version'
    );
  });

  it('rejects SBOM without metadata.tools', () => {
    const sbom = {
      ...validSbom,
      metadata: { timestamp: '2026-12-01T00:00:00Z' },
    };
    const result = validateSbom(sbom);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Missing required field: metadata.tools');
  });

  it('rejects SBOM with empty metadata.tools.components (object shape)', () => {
    const sbom = {
      ...validSbom,
      metadata: {
        timestamp: '2026-12-01T00:00:00Z',
        tools: { components: [] },
      },
    };
    const result = validateSbom(sbom);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Missing required field: metadata.tools');
  });

  it('rejects SBOM without metadata.timestamp', () => {
    const sbom = { ...validSbom, metadata: { tools: [{ name: 'syft' }] } };
    const result = validateSbom(sbom);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain(
      'Missing required field: metadata.timestamp'
    );
  });

  it('rejects SBOM with metadata.tools without generator name', () => {
    const sbom = {
      ...validSbom,
      metadata: { timestamp: '2026-12-01T00:00:00Z', tools: [{ vendor: 'x' }] },
    };
    const result = validateSbom(sbom);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain(
      'Missing required field: metadata.tools[].name (generator name)'
    );
  });

  it('rejects SBOM with metadata.tools object without generator name', () => {
    const sbom = {
      ...validSbom,
      metadata: {
        timestamp: '2026-12-01T00:00:00Z',
        tools: { components: [{ vendor: 'x' }] },
      },
    };
    const result = validateSbom(sbom);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain(
      'Missing required field: metadata.tools[].name (generator name)'
    );
  });

  it('rejects SBOM with missing metadata entirely', () => {
    const sbom = { ...validSbom, metadata: undefined };
    const result = validateSbom(sbom);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Missing required field: metadata');
  });

  it('rejects null input (fail-closed)', () => {
    const result = validateSbom(null);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('SBOM is null or undefined');
  });

  it('rejects undefined input (fail-closed)', () => {
    const result = validateSbom(undefined);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('SBOM is null or undefined');
  });

  it('rejects non-object input (fail-closed)', () => {
    const result = validateSbom('not an object');
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('SBOM is not a valid object');
  });

  it('reports multiple errors at once', () => {
    const sbom = { components: [] };
    const result = validateSbom(sbom);
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(1);
  });

  it('fails closed when SBOM file does not exist (main entry point)', () => {
    let exitCode = 0;
    let stderr = '';
    try {
      execFileSync('node', [SCRIPT, '/tmp/nonexistent-sbom-12345.json'], {
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    } catch (err) {
      exitCode = err.status;
      stderr = err.stderr || '';
    }
    expect(exitCode).toBe(1);
    expect(stderr).toContain('Failed to read SBOM file');
  });

  it('fails closed when SBOM file contains invalid JSON (main entry point)', () => {
    const badPath = join(process.cwd(), 'tmp-bad-sbom.json');
    writeFileSync(badPath, '{ not valid json !!!');
    let exitCode = 0;
    let stderr = '';
    try {
      execFileSync('node', [SCRIPT, badPath], {
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    } catch (err) {
      exitCode = err.status;
      stderr = err.stderr || '';
    } finally {
      try {
        unlinkSync(badPath);
      } catch {
        /* ignore */
      }
    }
    expect(exitCode).toBe(1);
    expect(stderr).toContain('Failed to parse SBOM JSON');
  });
});
