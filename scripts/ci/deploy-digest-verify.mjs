#!/usr/bin/env node

// ============================================================================
// deploy-digest-verify.mjs — verificación de deploy por DIGEST
// (change `cd-stage6-deploy-by-digest`)
// ============================================================================
// Stage 6 despliega la imagen por digest (`repo@sha256:...`), nunca por tag.
// Este script concentra las comprobaciones fail-closed (la lógica vive aquí,
// testeada en `deploy-digest-verify.test.mjs`; el workflow solo llama a la CLI
// con las respuestas JSON de AWS):
//
//   --pushed-digest                 digest que ECR reporta tras el push; debe
//                                   ser EXACTAMENTE el `platformDigest` del
//                                   gate (manifest-to-manifest).
//   --ecr-image-json                `aws ecr describe-images
//                                   --image-ids imageDigest=<digest>`.
//   --task-definition-json          `aws ecs describe-task-definition`.
//   --service-json                  `aws ecs describe-services`.
//   --tasks-json                    `aws ecs describe-tasks` de las tasks RUNNING.
//   --expected-task-definition-arn  revisión que se registró en este deploy.
//
// Cualquier dato ausente, un tag en lugar de un digest, o un digest distinto
// del esperado es un FALLO (exit 1), nunca un pase silencioso.
//
// Digest = `platformDigest` de `digest-manifest.json` (manifiesto linux/amd64),
// NUNCA `indexDigest`: el índice con attestations no existe en ECR.
// ============================================================================

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const DIGEST_PATTERN = /^sha256:[0-9a-f]{64}$/;
const DIGEST_IN_REF_PATTERN = /@(sha256:[0-9a-f]{64})$/;

export function isDigest(value) {
  return typeof value === 'string' && DIGEST_PATTERN.test(value);
}

/**
 * Compara el digest que produjo el push en ECR contra el del gate.
 * @param {{ expectedDigest: string, pushedDigest: string }} input
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function verifyPushedDigest({ expectedDigest, pushedDigest }) {
  const errors = [];

  if (!isDigest(expectedDigest)) {
    errors.push(
      `platformDigest del gate inválido o ausente: "${String(expectedDigest)}"`
    );
  }
  if (!isDigest(pushedDigest)) {
    errors.push(
      `el digest reportado por ECR es inválido o ausente: "${String(pushedDigest)}"`
    );
  }
  if (
    isDigest(expectedDigest) &&
    isDigest(pushedDigest) &&
    expectedDigest !== pushedDigest
  ) {
    errors.push(
      `DIGEST MISMATCH: el gate verificó ${expectedDigest}, ECR recibió ${pushedDigest} (la imagen pusheada no es la atestada)`
    );
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Comprueba que ECR contenga el digest esperado (no basta con que el push
 * haya salido bien: el tag pudo apuntar a otra imagen).
 * @param {{ expectedDigest: string, ecrImage: unknown }} input
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function verifyEcrImage({ expectedDigest, ecrImage }) {
  const errors = [];

  if (!isDigest(expectedDigest)) {
    errors.push(
      `expectedDigest inválido o ausente: "${String(expectedDigest)}"`
    );
  }

  const details =
    ecrImage &&
    typeof ecrImage === 'object' &&
    Array.isArray(ecrImage.imageDetails)
      ? ecrImage.imageDetails
      : null;

  if (!details) {
    errors.push(
      'ECR no devolvió imageDetails: no se puede verificar el digest'
    );
    return { ok: false, errors };
  }

  const found = details.some(
    (detail) => detail && detail.imageDigest === expectedDigest
  );
  if (!found) {
    const reported = details
      .map((detail) => (detail && detail.imageDigest) || '(sin digest)')
      .join(', ');
    errors.push(
      `ECR no tiene el digest ${expectedDigest} (reporta: ${reported || 'nada'})`
    );
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Cada contenedor de la task definition debe referenciar la imagen por el
 * digest esperado. Un tag (aunque sea `:${GITHUB_SHA}`) se rechaza.
 * @param {{ expectedDigest: string, taskDefinition: unknown }} input
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function verifyTaskDefinitionImage({ expectedDigest, taskDefinition }) {
  const errors = [];

  if (!isDigest(expectedDigest)) {
    errors.push(
      `expectedDigest inválido o ausente: "${String(expectedDigest)}"`
    );
  }

  const definition =
    taskDefinition &&
    typeof taskDefinition === 'object' &&
    taskDefinition.taskDefinition &&
    typeof taskDefinition.taskDefinition === 'object'
      ? taskDefinition.taskDefinition
      : null;

  if (!definition) {
    errors.push('la respuesta no contiene taskDefinition');
    return { ok: false, errors };
  }

  const containers = Array.isArray(definition.containerDefinitions)
    ? definition.containerDefinitions
    : null;

  if (!containers || containers.length === 0) {
    errors.push('la task definition no declara containerDefinitions');
    return { ok: false, errors };
  }

  for (const container of containers) {
    const name = (container && container.name) || '(sin nombre)';
    const image = container && container.image;

    if (typeof image !== 'string' || !image.includes('@')) {
      errors.push(
        `el contenedor "${name}" no referencia la imagen por digest (image="${String(image)}")`
      );
      continue;
    }

    const match = image.match(DIGEST_IN_REF_PATTERN);
    if (!match) {
      errors.push(
        `el contenedor "${name}" no termina en @sha256:<64 hex> (image="${image}")`
      );
      continue;
    }
    // Solo el contenedor principal (`api`) debe coincidir con el digest
    // desplegado; un sidecar futuro (log router/agent) puede tener su propio
    // digest, pero debe estar pinneado por digest (no por tag).
    if (name === 'api' && match[1] !== expectedDigest) {
      errors.push(
        `DIGEST MISMATCH: el contenedor "${name}" usa ${match[1]}, se esperaba ${expectedDigest}`
      );
    }
  }

  return { ok: errors.length === 0, errors };
}

/**
 * El servicio ECS debe apuntar a la revisión registrada en este deploy.
 * @param {{ service: unknown, expectedTaskDefinitionArn: string }} input
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function verifyServiceTaskDefinition({
  service,
  expectedTaskDefinitionArn,
}) {
  const errors = [];

  if (!expectedTaskDefinitionArn) {
    errors.push('expectedTaskDefinitionArn ausente');
  }

  const services =
    service && typeof service === 'object' && Array.isArray(service.services)
      ? service.services
      : null;

  if (!services || services.length === 0) {
    errors.push('la respuesta no contiene services');
    return { ok: false, errors };
  }

  for (const entry of services) {
    const current = entry && entry.taskDefinition;
    if (!current) {
      errors.push('el servicio no expone taskDefinition');
    } else if (current !== expectedTaskDefinitionArn) {
      errors.push(
        `el servicio apunta a ${current}, se registró ${expectedTaskDefinitionArn} (rollback del circuit breaker o servicio actualizado por otra vía)`
      );
    }
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Las tasks RUNNING deben correr la revisión registrada (no la anterior,
 * todavía drenando).
 * @param {{ tasks: unknown, expectedTaskDefinitionArn: string }} input
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function verifyRunningTasks({ tasks, expectedTaskDefinitionArn }) {
  const errors = [];

  if (!expectedTaskDefinitionArn) {
    errors.push('expectedTaskDefinitionArn ausente');
  }

  const list =
    tasks && typeof tasks === 'object' && Array.isArray(tasks.tasks)
      ? tasks.tasks
      : null;

  if (!list || list.length === 0) {
    errors.push('no hay tasks RUNNING que verificar');
    return { ok: false, errors };
  }

  for (const task of list) {
    const arn = (task && task.taskDefinitionArn) || null;
    if (!arn) {
      errors.push('una task no expone taskDefinitionArn');
    } else if (arn !== expectedTaskDefinitionArn) {
      errors.push(
        `la task ${(task && task.taskArn) || '(sin ARN)'} corre ${arn}, se esperaba ${expectedTaskDefinitionArn}`
      );
    }
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Agrega todas las comprobaciones presentes en `input`.
 * @param {object} input
 * @returns {{ ok: boolean, errors: string[], checks: string[] }}
 */
export function verifyDeployedDigest(input) {
  const errors = [];
  const checks = [];

  const add = (name, result) => {
    if (result === null) return;
    checks.push(name);
    errors.push(...result.errors);
  };

  if (input.pushedDigest !== undefined) {
    add(
      'pushed-digest',
      verifyPushedDigest({
        expectedDigest: input.expectedDigest,
        pushedDigest: input.pushedDigest,
      })
    );
  }
  if (input.ecrImage !== undefined && input.ecrImage !== null) {
    add(
      'ecr-image',
      verifyEcrImage({
        expectedDigest: input.expectedDigest,
        ecrImage: input.ecrImage,
      })
    );
  }
  if (input.taskDefinition !== undefined && input.taskDefinition !== null) {
    add(
      'task-definition',
      verifyTaskDefinitionImage({
        expectedDigest: input.expectedDigest,
        taskDefinition: input.taskDefinition,
      })
    );
  }
  if (input.service !== undefined && input.service !== null) {
    add(
      'service',
      verifyServiceTaskDefinition({
        service: input.service,
        expectedTaskDefinitionArn: input.expectedTaskDefinitionArn,
      })
    );
  }
  if (input.tasks !== undefined && input.tasks !== null) {
    add(
      'running-tasks',
      verifyRunningTasks({
        tasks: input.tasks,
        expectedTaskDefinitionArn: input.expectedTaskDefinitionArn,
      })
    );
  }

  if (checks.length === 0) {
    errors.push(
      'no se pidió ninguna comprobación: se requiere al menos una fuente de estado desplegado'
    );
  }

  return { ok: errors.length === 0, errors, checks };
}

function readJson(filePath, label) {
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch (error) {
    console.error(`❌ No se pudo leer ${label}: ${filePath}`);
    console.error(`   ${error.message}`);
    process.exit(1);
  }
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) {
      args[key] = '';
    } else {
      args[key] = value;
      i += 1;
    }
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));

  if (!args['expected-digest']) {
    console.error(
      'Usage: node scripts/ci/deploy-digest-verify.mjs --expected-digest <sha256:...> [--pushed-digest <sha256:...>] [--ecr-image-json <file>] [--task-definition-json <file>] [--service-json <file>] [--tasks-json <file>] [--expected-task-definition-arn <arn>]'
    );
    process.exit(1);
  }

  const result = verifyDeployedDigest({
    expectedDigest: args['expected-digest'],
    pushedDigest: args['pushed-digest'],
    ecrImage: args['ecr-image-json']
      ? readJson(args['ecr-image-json'], 'describe-images de ECR')
      : null,
    taskDefinition: args['task-definition-json']
      ? readJson(args['task-definition-json'], 'describe-task-definition')
      : null,
    service: args['service-json']
      ? readJson(args['service-json'], 'describe-services')
      : null,
    tasks: args['tasks-json']
      ? readJson(args['tasks-json'], 'describe-tasks')
      : null,
    expectedTaskDefinitionArn: args['expected-task-definition-arn'] || null,
  });

  if (!result.ok) {
    console.error(
      '❌ Verificación de deploy por digest FALLIDA (fail-closed):'
    );
    for (const error of result.errors) console.error(`  - ${error}`);
    process.exit(1);
  }

  console.log(
    `✅ Deploy por digest OK (${result.checks.join(', ')}): ${args['expected-digest']}`
  );
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  main();
}
