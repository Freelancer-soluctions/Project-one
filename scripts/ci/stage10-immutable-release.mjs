#!/usr/bin/env node

// ============================================================================
// stage10-immutable-release.mjs — Release inmutable Stage 10
// (change `cd-stage10-immutable-release`).
// ============================================================================
// Reglas:
//   1. El release se publica SOLO tras smoke PASS (D1). Gate = resultado del
//      smoke, no el deployment event record.
//   2. Flujo (D2): `gh release create --draft` (tag del commit) -> adjuntar
//      assets (notas de version, SBOM, manifiesto) -> publicar
//      (`gh release edit --draft=false`).
//   3. Stage 5 (semantic-release) usa `draftRelease: true` en
//      `@semantic-release/github` para no publicar antes de aprobar (D3).
//   4. Tras publicar (D4): `gh release verify TAG` y
//      `gh release verify-asset TAG ARCHIVO`; el resultado va al record/artefacto
//      (el deployment event record ya esta escrito; no se reabre).
//   5. Assets inmutables (D5): un asset publicado no se corrige; se requiere
//      una version nueva. Titulo y notas SI pueden editarse.
//   6. Tag quemado (D6): un tag usado y borrado no se reutiliza (burned tags).
//
// Uso:
//   node scripts/ci/stage10-immutable-release.mjs \
//     --repo <owner/repo> --tag v1.2.3 --commit <sha> \
//     --smoke-result success|failure|cancelled \
//     --notes <release-notes.md> --sbom <sbom.cdx.json> \
//     --manifest <evidence-manifest.json> \
//     [--title "Release v1.2.3"] [--burned-tags v1.0.0,v1.1.0] \
//     [--dry-run] [--now <iso>] \
//     [--out stage10-reports/immutable-release.json] \
//     [--record-out stage10-reports/release-verify-record.json]
// Exit 0 PASS, 1 FAIL (gate, assets, publicacion o verify), 2 error de uso.
// ============================================================================

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const REPORT_KIND = 'stage10-immutable-release';
export const RECORD_KIND = 'stage10-release-verify-record';
export const REQUIRED_ASSETS = ['release-notes', 'sbom', 'manifest'];
export const EDITABLE_FIELDS = ['title', 'notes', 'body'];
export const NON_EDITABLE_FIELDS = ['assets', 'asset', 'tag'];
export const TAG_PATTERN = /^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

function normalizeText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function sha256File(filePath) {
  const resolved = path.resolve(filePath);
  return crypto
    .createHash('sha256')
    .update(fs.readFileSync(resolved))
    .digest('hex');
}

/** Gate de smoke (D1): solo smoke PASS permite crear y publicar el release. */
export function evaluateSmokeGate({ smokeResult } = {}) {
  const norm = normalizeText(smokeResult).toLowerCase();
  if (norm === 'success' || norm === 'pass') {
    return { allowed: true, verdict: 'PASS', reason: 'smoke PASS' };
  }
  return {
    allowed: false,
    verdict: 'FAIL',
    reason: `smoke no PASS (${norm || 'ausente'}): no se publica el release (D1)`,
  };
}

/**
 * Validacion del tag (D6): formato vX.Y.Z (tagFormat de `release.config.mjs`)
 * y no reutilizacion de un tag usado y borrado (`burnedTags`).
 */
export function validateTag({ tag, burnedTags = [] } = {}) {
  const errors = [];
  const text = normalizeText(tag);
  if (!text) {
    errors.push('tag ausente (fail-closed)');
    return { ok: false, errors };
  }
  if (!TAG_PATTERN.test(text)) {
    errors.push(`tag invalido: "${text}" (formato vX.Y.Z)`);
  }
  const burned = (Array.isArray(burnedTags) ? burnedTags : [])
    .map((item) => normalizeText(item))
    .filter(Boolean);
  if (burned.includes(text)) {
    errors.push(
      `tag quemado: "${text}" ya se uso y se borro; no se reutiliza, usar version nueva (D6)`
    );
  }
  return { ok: errors.length === 0, errors };
}

/** Valida la especificacion de assets: notas, SBOM y manifiesto obligatorios. */
export function validateAssetSpecs({ assets = [] } = {}) {
  const errors = [];
  const list = Array.isArray(assets) ? assets : [];
  const seenKinds = new Map();
  const seenNames = new Map();
  for (const asset of list) {
    if (!isPlainObject(asset)) {
      errors.push('asset invalido (no es objeto)');
      continue;
    }
    const kind = normalizeText(asset.kind);
    const name = normalizeText(asset.name);
    if (!kind) errors.push('asset sin kind (fail-closed)');
    if (!name)
      errors.push(`asset ${kind || '(sin kind)'} sin nombre (fail-closed)`);
    if (kind) seenKinds.set(kind, (seenKinds.get(kind) || 0) + 1);
    if (name) seenNames.set(name, (seenNames.get(name) || 0) + 1);
  }
  for (const required of REQUIRED_ASSETS) {
    if (!seenKinds.has(required)) {
      errors.push(`asset obligatorio ausente: ${required} (fail-closed)`);
    } else if (seenKinds.get(required) > 1) {
      errors.push(`asset duplicado: ${required}`);
    }
  }
  for (const [name, count] of seenNames.entries()) {
    if (count > 1) errors.push(`nombre de asset duplicado: ${name}`);
  }
  for (const kind of seenKinds.keys()) {
    if (!REQUIRED_ASSETS.includes(kind)) {
      errors.push(`asset no declarado en el contrato: ${kind}`);
    }
  }
  return { ok: errors.length === 0, errors };
}

/**
 * Regla de assets inmutables (D5): sobre un release publicado, un asset con el
 * mismo nombre no se corrige. Si el contenido es identico es un no-op; si
 * difiere (o no se conoce el hash) se rechaza y se exige version nueva.
 * Sobre un borrador aun se puede modificar.
 */
export function evaluateAssetMutation({
  published = false,
  existingAssets = [],
  newAssets = [],
} = {}) {
  const errors = [];
  const noop = [];
  if (!published) {
    return { allowed: true, noop, errors };
  }
  const existing = new Map();
  for (const item of Array.isArray(existingAssets) ? existingAssets : []) {
    if (isPlainObject(item) && normalizeText(item.name)) {
      existing.set(
        normalizeText(item.name),
        normalizeText(item.sha256) || null
      );
    }
  }
  for (const item of Array.isArray(newAssets) ? newAssets : []) {
    if (!isPlainObject(item)) continue;
    const name = normalizeText(item.name);
    if (!name || !existing.has(name)) continue;
    const before = existing.get(name);
    const after = normalizeText(item.sha256) || null;
    if (before && after && before === after) {
      noop.push(name);
      continue;
    }
    errors.push(
      `asset ya publicado no se corrige: ${name}; nueva version requerida (D5)`
    );
  }
  return { allowed: errors.length === 0, noop, errors };
}

/** Campos editables: titulo y notas si; assets y tag no (D5). */
export function isEditableField(field) {
  return EDITABLE_FIELDS.includes(normalizeText(field).toLowerCase());
}

export function evaluateMetadataEdit({ field, published = false } = {}) {
  const key = normalizeText(field).toLowerCase();
  if (isEditableField(key)) {
    return {
      allowed: true,
      errors: [],
      reason: published
        ? `${key} editable tras publicar (D5)`
        : `${key} editable en borrador`,
    };
  }
  if (NON_EDITABLE_FIELDS.includes(key)) {
    return {
      allowed: false,
      errors: [
        key === 'tag'
          ? 'tag no editable; tag usado y borrado no se reutiliza (D6)'
          : 'asset no editable: un asset publicado no se corrige; nueva version requerida (D5)',
      ],
      reason: 'no editable',
    };
  }
  return {
    allowed: false,
    errors: [`campo desconocido no editable: "${key}"`],
    reason: 'no editable',
  };
}

export function buildDraftCreateArgs({ tag, title, notesFile, repo } = {}) {
  const args = ['release', 'create', normalizeText(tag), '--draft'];
  if (normalizeText(title)) args.push('--title', normalizeText(title));
  if (normalizeText(notesFile)) {
    args.push('--notes-file', normalizeText(notesFile));
  }
  if (normalizeText(repo)) args.push('--repo', normalizeText(repo));
  return args;
}

export function buildAttachArgs({ tag, assetPath, repo } = {}) {
  const args = [
    'release',
    'upload',
    normalizeText(tag),
    normalizeText(assetPath),
  ];
  if (normalizeText(repo)) args.push('--repo', normalizeText(repo));
  return args;
}

export function buildPublishArgs({ tag, repo } = {}) {
  const args = ['release', 'edit', normalizeText(tag), '--draft=false'];
  if (normalizeText(repo)) args.push('--repo', normalizeText(repo));
  return args;
}

export function buildVerifyArgs({ tag, repo } = {}) {
  const args = ['release', 'verify', normalizeText(tag)];
  if (normalizeText(repo)) args.push('--repo', normalizeText(repo));
  return args;
}

export function buildVerifyAssetArgs({ tag, assetName, repo } = {}) {
  const args = [
    'release',
    'verify-asset',
    normalizeText(tag),
    normalizeText(assetName),
  ];
  if (normalizeText(repo)) args.push('--repo', normalizeText(repo));
  return args;
}

/** Ejecuta un comando `gh` (inyectable en tests via `runner`). */
export function runGh(args, { exec = execFileSync } = {}) {
  try {
    const stdout = exec('gh', args, { encoding: 'utf8', stdio: 'pipe' });
    return { ok: true, stdout: String(stdout ?? '').trim(), error: null };
  } catch (error) {
    return {
      ok: false,
      stdout: '',
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Evalua el resultado de `gh release verify` y `gh release verify-asset`
 * (D4). Ambas deben pasar; si alguna falla, el release NO se marca verificado
 * y el resultado se registra.
 */
export function evaluateVerifyResults({ verify, verifyAsset } = {}) {
  const errors = [];
  const list = Array.isArray(verifyAsset) ? verifyAsset : [];
  if (!isPlainObject(verify)) {
    errors.push('gh release verify sin resultado (fail-closed)');
  } else if (!verify.ok) {
    errors.push(`gh release verify fallo: ${verify.error || 'sin detalle'}`);
  }
  if (list.length === 0) {
    errors.push('gh release verify-asset sin resultados (fail-closed)');
  }
  for (const item of list) {
    if (!isPlainObject(item)) {
      errors.push('gh release verify-asset resultado invalido');
    } else if (!item.ok) {
      errors.push(
        `gh release verify-asset fallo para ${item.asset || '(sin nombre)'}: ${item.error || 'sin detalle'}`
      );
    }
  }
  const verified = errors.length === 0;
  return {
    verified,
    result: verified ? 'verified' : 'not-verified',
    verdict: verified ? 'PASS' : 'FAIL',
    errors,
  };
}

/**
 * Flujo completo (D1-D6): gate de smoke -> validar tag/assets -> crear
 * borrador -> adjuntar assets -> publicar -> verify + verify-asset. En
 * `dryRun` planifica los comandos sin ejecutarlos.
 */
export function runRelease({
  repo = '',
  tag = '',
  commit = '',
  title = '',
  notesFile = '',
  assets = [],
  smokeResult = '',
  burnedTags = [],
  published = false,
  existingAssets = [],
  dryRun = false,
  runner,
  now = new Date(),
} = {}) {
  const generatedAt =
    now instanceof Date ? now.toISOString() : new Date(now).toISOString();
  const errors = [];
  const steps = [];
  const execute = typeof runner === 'function' ? runner : runGh;
  const assetList = Array.isArray(assets) ? assets : [];

  const smoke = evaluateSmokeGate({ smokeResult });
  if (!smoke.allowed) errors.push(smoke.reason);
  const tagCheck = validateTag({ tag, burnedTags });
  errors.push(...tagCheck.errors);
  const assetSpecs = validateAssetSpecs({ assets: assetList });
  errors.push(...assetSpecs.errors);
  const mutation = evaluateAssetMutation({
    published,
    existingAssets,
    newAssets: assetList,
  });
  errors.push(...mutation.errors);
  if (!normalizeText(repo)) errors.push('repo ausente (fail-closed)');
  if (!normalizeText(commit)) errors.push('commit ausente (fail-closed)');

  const base = {
    version: 1,
    kind: REPORT_KIND,
    generatedAt,
    dryRun: Boolean(dryRun),
    repo: normalizeText(repo) || null,
    tag: normalizeText(tag) || null,
    commit: normalizeText(commit) || null,
    title: normalizeText(title) || null,
    smokeResult: normalizeText(smokeResult) || null,
    smokeGate: smoke,
    assets: assetList,
  };

  if (errors.length > 0) {
    return {
      ...base,
      verdict: 'FAIL',
      status: 'FAIL',
      steps,
      publish: { draftCreated: false, assetsAttached: false, published: false },
      verify: { ok: false, error: null },
      verifyAsset: [],
      record: {
        kind: RECORD_KIND,
        tag: normalizeText(tag) || null,
        commit: normalizeText(commit) || null,
        assets: assetList.map((item) => item?.name).filter(Boolean),
        draftCreated: false,
        assetsAttached: false,
        published: false,
        verified: false,
        result: 'not-published',
        generatedAt,
      },
      errors,
      warnings: [],
    };
  }

  const planned = [
    {
      name: 'create-draft',
      args: buildDraftCreateArgs({ tag, title, notesFile, repo }),
    },
    ...assetList.map((asset) => ({
      name: 'attach-asset',
      args: buildAttachArgs({ tag, assetPath: asset.path, repo }),
    })),
    { name: 'publish', args: buildPublishArgs({ tag, repo }) },
    { name: 'verify', args: buildVerifyArgs({ tag, repo }) },
    ...assetList.map((asset) => ({
      name: 'verify-asset',
      args: buildVerifyAssetArgs({ tag, assetName: asset.name, repo }),
    })),
  ];

  if (dryRun) {
    return {
      ...base,
      verdict: 'PASS',
      status: 'PASS',
      steps: planned.map((step) => ({
        name: step.name,
        command: { command: 'gh', args: step.args },
        ok: null,
        dryRun: true,
      })),
      publish: { draftCreated: false, assetsAttached: false, published: false },
      verify: { ok: null, error: null },
      verifyAsset: [],
      record: {
        kind: RECORD_KIND,
        tag,
        commit,
        assets: assetList.map((asset) => asset.name),
        draftCreated: false,
        assetsAttached: false,
        published: false,
        verified: false,
        result: 'planned',
        generatedAt,
      },
      errors: [],
      warnings: [],
    };
  }

  let draftCreated = false;
  let assetsAttached = false;
  let released = false;
  let verifyResult = null;
  const verifyAssetResults = [];

  const runStep = (name, args) => {
    const result = execute(args);
    const entry = {
      name,
      command: { command: 'gh', args },
      ok: Boolean(result?.ok),
      error: result?.ok ? null : (result?.error ?? 'sin resultado'),
    };
    steps.push(entry);
    return entry;
  };

  const draft = runStep(
    'create-draft',
    buildDraftCreateArgs({ tag, title, notesFile, repo })
  );
  if (!draft.ok) {
    errors.push(`gh release create --draft fallo: ${draft.error}`);
  } else {
    draftCreated = true;
    let allAssetsOk = true;
    for (const asset of assetList) {
      const attached = runStep(
        'attach-asset',
        buildAttachArgs({ tag, assetPath: asset.path, repo })
      );
      if (!attached.ok) {
        allAssetsOk = false;
        errors.push(
          `no se pudo adjuntar el asset ${asset.name}: ${attached.error}`
        );
      }
    }
    assetsAttached = allAssetsOk;
    if (allAssetsOk) {
      const publish = runStep('publish', buildPublishArgs({ tag, repo }));
      if (!publish.ok) {
        errors.push(`no se pudo publicar el release: ${publish.error}`);
      } else {
        released = true;
      }
    }
  }

  if (released) {
    const verify = runStep('verify', buildVerifyArgs({ tag, repo }));
    verifyResult = { ok: verify.ok, error: verify.error };
    for (const asset of assetList) {
      const checked = runStep(
        'verify-asset',
        buildVerifyAssetArgs({ tag, assetName: asset.name, repo })
      );
      verifyAssetResults.push({
        asset: asset.name,
        ok: checked.ok,
        error: checked.error,
      });
    }
    const evaluated = evaluateVerifyResults({
      verify: verifyResult,
      verifyAsset: verifyAssetResults,
    });
    errors.push(...evaluated.errors);
    const verified = evaluated.verified;
    const verdict = verified ? 'PASS' : 'FAIL';
    return {
      ...base,
      verdict,
      status: verdict,
      steps,
      publish: { draftCreated, assetsAttached, published: released },
      verify: verifyResult,
      verifyAsset: verifyAssetResults,
      record: {
        kind: RECORD_KIND,
        tag,
        commit,
        assets: assetList.map((asset) => asset.name),
        draftCreated,
        assetsAttached,
        published: released,
        verified,
        result: evaluated.result,
        verify: verifyResult,
        verifyAsset: verifyAssetResults,
        generatedAt,
      },
      errors,
      warnings: [],
    };
  }

  return {
    ...base,
    verdict: 'FAIL',
    status: 'FAIL',
    steps,
    publish: { draftCreated, assetsAttached, published: released },
    verify: { ok: false, error: null },
    verifyAsset: [],
    record: {
      kind: RECORD_KIND,
      tag,
      commit,
      assets: assetList.map((asset) => asset.name),
      draftCreated,
      assetsAttached,
      published: released,
      verified: false,
      result: 'not-published',
      generatedAt,
    },
    errors,
    warnings: [],
  };
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const value = argv[i + 1];
    if (value !== undefined && !value.startsWith('--')) {
      args[key] = value;
      i += 1;
    } else {
      args[key] = 'true';
    }
  }
  return args;
}

function pick(args, argKey, envNames = [], fallback = '') {
  if (args[argKey] !== undefined) return args[argKey];
  for (const name of envNames) {
    if (process.env[name] !== undefined) return process.env[name];
  }
  return fallback;
}

function readAsset({ kind, filePath }) {
  const name = path.basename(filePath);
  if (!filePath || !fs.existsSync(filePath)) {
    return {
      asset: { kind, name, path: filePath, sha256: null, size: 0 },
      error: `asset obligatorio ausente: ${kind} (${filePath || 'sin ruta'}) (fail-closed)`,
    };
  }
  const resolved = path.resolve(filePath);
  const stat = fs.statSync(resolved);
  if (stat.size === 0) {
    return {
      asset: { kind, name, path: filePath, sha256: null, size: 0 },
      error: `asset vacio: ${kind} (${filePath}) (fail-closed)`,
    };
  }
  return {
    asset: {
      kind,
      name,
      path: filePath,
      sha256: sha256File(resolved),
      size: stat.size,
    },
    error: null,
  };
}

function runCli(argv) {
  const args = parseArgs(argv);
  const outPath = path.resolve(
    args.out || 'stage10-reports/immutable-release.json'
  );
  const recordOutPath = path.resolve(
    args['record-out'] || 'stage10-reports/release-verify-record.json'
  );
  const tag = pick(args, 'tag', ['STAGE10_RELEASE_TAG']);
  const commit = pick(args, 'commit', ['STAGE10_COMMIT_SHA', 'GITHUB_SHA']);
  const repo = pick(args, 'repo', ['GITHUB_REPOSITORY']);
  const smokeResult = pick(args, 'smoke-result', [
    'STAGE10_SMOKE_RESULT',
    'STAGE10_PRODUCTION_SMOKE_RESULT',
  ]);
  const notesPath =
    args.notes ||
    process.env.STAGE10_RELEASE_NOTES ||
    `release-input/release-notes-${tag || 'unknown'}.md`;
  const sbomPath =
    args.sbom ||
    process.env.STAGE10_RELEASE_SBOM ||
    'release-input/sbom.cdx.json';
  const manifestPath =
    args.manifest ||
    process.env.STAGE10_RELEASE_MANIFEST ||
    'release-input/evidence-manifest.json';

  const inputErrors = [];
  const assets = [];
  for (const [kind, filePath] of [
    ['release-notes', notesPath],
    ['sbom', sbomPath],
    ['manifest', manifestPath],
  ]) {
    const read = readAsset({ kind, filePath });
    assets.push(read.asset);
    if (read.error) inputErrors.push(read.error);
  }
  const burnedTags = (
    args['burned-tags'] ||
    process.env.STAGE10_BURNED_TAGS ||
    ''
  )
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  const report = runRelease({
    repo,
    tag,
    commit,
    title: args.title || `Release ${tag || ''}`.trim(),
    notesFile: notesPath,
    assets,
    smokeResult,
    burnedTags,
    dryRun: args['dry-run'] === 'true',
    now: args.now || new Date(),
  });
  if (inputErrors.length > 0) {
    report.errors = [...inputErrors, ...report.errors];
    if (report.verdict === 'PASS') {
      report.verdict = 'FAIL';
      report.status = 'FAIL';
    }
  }

  try {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
    fs.mkdirSync(path.dirname(recordOutPath), { recursive: true });
    fs.writeFileSync(
      recordOutPath,
      `${JSON.stringify(report.record, null, 2)}\n`
    );
  } catch (error) {
    console.error(
      `❌ Stage 10 immutable release: no se pudo escribir el reporte: ${error instanceof Error ? error.message : String(error)}`
    );
    return 2;
  }

  if (report.verdict === 'FAIL') {
    console.error('❌ Stage 10 immutable release FAIL:');
    for (const error of report.errors) console.error(`   ${error}`);
    console.error(`   report=${outPath}`);
    return 1;
  }
  console.log(
    `✅ Stage 10 immutable release ${report.dryRun ? 'PASS (dry-run)' : 'PASS'}: tag=${report.tag} published=${report.publish.published} verified=${report.publish.published ? report.record.verified : 'dry-run'} → ${outPath}`
  );
  return 0;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runCli(process.argv.slice(2)));
}
