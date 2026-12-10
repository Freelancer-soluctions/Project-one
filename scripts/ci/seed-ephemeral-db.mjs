#!/usr/bin/env node
/**
 * Dueño ÚNICO del seed determinista del entorno efímero de Stage 4 (change
 * `ci-e2e-ephemeral-critical`, task 0.4b). Lo consumen:
 *
 *   - `schemathesis-blackbox` (capa negra OpenAPI)
 *   - `e2e-critical` (subset E2E de recorridos críticos)
 *
 * Aplica migraciones, ejecuta `prisma/seed.ts` y concede al admin sembrado
 * todos los permisos (necesario para que los journeys alcancen la lógica de
 * negocio en vez de morir en 403). Solo se ejecuta contra la BD desechable del
 * job; nunca contra una base real.
 *
 * Uso (desde `apps/server`): node ../../scripts/ci/seed-ephemeral-db.mjs
 */
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const serverDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../apps/server'
);
const repoRoot = path.resolve(serverDir, '../..');

function run(command, cwd = serverDir) {
  console.log(`\n$ ${command}`);
  execSync(command, { cwd, stdio: 'inherit', env: process.env }); // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
}

if (!process.env.DATABASE_URL) {
  console.error('::error::DATABASE_URL es obligatoria para el seed efímero');
  process.exit(1);
}

run('npx prisma migrate deploy');
run('npx tsx prisma/seed.ts');
run(`node ${path.join(repoRoot, 'scripts/ci/seed-schemathesis-auth.mjs')}`);

console.log('\n✅ Ephemeral DB migrated and seeded deterministically');
