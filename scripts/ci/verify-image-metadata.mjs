// scripts/ci/verify-image-metadata.mjs
// Change `ci-oci-labels-coherence`: verifica que `version.json` (horneado en la
// imagen por `scripts/write-version.mjs`) y, cuando la imagen está publicada,
// las etiquetas OCI (`docker/metadata-action`) sean coherentes con el commit
// que construyó la imagen.
//
// No hay especificación que obligue a esta comprobación: es una aserción de
// diseño propio para trazabilidad (NIST SSDF PS.3.1).
//
// Uso:
//   node scripts/ci/verify-image-metadata.mjs \
//     --version-json <ruta> [--labels-json <ruta>] \
//     --revision <sha> --created <rfc3339> [--source <url>] [--version <v>]
//
// `--labels-json` es el objeto JSON de `docker inspect --format '{{json .Config.Labels}}'`.
// Sin `--labels-json` solo se valida `version.json` contra el commit (es el caso
// de los PRs, donde la imagen no se publica).
//
// Normalización de fechas (motivo de la mitad de los falsos positivos de este
// gate si se compara como string):
//   - `version.json.created` → `Date.toISOString()`: `2026-12-03T18:00:00.000Z`
//   - label `created`        → `date -u -d @epoch`:   `2026-12-03T18:00:00Z`
//   Se comparan ambos lados normalizados a UTC con segundos y sufijo `Z`.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const LABEL_KEYS = {
  revision: 'org.opencontainers.image.revision',
  created: 'org.opencontainers.image.created',
  source: 'org.opencontainers.image.source',
  version: 'org.opencontainers.image.version',
};

const SHA_RE = /^[0-9a-f]{7,40}$/i;

/**
 * Normaliza una marca ISO 8601 a `YYYY-MM-DDTHH:MM:SSZ` (UTC, sin milisegundos).
 * @param {unknown} value
 * @returns {string|null} `null` si no es una fecha válida
 */
export function normalizeTimestamp(value) {
  if (typeof value !== 'string' || value.trim() === '') return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return `${date.toISOString().slice(0, 19)}Z`;
}

/**
 * @param {unknown} value
 * @returns {string|null} SHA normalizado a minúsculas, o null si no es un SHA
 */
export function normalizeRevision(value) {
  if (typeof value !== 'string') return null;
  const sha = value.trim();
  if (!SHA_RE.test(sha)) return null;
  return sha.toLowerCase();
}

/**
 * Verifica coherencia entre `version.json`, las etiquetas OCI (opcional) y los
 * valores esperados derivados del commit.
 *
 * @param {object} input
 * @param {unknown} input.versionJson contenido parseado de `dist/version.json`
 * @param {Record<string, string>|null|undefined} [input.labels] etiquetas de la imagen
 * @param {{revision?: string, created?: string, source?: string, version?: string}} input.expected
 * @returns {{errors: string[], checks: {name: string, status: 'ok'|'fail'|'skipped', detail?: string}[]}}
 */
export function verifyImageMetadata({ versionJson, labels, expected = {} }) {
  const errors = [];
  const checks = [];

  /**
   * @param {string} name
   * @param {boolean} ok
   * @param {string} [detail]
   */
  const check = (name, ok, detail) => {
    checks.push({ name, status: ok ? 'ok' : 'fail', detail });
    if (!ok) errors.push(`${name}: ${detail ?? 'sin detalle'}`);
  };

  const expectedRevision = normalizeRevision(expected.revision);
  const expectedCreated = normalizeTimestamp(expected.created);

  if (!expectedRevision) {
    errors.push(`expected.revision inválido: "${expected.revision ?? ''}"`);
  }
  if (!expectedCreated) {
    errors.push(`expected.created inválido: "${expected.created ?? ''}"`);
  }

  // ── version.json (siempre, también en PRs) ────────────────────────────────
  const version =
    versionJson &&
    typeof versionJson === 'object' &&
    !Array.isArray(versionJson)
      ? /** @type {Record<string, unknown>} */ (versionJson)
      : null;

  if (!version) {
    check('version.json parseable', false, 'no es un objeto JSON');
  } else {
    const revision = normalizeRevision(version.revision);
    check(
      'version.json.revision == commit',
      revision !== null && revision === expectedRevision,
      `version.json.revision="${version.revision}" · esperado="${expected.revision}"`
    );

    const created = normalizeTimestamp(version.created);
    check(
      'version.json.created == fecha del commit',
      created !== null && created === expectedCreated,
      `version.json.created="${version.created}" · esperado="${expectedCreated}"`
    );
  }

  // ── etiquetas OCI (solo con imagen publicada) ─────────────────────────────
  if (!labels) {
    checks.push({
      name: 'etiquetas OCI',
      status: 'skipped',
      detail: 'sin --labels-json (imagen no publicada en PRs)',
    });
    return { errors, checks };
  }

  const labelValue = (key) =>
    typeof labels[key] === 'string' ? labels[key] : undefined;

  const labelRevision = normalizeRevision(labelValue(LABEL_KEYS.revision));
  check(
    `${LABEL_KEYS.revision} == commit`,
    labelRevision !== null && labelRevision === expectedRevision,
    `label="${labelValue(LABEL_KEYS.revision)}" · esperado="${expected.revision}"`
  );

  const labelCreated = normalizeTimestamp(labelValue(LABEL_KEYS.created));
  check(
    `${LABEL_KEYS.created} == fecha del commit`,
    labelCreated !== null && labelCreated === expectedCreated,
    `label="${labelValue(LABEL_KEYS.created)}" · esperado="${expectedCreated}"`
  );

  if (expected.source !== undefined && expected.source !== '') {
    check(
      `${LABEL_KEYS.source} == repositorio`,
      labelValue(LABEL_KEYS.source) === expected.source,
      `label="${labelValue(LABEL_KEYS.source)}" · esperado="${expected.source}"`
    );
  }

  // En releases: la label `version` la emite metadata-action desde package.json,
  // así que compararla con package.json sería tautológico. Lo que sí aporta es
  // compararla con el TAG (`v1.4.2` → `1.4.2`).
  if (expected.version !== undefined && expected.version !== '') {
    check(
      `${LABEL_KEYS.version} == tag de release`,
      labelValue(LABEL_KEYS.version) === expected.version,
      `label="${labelValue(LABEL_KEYS.version)}" · tag="${expected.version}"`
    );
  }

  // Coherencia interna: las etiquetas y version.json describen el mismo build.
  if (version && labelRevision !== null) {
    const revision = normalizeRevision(version.revision);
    check(
      'version.json.revision == label revision',
      revision === labelRevision,
      `version.json="${version.revision}" · label="${labelValue(LABEL_KEYS.revision)}"`
    );
  }
  if (version && labelCreated !== null) {
    const created = normalizeTimestamp(version.created);
    check(
      'version.json.created == label created',
      created === labelCreated,
      `version.json="${version.created}" · label="${labelValue(LABEL_KEYS.created)}"`
    );
  }

  return { errors, checks };
}

/**
 * @param {string[]} argv
 * @returns {{versionJsonPath?: string, labelsPath?: string, revision?: string, created?: string, source?: string, version?: string, help: boolean}}
 */
export function parseArgs(argv) {
  const parsed = { help: false };
  const flags = /** @type {const} */ ([
    ['--version-json', 'versionJsonPath'],
    ['--labels-json', 'labelsPath'],
    ['--revision', 'revision'],
    ['--created', 'created'],
    ['--source', 'source'],
    ['--version', 'version'],
  ]);

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      parsed.help = true;
      continue;
    }
    const match = flags.find(
      ([flag]) => arg === flag || arg.startsWith(`${flag}=`)
    );
    if (!match) throw new Error(`Argumento desconocido: "${arg}"`);
    const [flag, key] = match;
    const value = arg.includes('=') ? arg.slice(flag.length + 1) : argv[i + 1];
    if (value === undefined) throw new Error(`${flag} requiere un valor`);
    if (!arg.includes('=')) i += 1;
    parsed[key] = value;
  }

  return parsed;
}

/**
 * @param {string} path
 * @returns {unknown}
 */
function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

const USAGE = `Uso: node scripts/ci/verify-image-metadata.mjs \\
  --version-json <ruta> [--labels-json <ruta>] \\
  --revision <sha> --created <rfc3339> [--source <url>] [--version <tag>]`;

function main(argv) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (error) {
    console.error(
      `✖ ${error instanceof Error ? error.message : String(error)}`
    );
    console.error(USAGE);
    return 1;
  }

  if (args.help) {
    console.log(USAGE);
    return 0;
  }

  if (!args.versionJsonPath || !args.revision || !args.created) {
    console.error(
      '✖ Faltan argumentos obligatorios (--version-json, --revision, --created)'
    );
    console.error(USAGE);
    return 1;
  }

  let versionJson;
  try {
    versionJson = readJson(args.versionJsonPath);
  } catch (error) {
    // Fail-closed: un version.json ausente o ilegible rompe la trazabilidad.
    console.error(
      `❌ No se pudo leer version.json (${args.versionJsonPath}): ${error instanceof Error ? error.message : String(error)}`
    );
    return 1;
  }

  let labels = null;
  if (args.labelsPath) {
    try {
      labels = readJson(args.labelsPath);
    } catch (error) {
      console.error(
        `❌ No se pudieron leer las etiquetas (${args.labelsPath}): ${error instanceof Error ? error.message : String(error)}`
      );
      return 1;
    }
    // `docker inspect --format '{{json .Config.Labels}}'` devuelve `null`
    // cuando la imagen no lleva ninguna label. Eso NO es "no consultar las
    // etiquetas": es una imagen sin metadata OCI y debe fallar.
    if (!labels || typeof labels !== 'object' || Array.isArray(labels)) {
      console.error(
        `❌ La imagen no tiene etiquetas OCI (Config.Labels = ${JSON.stringify(labels)})`
      );
      return 1;
    }
  }

  const { errors, checks } = verifyImageMetadata({
    versionJson,
    labels,
    expected: {
      revision: args.revision,
      created: args.created,
      source: args.source,
      version: args.version,
    },
  });

  for (const item of checks) {
    const mark =
      item.status === 'ok' ? '✅' : item.status === 'skipped' ? '⏭' : '❌';
    const detail = item.detail ? ` — ${item.detail}` : '';
    console.log(`${mark} ${item.name}${detail}`);
  }

  if (errors.length > 0) {
    console.error(
      `\n❌ Coherencia OCI/version.json: ${errors.length} fallo(s)`
    );
    return 1;
  }

  console.log('\n✅ Coherencia OCI/version.json verificada');
  return 0;
}

const isMain =
  process.argv[1] &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (isMain) {
  process.exitCode = main(process.argv.slice(2));
}
