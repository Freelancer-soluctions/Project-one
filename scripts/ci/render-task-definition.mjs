#!/usr/bin/env node

// ============================================================================
// render-task-definition.mjs — render versionado del manifest ECS
// (change `cd-stage6-manifest-render`, rama elegida: ECS bridge)
// ============================================================================
// El "manifest" de staging deja de ser un JSON inline en `deploy.yml` y pasa a
// ser un template versionado (`deploy/ecs/task-definition.staging.template.json`)
// que se renderiza con las variables del entorno:
//
//   template + vars -> JSON renderizado (artifact) -> aws ecs register-task-definition
//
// Contrato:
//   1. Determinista: mismas entradas => mismos bytes (objetos ordenados por el
//      template, serialización estable, sin timestamps ni rutas).
//   2. Fail-closed: una variable declarada y no provista aborta (no queda
//      `${...}` en el JSON final); un placeholder sobrante también.
//   3. La imagen DEBE ser por digest (`repo@sha256:<64 hex>`): el tag es
//      mutable y rompería la cadena atestación → digest → deploy.
//   4. Los secretos NUNCA se inlinean: el template solo lleva ARNs de Secrets
//      Manager (`valueFrom`), inyectados por el execution role.
//
// Uso:
//   node scripts/ci/render-task-definition.mjs \
//     --template deploy/ecs/task-definition.staging.template.json \
//     --out rendered-task-definition.json \
//     --var IMAGE_URI=... --var EXECUTION_ROLE_ARN=... [--var ...]
//
// Exit: 0 render válido, 1 template inválido / variable ausente / imagen por tag.
// ============================================================================

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const PLACEHOLDER = /\$\{([A-Z0-9_]+)\}/g;
const DIGEST_IMAGE = /^[^@\s]+@sha256:[a-f0-9]{64}$/;

export class RenderError extends Error {}

/** @param {string} template */
export function collectPlaceholders(template) {
  const found = new Set();
  for (const match of template.matchAll(PLACEHOLDER)) found.add(match[1]);
  return [...found].sort();
}

/**
 * Recorre el manifest ya parseado sustituyendo `${VAR}` en TODOS los strings.
 * Sustituir sobre el valor parseado (no sobre el texto) evita que un valor con
 * comillas o saltos de línea rompa el JSON.
 *
 * @param {unknown} node
 * @param {Record<string, string>} vars
 * @param {Set<string>} missing
 */
function substitute(node, vars, missing) {
  if (typeof node === 'string') {
    return node.replace(PLACEHOLDER, (_match, name) => {
      if (!Object.prototype.hasOwnProperty.call(vars, name)) {
        missing.add(name);
        return '';
      }
      return vars[name];
    });
  }
  if (Array.isArray(node))
    return node.map((item) => substitute(item, vars, missing));
  if (node !== null && typeof node === 'object') {
    /** @type {Record<string, unknown>} */
    const out = {};
    for (const [key, value] of Object.entries(node)) {
      out[key] = substitute(value, vars, missing);
    }
    return out;
  }
  return node;
}

/**
 * Renderiza el template y valida el resultado.
 *
 * @param {{ template: string, vars: Record<string, string> }} input
 * @returns {{ json: string, taskDefinition: Record<string, unknown> }}
 */
export function renderTaskDefinition({ template, vars }) {
  let parsed;
  try {
    parsed = JSON.parse(template);
  } catch (error) {
    throw new RenderError(
      `template no es JSON válido: ${error instanceof Error ? error.message : String(error)}`
    );
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new RenderError('el template debe ser un objeto JSON');
  }

  const missing = new Set();
  const rendered = substitute(parsed, vars, missing);
  if (missing.size > 0) {
    throw new RenderError(
      `variables sin valor: ${[...missing].sort().join(', ')} (fail-closed)`
    );
  }

  const json = `${JSON.stringify(rendered, null, 2)}\n`;
  if (json.includes('${')) {
    throw new RenderError('quedaron placeholders sin sustituir en el manifest');
  }

  validateTaskDefinition(rendered);
  return {
    json,
    taskDefinition: /** @type {Record<string, unknown>} */ (rendered),
  };
}

/**
 * Valida el shape mínimo que `register-task-definition` necesita y que la
 * imagen sea por digest.
 *
 * @param {Record<string, unknown>} definition
 */
export function validateTaskDefinition(definition) {
  if (
    typeof definition['family'] !== 'string' ||
    definition['family'].trim() === ''
  ) {
    throw new RenderError('`family` es obligatoria');
  }
  const containers = definition['containerDefinitions'];
  if (!Array.isArray(containers) || containers.length === 0) {
    throw new RenderError('`containerDefinitions` debe ser un array no vacío');
  }
  for (const [index, container] of containers.entries()) {
    if (
      container === null ||
      typeof container !== 'object' ||
      Array.isArray(container)
    ) {
      throw new RenderError(
        `containerDefinitions[${index}] debe ser un objeto`
      );
    }
    const image = /** @type {Record<string, unknown>} */ (container)['image'];
    if (typeof image !== 'string' || !DIGEST_IMAGE.test(image)) {
      throw new RenderError(
        `containerDefinitions[${index}].image debe ser por digest (repo@sha256:<64 hex>) — recibido: ${JSON.stringify(image)}`
      );
    }
  }
}

/**
 * @param {string[]} argv
 */
export function parseArgs(argv) {
  const options = { template: null, out: null, vars: {} };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    switch (arg) {
      case '--template':
        if (!next) throw new RenderError('--template requiere un valor');
        options.template = next;
        i += 1;
        break;
      case '--out':
        if (!next) throw new RenderError('--out requiere un valor');
        options.out = next;
        i += 1;
        break;
      case '--var': {
        if (!next || !next.includes('=')) {
          throw new RenderError('--var requiere KEY=VALUE');
        }
        const eq = next.indexOf('=');
        const key = next.slice(0, eq);
        if (!/^[A-Z0-9_]+$/.test(key)) {
          throw new RenderError(`--var con nombre inválido: ${key}`);
        }
        options.vars[key] = next.slice(eq + 1);
        i += 1;
        break;
      }
      default:
        throw new RenderError(`argumento desconocido: ${arg}`);
    }
  }
  if (!options.template) throw new RenderError('--template es obligatorio');
  if (!options.out) throw new RenderError('--out es obligatorio');
  return options;
}

function main(argv) {
  const options = parseArgs(argv);
  const template = readFileSync(path.resolve(options.template), 'utf8');
  const { json, taskDefinition } = renderTaskDefinition({
    template,
    vars: options.vars,
  });
  writeFileSync(path.resolve(options.out), json, 'utf8');

  const containers = /** @type {unknown[]} */ (
    taskDefinition['containerDefinitions']
  );
  const image = /** @type {Record<string, unknown>} */ (containers[0])['image'];
  console.log(
    `✅ task definition renderizada: family=${taskDefinition['family']} image=${image}`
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
      `::error::${error instanceof RenderError ? error.message : `render falló: ${error instanceof Error ? error.message : String(error)}`}`
    );
    process.exitCode = 1;
  }
}
