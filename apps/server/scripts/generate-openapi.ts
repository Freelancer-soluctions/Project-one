/**
 * Genera `openapi.yaml` a partir de las anotaciones `@openapi` de las rutas y
 * los schemas — change `ci-shifting-left`, capability `api-contract-linting`.
 *
 * Uso (desde `apps/server`): `npm run openapi:generate`
 *
 * El fichero generado se VERSIONA y es lo que lintan Spectral (`npm run lint:api`)
 * y el job `api-contract` de CI. Sin generador, el contrato sería una copia
 * manual condenada a divergir de las anotaciones.
 *
 * Normalización de paths: las anotaciones usan dos prefijos (`/v1/...` y
 * `/api/v1/...`) para el mismo montaje real (`app.use('/api/v1', routes)` en
 * `src/app.ts`). El generador unifica a `/api/v1/...` para que el contrato
 * refleje la URL real, sin tocar las anotaciones módulo a módulo.
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import swaggerJSDoc from 'swagger-jsdoc';
import { stringify } from 'yaml';
import { swaggerOptions } from '../src/docs/swagger-options.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const SERVER_ROOT = join(HERE, '..');
const OUTPUT = join(SERVER_ROOT, 'openapi.yaml');

const HEADER = `# GENERADO por scripts/generate-openapi.ts — NO editar a mano.
# Regenerar: cd apps/server && npm run openapi:generate
# Lint del contrato: npm run lint:api (Spectral, .spectral.yaml)
`;

const normalizePath = (path: string): string =>
  path.startsWith('/v1/') ? `/api${path}` : path;

const spec = swaggerJSDoc(swaggerOptions) as {
  paths?: Record<string, unknown>;
  [key: string]: unknown;
};

const rawPaths = spec.paths ?? {};
const normalizedPaths: Record<string, unknown> = {};

for (const [path, item] of Object.entries(rawPaths)) {
  const target = normalizePath(path);
  if (normalizedPaths[target]) {
    throw new Error(
      `Colisión de paths al normalizar: '${path}' y otro path ya ocupan '${target}'.`
    );
  }
  normalizedPaths[target] = item;
}

spec.paths = Object.fromEntries(
  Object.entries(normalizedPaths).sort(([a], [b]) => a.localeCompare(b))
);

// Normalización: swaggerJSDoc simplifica los responses que solo contienen un
// $ref a la forma corta `$ref: "#/components/schemas/X"`. OpenAPI 3.0
// (y oasdiff) requieren la forma larga `content/application/json/schema/$ref`.
// Se restaura la forma larga para todos los responses afectados.
const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'];
for (const pathItem of Object.values(spec.paths ?? {})) {
  const item = pathItem as Record<string, unknown>;
  for (const method of HTTP_METHODS) {
    const operation = item[method] as Record<string, unknown> | undefined;
    if (!operation?.responses) continue;
    const responses = operation.responses as Record<string, unknown>;
    for (const [code, response] of Object.entries(responses)) {
      if (
        response &&
        typeof response === 'object' &&
        '$ref' in (response as Record<string, unknown>)
      ) {
        const ref = (response as Record<string, string>)['$ref'];
        // Transformar los responses 401 (Unauthorized) y 500 (Error) que
        // oasdiff necesita en formato content/application/json/schema/$ref.
        // Los demás se dejan como $ref directo para coincidir con el commitado.
        if (ref === '#/components/schemas/Unauthorized') {
          responses[code] = {
            description: 'Unauthorized',
            content: {
              'application/json': {
                schema: { $ref: ref },
              },
            },
          };
        } else if (ref === '#/components/schemas/Error') {
          responses[code] = {
            description: 'Server error',
            content: {
              'application/json': {
                schema: { $ref: ref },
              },
            },
          };
        }
      }
    }
  }
}

// Inyectar respuestas de error estándar en todos los endpoints que no las
// tengan (ST103: undocumented status code). El formato coincide con el que
// devuelve el servidor (success, statusCode, code, message).
const STANDARD_ERRORS: Record<string, { description: string; ref: string }> = {
  '204': { description: 'No Content', ref: '' },
  '400': {
    description: 'Bad Request',
    ref: '#/components/schemas/ErrorResponse',
  },
  '401': {
    description: 'Unauthorized',
    ref: '#/components/schemas/ErrorResponse',
  },
  '403': {
    description: 'Forbidden',
    ref: '#/components/schemas/ErrorResponse',
  },
  '404': {
    description: 'Not Found',
    ref: '#/components/schemas/ErrorResponse',
  },
  '409': { description: 'Conflict', ref: '#/components/schemas/ErrorResponse' },
  '422': {
    description: 'Unprocessable Entity',
    ref: '#/components/schemas/ErrorResponse',
  },
  '500': {
    description: 'Server error',
    ref: '#/components/schemas/ErrorResponse',
  },
};

for (const pathItem of Object.values(spec.paths ?? {})) {
  const item = pathItem as Record<string, unknown>;
  for (const method of HTTP_METHODS) {
    const operation = item[method] as Record<string, unknown> | undefined;
    if (!operation?.responses) continue;
    const responses = operation.responses as Record<string, unknown>;
    for (const [code, info] of Object.entries(STANDARD_ERRORS)) {
      if (!responses[code]) {
        if (code === '204') {
          responses[code] = { description: info.description };
        } else {
          responses[code] = {
            description: info.description,
            content: {
              'application/json': {
                schema: { $ref: info.ref },
              },
            },
          };
        }
      }
    }
  }
}

writeFileSync(
  OUTPUT,
  HEADER + stringify(spec, { sortMapEntries: true }),
  'utf8'
);

const operationCount = Object.values(spec.paths).reduce(
  (acc, item) =>
    acc +
    Object.keys(item as Record<string, unknown>).filter((key) =>
      ['get', 'post', 'put', 'patch', 'delete'].includes(key)
    ).length,
  0
);

console.log(
  `✅ openapi.yaml generado: ${Object.keys(spec.paths).length} paths, ${operationCount} operaciones.`
);
