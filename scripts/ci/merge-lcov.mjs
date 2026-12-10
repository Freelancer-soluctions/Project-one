#!/usr/bin/env node

// ============================================================================
// merge-lcov.mjs — combina varios informes LCOV en uno solo
// (change `ci-stage4-sonar-quality-gate`, task 1.2)
// ============================================================================
// `sonar.javascript.lcov.reportPaths` exige UN único lcov combinado
// (unit + integración). Sin `lcov` instalado en el runner, este script hace el
// merge de los registros por fichero:
//   - DA   → suma de hits por línea,
//   - BRDA → suma de tomas por rama,
//   - FN/FNDA → unión por nombre de función (suma de hits),
//   - LF/LH/BRF/BRH/FNF/FNH → recalculados.
//
// Uso:
//   node scripts/ci/merge-lcov.mjs --out <salida> <entrada...>
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';

/**
 * @typedef {object} FileRecord
 * @property {Map<number, number>} lines
 * @property {Map<string, {line: number, taken: number}>} branches
 * @property {Map<string, {line: number, hits: number}>} functions
 */

/** @returns {FileRecord} */
function emptyRecord() {
  return { lines: new Map(), branches: new Map(), functions: new Map() };
}

/**
 * @param {string} content
 * @param {Map<string, FileRecord>} records
 */
function parseLcov(content, records) {
  let currentFile = '';

  const record = () => {
    if (!currentFile) return null;
    let current = records.get(currentFile);
    if (!current) {
      current = emptyRecord();
      records.set(currentFile, current);
    }
    return current;
  };

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('SF:')) {
      currentFile = line.slice(3);
      record();
      continue;
    }
    if (line === 'end_of_record') {
      currentFile = '';
      continue;
    }
    const current = record();
    if (!current) continue;

    if (line.startsWith('DA:')) {
      const [lineNo, hits] = line.slice(3).split(',');
      const n = Number(lineNo);
      const count = Number(hits);
      if (!Number.isFinite(n) || !Number.isFinite(count)) continue;
      current.lines.set(n, (current.lines.get(n) ?? 0) + count);
    } else if (line.startsWith('BRDA:')) {
      const [block, branch, lineNo, takenRaw] = line.slice(5).split(',');
      const key = `${block}:${branch}:${lineNo}`;
      const taken = takenRaw === '-' ? 0 : Number(takenRaw);
      if (!Number.isFinite(taken)) continue;
      const prev = current.branches.get(key);
      current.branches.set(key, {
        line: Number(lineNo),
        taken: (prev?.taken ?? 0) + taken,
      });
    } else if (line.startsWith('FN:')) {
      const [lineNo, name] = line.slice(3).split(',');
      if (!name) continue;
      const prev = current.functions.get(name);
      current.functions.set(name, {
        line: prev?.line ?? Number(lineNo),
        hits: prev?.hits ?? 0,
      });
    } else if (line.startsWith('FNDA:')) {
      const [hits, name] = line.slice(5).split(',');
      if (!name) continue;
      const count = Number(hits);
      if (!Number.isFinite(count)) continue;
      const prev = current.functions.get(name);
      current.functions.set(name, {
        line: prev?.line ?? 0,
        hits: (prev?.hits ?? 0) + count,
      });
    }
  }
}

/**
 * @param {Map<string, FileRecord>} records
 * @returns {string}
 */
function serialize(records) {
  const out = [];
  for (const [file, record] of [...records.entries()].sort(([a], [b]) =>
    a.localeCompare(b)
  )) {
    out.push(`SF:${file}`);

    const functions = [...record.functions.entries()].sort(([a], [b]) =>
      a.localeCompare(b)
    );
    for (const [name, info] of functions) out.push(`FN:${info.line},${name}`);
    out.push(
      `FNF:${functions.length}`,
      `FNH:${functions.filter(([, info]) => info.hits > 0).length}`
    );
    for (const [name, info] of functions) out.push(`FNDA:${info.hits},${name}`);

    const branches = [...record.branches.entries()].sort(([a], [b]) =>
      a.localeCompare(b)
    );
    for (const [key, info] of branches) {
      const [block, branch] = key.split(':');
      out.push(`BRDA:${block},${branch},${info.line},${info.taken}`);
    }
    out.push(
      `BRF:${branches.length}`,
      `BRH:${branches.filter(([, info]) => info.taken > 0).length}`
    );

    const lines = [...record.lines.entries()].sort(([a], [b]) => a - b);
    for (const [lineNo, hits] of lines) out.push(`DA:${lineNo},${hits}`);
    out.push(
      `LF:${lines.length}`,
      `LH:${lines.filter(([, hits]) => hits > 0).length}`
    );
    out.push('end_of_record');
  }
  return `${out.join('\n')}\n`;
}

function main() {
  const args = process.argv.slice(2);
  const outIndex = args.indexOf('--out');
  if (outIndex === -1 || !args[outIndex + 1]) {
    console.error(
      'Uso: node scripts/ci/merge-lcov.mjs --out <salida> <entrada...>'
    );
    process.exit(1);
  }
  const outPath = args[outIndex + 1];
  const inputs = args.filter(
    (_arg, index) => index !== outIndex && index !== outIndex + 1
  );
  if (inputs.length === 0) {
    console.error('✖ No se indicó ningún lcov de entrada.');
    process.exit(1);
  }

  /** @type {Map<string, FileRecord>} */
  const records = new Map();
  for (const input of inputs) {
    if (!fs.existsSync(input)) {
      console.error(`✖ lcov no encontrado: ${input}`);
      process.exit(1);
    }
    parseLcov(fs.readFileSync(input, 'utf8'), records);
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, serialize(records));
  console.log(`✅ lcov combinado: ${outPath} (${records.size} ficheros)`);
}

main();
