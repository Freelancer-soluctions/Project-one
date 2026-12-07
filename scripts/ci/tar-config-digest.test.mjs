// scripts/ci/tar-config-digest.test.mjs
import { describe, it, expect } from 'vitest';
import {
  findTarMember,
  normalizeConfigEntry,
  tarConfigDigest,
} from './tar-config-digest.mjs';

const CONFIG_HEX = 'a'.repeat(64);

/**
 * Construye un tar POSIX mínimo en memoria (cabeceras de 512 bytes; sin
 * checksum, que este lector no valida).
 * @param {{ name: string, content?: string, type?: number }[]} entries
 */
function makeTar(entries) {
  const blocks = [];

  for (const entry of entries) {
    const content = Buffer.from(entry.content ?? '', 'utf8');
    const header = Buffer.alloc(512);
    header.write(entry.name, 0, 100, 'utf8');
    header.write(content.length.toString(8).padStart(11, '0'), 124, 12, 'utf8');
    header[156] = Buffer.from([entry.type ?? 0x30])[0];
    header.write('ustar\0', 257, 6, 'utf8');
    blocks.push(header, content);

    const padding = (512 - (content.length % 512)) % 512;
    if (padding > 0) blocks.push(Buffer.alloc(padding));
  }

  blocks.push(Buffer.alloc(1024));
  return Buffer.concat(blocks);
}

function tarWithConfig(configValue) {
  return makeTar([
    { name: 'blobs/', type: 0x35 },
    { name: 'blobs/sha256/not-the-manifest' },
    {
      name: 'manifest.json',
      content: JSON.stringify([
        { Config: configValue, RepoTags: null, Layers: [] },
      ]),
    },
  ]);
}

describe('normalizeConfigEntry', () => {
  it('normalizes the OCI layout form (blobs/sha256/<hex>)', () => {
    expect(normalizeConfigEntry(`blobs/sha256/${CONFIG_HEX}`)).toBe(
      `sha256:${CONFIG_HEX}`
    );
  });

  it('normalizes the legacy <hex>.json form', () => {
    expect(normalizeConfigEntry(`${CONFIG_HEX}.json`)).toBe(
      `sha256:${CONFIG_HEX}`
    );
  });

  it('normalizes the sha256:<hex>.json form', () => {
    expect(normalizeConfigEntry(`sha256:${CONFIG_HEX}.json`)).toBe(
      `sha256:${CONFIG_HEX}`
    );
  });

  it('rejects a short hex', () => {
    expect(normalizeConfigEntry('abc123')).toBeNull();
  });

  it('rejects non-strings', () => {
    expect(normalizeConfigEntry(undefined)).toBeNull();
    expect(normalizeConfigEntry(42)).toBeNull();
  });
});

describe('findTarMember', () => {
  it('skips directories and other entries', () => {
    const tar = makeTar([
      { name: 'index.json', content: '{"x":1}' },
      { name: 'nested/file.txt', content: 'hello' },
    ]);
    expect(findTarMember(tar, 'nested/file.txt').toString('utf8')).toBe(
      'hello'
    );
  });

  it('returns null when the member is absent', () => {
    const tar = makeTar([{ name: 'index.json', content: '{}' }]);
    expect(findTarMember(tar, 'manifest.json')).toBeNull();
  });
});

describe('tarConfigDigest', () => {
  it('reads a modern docker-save tar', () => {
    expect(
      tarConfigDigest(tarWithConfig(`blobs/sha256/${CONFIG_HEX}`))
    ).toEqual({ digest: `sha256:${CONFIG_HEX}` });
  });

  it('fails when manifest.json is missing', () => {
    const tar = makeTar([{ name: 'index.json', content: '{}' }]);
    expect(tarConfigDigest(tar).error).toMatch(/no contiene manifest\.json/);
  });

  it('fails on invalid JSON', () => {
    const tar = makeTar([{ name: 'manifest.json', content: '{oops' }]);
    expect(tarConfigDigest(tar).error).toMatch(/JSON válido/);
  });

  it('fails on an invalid Config entry', () => {
    expect(tarConfigDigest(tarWithConfig('not-a-digest')).error).toMatch(
      /Config inválido/
    );
  });
});
