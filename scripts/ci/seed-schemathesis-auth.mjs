#!/usr/bin/env node
/**
 * Seed de AUTORIZACIÓN para el target efímero de Schemathesis (change
 * `ci-schemathesis-blackbox`, tasks 0.4/1.5).
 *
 * `prisma/seed.ts` crea el admin y solo dos `userPermits`; sin el resto de
 * permisos, 69 operaciones responden 401/403 y el gate se teñiría de rojo por
 * entorno (y `missing_auth` haría fallar el run). Este script es idempotente y
 * solo se ejecuta contra la BD desechable del job, nunca contra datos reales.
 *
 * Uso (desde `apps/server`): node ../../scripts/ci/seed-schemathesis-auth.mjs
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

try {
  const admin = await prisma.users.findUnique({
    where: { email: 'admin@gmail.com' },
    select: { id: true },
  });
  if (!admin) {
    throw new Error(
      'admin@gmail.com no existe: ejecuta `npm run prisma-seed` antes'
    );
  }

  const permissions = await prisma.permissions.findMany({
    select: { id: true },
  });
  if (!permissions.length) {
    throw new Error('tabla permissions vacía: el seed no se aplicó');
  }

  const result = await prisma.userPermits.createMany({
    data: permissions.map((permission) => ({
      userId: admin.id,
      permissionId: permission.id,
    })),
    skipDuplicates: true,
  });
  console.log(
    `schemathesis seed: ${result.count} permisos concedidos al admin (total ${permissions.length})`
  );
} finally {
  await prisma.$disconnect();
}
