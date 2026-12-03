// scripts/ci/validate-base-image.mjs
// Change ci-build-base-image-allowlist (NIST 800-190 4.1.5): verifica que la
// imagen base del Dockerfile esté en la lista aprobada `.github/approved-base-images.json`.
//
// Uso: node scripts/ci/validate-base-image.mjs [dockerfile] [allowlist]
// Exit 0 si la base está aprobada, exit 1 si la lista falta/no parsea, si la base
// no está en la lista o si el digest cambió (fail-closed).
//
// Alcance: solo la PRIMERA instrucción `FROM` del Dockerfile (stage `base`). Las
// etapas internas (`FROM base AS deps|runtime`) no se verifican aquí; heredan la
// base ya validada. El hash completo del Dockerfile lo vigila `.github/config-baseline.json`.

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const DEFAULT_DOCKERFILE = 'apps/server/Dockerfile';
const DEFAULT_ALLOWLIST = '.github/approved-base-images.json';

const DIGEST_PATTERN = /^sha256:[0-9a-f]{64}$/;
const APPROVAL_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const FROM_PATTERN = /^FROM\s+(?:--platform=\S+\s+)?(\S+)(?:\s+AS\s+(\S+))?/i;

const UPDATE_HINT =
  'Si el cambio de base es intencional, actualiza .github/config-baseline.json Y ' +
  '.github/approved-base-images.json en el MISMO PR (review @Freelancer-soluctions/devops-team).';

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

/**
 * Extrae la primera instrucción `FROM` del Dockerfile (ignora comentarios y líneas
 * en blanco; no evalúa ARG).
 * @param {string} dockerfileContent
 * @returns {{ reference: string, stage: string | null, line: number } | null}
 */
export function parseFirstFrom(dockerfileContent) {
  const lines = String(dockerfileContent).split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (line === '' || line.startsWith('#')) continue;
    const match = FROM_PATTERN.exec(line);
    if (match) {
      return { reference: match[1], stage: match[2] ?? null, line: index + 1 };
    }
  }
  return null;
}

/**
 * Separa una referencia de imagen (`repo:tag@sha256:...`) en imagen y digest.
 * @param {string} reference
 * @returns {{ image: string, digest: string | null }}
 */
export function splitImageReference(reference) {
  const at = reference.indexOf('@');
  if (at === -1) return { image: reference, digest: null };
  return { image: reference.slice(0, at), digest: reference.slice(at + 1) };
}

/**
 * Valida la forma de la lista aprobada (cada entrada con imagen, digest, owner y fecha).
 * @param {unknown} allowlist
 * @returns {{ valid: boolean, errors: string[], images: Array<{ image: string, digest: string }> }}
 */
export function validateAllowlist(allowlist) {
  const errors = [];
  const images = [];

  if (
    !allowlist ||
    typeof allowlist !== 'object' ||
    !Array.isArray(allowlist.images)
  ) {
    errors.push('La lista aprobada debe tener la forma `{ "images": [...] }`.');
    return { valid: false, errors, images };
  }

  if (allowlist.images.length === 0) {
    errors.push(
      'La lista aprobada no contiene ninguna imagen (`images` está vacía).'
    );
  }

  allowlist.images.forEach((entry, index) => {
    const label = `images[${index}]`;
    if (!entry || typeof entry !== 'object') {
      errors.push(`${label}: debe ser un objeto.`);
      return;
    }
    if (!isNonEmptyString(entry.image))
      errors.push(`${label}: falta \`image\`.`);
    if (!isNonEmptyString(entry.digest)) {
      errors.push(`${label}: falta \`digest\`.`);
    } else if (!DIGEST_PATTERN.test(entry.digest)) {
      errors.push(
        `${label}: \`digest\` debe ser sha256:<64 hex> (recibido "${entry.digest}").`
      );
    }
    if (!isNonEmptyString(entry.owner))
      errors.push(`${label}: falta \`owner\` (aprobador).`);
    if (!isNonEmptyString(entry.approved)) {
      errors.push(`${label}: falta \`approved\` (fecha de aprobación).`);
    } else if (!APPROVAL_DATE_PATTERN.test(entry.approved)) {
      errors.push(
        `${label}: \`approved\` debe ser YYYY-MM-DD (recibido "${entry.approved}").`
      );
    }
    if (isNonEmptyString(entry.image) && isNonEmptyString(entry.digest)) {
      images.push({ image: entry.image, digest: entry.digest });
    }
  });

  return { valid: errors.length === 0, errors, images };
}

/**
 * Comprueba que la imagen base del Dockerfile esté aprobada (imagen + digest).
 * @param {string} dockerfileContent
 * @param {unknown} allowlist lista aprobada ya parseada
 * @returns {{ valid: boolean, errors: string[], baseImage: { image: string, digest: string } | null }}
 */
export function validateBaseImage(dockerfileContent, allowlist) {
  const errors = [];

  const allowlistResult = validateAllowlist(allowlist);
  errors.push(...allowlistResult.errors);

  const base = parseFirstFrom(dockerfileContent);
  if (!base) {
    errors.push('El Dockerfile no declara ninguna instrucción FROM.');
    return { valid: false, errors, baseImage: null };
  }

  const { image, digest } = splitImageReference(base.reference);

  if (!digest) {
    errors.push(
      `La imagen base "${base.reference}" (línea ${base.line}) no está fijada por digest; ` +
        'debe incluir `@sha256:<64 hex>`.'
    );
    errors.push(UPDATE_HINT);
    return { valid: false, errors, baseImage: { image, digest: null } };
  }

  if (!allowlistResult.valid) {
    return { valid: false, errors, baseImage: { image, digest } };
  }

  const approved = allowlistResult.images.some(
    (entry) => entry.image === image && entry.digest === digest
  );

  if (!approved) {
    const knownImage = allowlistResult.images.some(
      (entry) => entry.image === image
    );
    errors.push(
      knownImage
        ? `El digest de la imagen base "${image}" no coincide con la lista aprobada ` +
            `(Dockerfile: ${digest}).`
        : `La imagen base "${image}" no está en la lista aprobada.`
    );
    errors.push(UPDATE_HINT);
    return { valid: false, errors, baseImage: { image, digest } };
  }

  return { valid: true, errors, baseImage: { image, digest } };
}

function readOrFail(filePath, label) {
  try {
    return readFileSync(filePath, 'utf8');
  } catch (err) {
    console.error(`❌ No se pudo leer ${label}: ${filePath}`);
    console.error(`   ${err.message}`);
    process.exit(1);
  }
}

function main() {
  const dockerfilePath = process.argv[2] ?? DEFAULT_DOCKERFILE;
  const allowlistPath = process.argv[3] ?? DEFAULT_ALLOWLIST;

  const dockerfileContent = readOrFail(dockerfilePath, 'el Dockerfile');
  const allowlistRaw = readOrFail(allowlistPath, 'la lista aprobada');

  let allowlist;
  try {
    allowlist = JSON.parse(allowlistRaw);
  } catch (err) {
    console.error(`❌ La lista aprobada no es JSON válido: ${allowlistPath}`);
    console.error(`   ${err.message}`);
    process.exit(1);
  }

  const result = validateBaseImage(dockerfileContent, allowlist);

  if (result.valid) {
    console.log(
      `✅ Base image allowlist OK: ${result.baseImage.image}@${result.baseImage.digest} está aprobada.`
    );
    process.exit(0);
  }

  console.error('❌ Base image allowlist FAILED:');
  for (const err of result.errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  main();
}
