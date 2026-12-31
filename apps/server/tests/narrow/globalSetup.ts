/**
 * Vitest globalSetup para la integración estrecha (change `ci-stage2-narrow-integration`).
 *
 * Levanta un PostgreSQL efímero con Testcontainers, aplica las migraciones y
 * expone la URL a los tests con `provide('databaseUrl', ...)`. El teardown
 * devuelto detiene el contenedor al terminar la suite (éxito o fallo).
 *
 * Sin Docker NO se omiten los tests: se lanza un error de prerequisito claro,
 * porque un skip silencioso produciría un verde falso en Stage 2.
 */
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

/** Imagen pineada a la misma versión que CI/tests/preview (`postgres:16-alpine`). */
const POSTGRES_IMAGE = 'postgres:16-alpine';

type GlobalSetupContext = {
  provide: (key: 'databaseUrl', value: string) => void;
};

export default async function setup({ provide }: GlobalSetupContext) {
  let container: StartedPostgreSqlContainer;

  try {
    container = await new PostgreSqlContainer(POSTGRES_IMAGE)
      .withDatabase('project_one_narrow')
      .start();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      '[narrow-integration] Docker es un prerequisito y no está disponible. ' +
        'La suite NO se omite para evitar un verde falso. ' +
        `Detalle: ${message}`
    );
  }

  const databaseUrl = container.getConnectionUri();
  const prismaBin = require.resolve('prisma/build/index.js');
  const serverRoot = path.join(__dirname, '..', '..');

  const migration = spawnSync(
    process.execPath,
    [prismaBin, 'migrate', 'deploy'],
    {
      cwd: serverRoot,
      env: { ...process.env, DATABASE_URL: databaseUrl },
      encoding: 'utf8',
    }
  );

  if (migration.status !== 0) {
    await container.stop();
    throw new Error(
      '[narrow-integration] `prisma migrate deploy` falló contra el ' +
        `contenedor efímero (exit ${migration.status ?? 'null'}).\n` +
        `stdout:\n${migration.stdout ?? ''}\nstderr:\n${migration.stderr ?? ''}`
    );
  }

  // Seed de datos de referencia (roles, admin, eventTypes, …) para desbloquear
  // tests contra modelos con FK `createdBy` (change `ci-narrow-integration-gaps`,
  // tarea 1.2). `prisma/seed.ts` es idempotente (upsert + createMany skipDuplicates).
  const tsxCli = require.resolve('tsx/cli');
  const seed = spawnSync(
    process.execPath,
    [tsxCli, path.join('prisma', 'seed.ts')],
    {
      cwd: serverRoot,
      env: { ...process.env, DATABASE_URL: databaseUrl },
      encoding: 'utf8',
    }
  );

  if (seed.status !== 0) {
    await container.stop();
    throw new Error(
      '[narrow-integration] `prisma/seed.ts` falló contra el ' +
        `contenedor efímero (exit ${seed.status ?? 'null'}).\n` +
        `stdout:\n${seed.stdout ?? ''}\nstderr:\n${seed.stderr ?? ''}`
    );
  }

  provide('databaseUrl', databaseUrl);

  return async () => {
    await container.stop();
  };
}
