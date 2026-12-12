#!/usr/bin/env node

// ============================================================================
// secrets-config-guard.mjs — los secretos solo viajan por ARN/referencia
// (change `cd-stage6-secrets-config`)
// ============================================================================
// En la plataforma ECS, el contrato es:
//
//   - GitHub Environment guarda el ARN de Secrets Manager (nunca el valor).
//   - La task definition inyecta el secreto en `containerDefinitions[].secrets`
//     (`valueFrom: <ARN>`); el execution role hace `GetSecretValue` puntual.
//   - `containerDefinitions[].environment` es SOLO config no secreta.
//
// Este guard corre en el job `secrets` de CI y falla (exit 1) si:
//   1. Un template/JSON de task definition pone un nombre sensible
//      (DATABASE_URL, SECRETKEY, *_SECRET*, *_TOKEN*, *_PASSWORD*, *_API_KEY*)
//      en `environment` con un valor que no es placeholder `${...}`.
//   2. Aparece una credencial literal en `deploy/` o `infrastructure/`:
//      URL PostgreSQL con password, `aws_secret_access_key = "..."` o
//      `password/secret/token = "..."` con valor fijo (se ignoran comentarios,
//      `${...}` y `*.example`).
//
// No sustituye a Gitleaks (histórico/diff): es la capa de *configuración*, que
// Gitleaks no entiende (un ARN no es secreto, un valor sí).
//
// Uso: node scripts/ci/secrets-config-guard.mjs [--paths deploy,infrastructure]
// Exit: 0 sin hallazgos, 1 con hallazgos o error de lectura.
// ============================================================================

import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const DEFAULT_PATHS = ['deploy', 'infrastructure'];
const TEXT_EXTENSIONS = new Set([
  '.json',
  '.tf',
  '.hcl',
  '.yml',
  '.yaml',
  '.tpl',
]);
const IGNORED_DIRS = new Set(['.terraform', 'node_modules', '.git']);

const SECRET_ENV_NAME =
  /^(DATABASE_URL|SECRETKEY|REFRESHSECRETKEY|AES_GCM_KEY|.*_SECRET|.*_SECRETS|.*_TOKEN|.*_PASSWORD|.*_API_KEY|.*_PRIVATE_KEY)$/i;
const PLACEHOLDER = /^\$\{[A-Z0-9_]+\}$/;
const PG_URL = /postgres(?:ql)?:\/\/[^:\s/@]+:[^@\s/${}]+@/i;
const AWS_SECRET_KEY = /aws_secret_access_key\s*=\s*"[^"$]{8,}"/i;
const FIXED_CREDENTIAL =
  /(?:^|[\s{"'])(password|passwd|secret|token|api_key)\s*[:=]\s*"([^"$#\n]{8,})"/i;

/**
 * @param {string} name
 */
function isSecretEnvName(name) {
  return typeof name === 'string' && SECRET_ENV_NAME.test(name);
}

/**
 * Analiza un JSON de task definition ya parseado.
 *
 * @param {string} file
 * @param {unknown} definition
 * @returns {{ file: string, line: number, message: string }[]}
 */
export function analyzeTaskDefinition(file, definition) {
  /** @type {{ file: string, line: number, message: string }[]} */
  const findings = [];
  const containers = definition?.containerDefinitions;
  if (!Array.isArray(containers)) return findings;

  containers.forEach((container, index) => {
    const environment = container?.environment;
    if (!Array.isArray(environment)) return;
    for (const entry of environment) {
      const name = entry?.name;
      const value = entry?.value;
      if (!isSecretEnvName(name)) continue;
      if (typeof value === 'string' && PLACEHOLDER.test(value.trim())) continue;
      findings.push({
        file,
        line: 0,
        message: `containerDefinitions[${index}].environment.${name} inlinea un valor sensible; usa \`secrets\` con valueFrom=ARN`,
      });
    }
  });
  return findings;
}

/**
 * Analiza el texto de un fichero (JSON de task def o IaC).
 *
 * @param {string} file ruta relativa usada en el reporte
 * @param {string} content
 * @returns {{ file: string, line: number, message: string }[]}
 */
export function analyzeText(file, content) {
  /** @type {{ file: string, line: number, message: string }[]} */
  const findings = [];

  if (file.endsWith('.json')) {
    try {
      const parsed = JSON.parse(content);
      if (
        parsed &&
        typeof parsed === 'object' &&
        Array.isArray(parsed.containerDefinitions)
      ) {
        return analyzeTaskDefinition(file, parsed);
      }
    } catch {
      // Un JSON inválido no es asunto de este guard (el render lo rechaza).
    }
    return findings;
  }

  const lines = content.split(/\r?\n/);
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('#') || trimmed.startsWith('//')) return;
    if (PG_URL.test(line)) {
      findings.push({
        file,
        line: index + 1,
        message: 'URL de PostgreSQL con password literal',
      });
    } else if (AWS_SECRET_KEY.test(line)) {
      findings.push({
        file,
        line: index + 1,
        message: 'aws_secret_access_key con valor fijo',
      });
    } else {
      const match = line.match(FIXED_CREDENTIAL);
      // Los `*_arn`/`*_name`/claves de config no entran: solo el nombre exacto.
      if (match && !/_arn\s*$/i.test(line.slice(0, line.indexOf(match[1])))) {
        findings.push({
          file,
          line: index + 1,
          message: `\`${match[1]}\` con valor fijo (debe venir de Secrets Manager o de una variable)`,
        });
      }
    }
  });
  return findings;
}

/**
 * @param {string} dir
 * @param {string[]} files
 */
function walk(dir, files) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!IGNORED_DIRS.has(entry.name)) walk(full, files);
    } else if (entry.isFile()) {
      if (entry.name.endsWith('.example')) continue;
      if (TEXT_EXTENSIONS.has(path.extname(entry.name))) files.push(full);
    }
  }
}

/**
 * @param {{ root?: string, paths?: string[] }} [options]
 * @returns {{ file: string, line: number, message: string }[]}
 */
export function scanRepository(options = {}) {
  const root = options.root ?? process.cwd();
  const paths = options.paths ?? DEFAULT_PATHS;
  /** @type {string[]} */
  const files = [];
  for (const relative of paths) {
    const absolute = path.resolve(root, relative);
    let stat;
    try {
      stat = statSync(absolute);
    } catch {
      continue;
    }
    if (stat.isDirectory()) walk(absolute, files);
    else if (stat.isFile()) files.push(absolute);
  }

  const findings = [];
  for (const absolute of files) {
    const relative = path.relative(root, absolute).split(path.sep).join('/');
    const content = readFileSync(absolute, 'utf8');
    findings.push(...analyzeText(relative, content));
  }
  return findings;
}

/**
 * @param {string[]} argv
 */
export function parseArgs(argv) {
  const options = { paths: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--paths') {
      const next = argv[i + 1];
      if (!next)
        throw new Error('--paths requiere una lista separada por comas');
      options.paths = next
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
      i += 1;
    } else {
      throw new Error(`argumento desconocido: ${arg}`);
    }
  }
  return options;
}

function main(argv) {
  const options = parseArgs(argv);
  const findings = scanRepository(
    options.paths ? { paths: options.paths } : {}
  );
  if (findings.length > 0) {
    for (const finding of findings) {
      console.error(
        `::error file=${finding.file}::${finding.file}:${finding.line} ${finding.message}`
      );
    }
    console.error(`❌ secrets-config-guard: ${findings.length} hallazgo(s).`);
    return 1;
  }
  console.log(
    '✅ secrets-config-guard: sin secretos inlineados (solo ARNs/referencias).'
  );
  return 0;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(
      `::error::${error instanceof Error ? error.message : String(error)}`
    );
    process.exitCode = 1;
  }
}
