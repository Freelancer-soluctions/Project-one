import type { PrismaClient } from '@prisma/client';

/**
 * Tablas que NO se truncan: migraciones y datos de referencia del seed
 * (roles, admin user, eventTypes, permisos, estados, etc.). Mantener las
 * referencias evita violaciones de FK en tests que usan `createdBy: 1`.
 */
/** Emails de los usuarios de seed que se conservan entre tests. */
const SEED_USER_EMAILS = ['admin@gmail.com', 'user2@gmail.com'];

// Nota: `events` se seedea en globalSetup pero NO se protege: los tests de
// soft-delete necesitan la tabla limpia y re-crean sus entidades con factories.
const PROTECTED_TABLES = new Set([
  '_prisma_migrations',
  'roles',
  'userStatus',
  'eventTypes',
  'permissions',
  'noteColumns',
  'hashtags',
  'newsStatus',
  'productStatus',
  'users',
]);

/**
 * Resetea las tablas de aplicación con `TRUNCATE ... RESTART IDENTITY CASCADE`
 * (change `ci-narrow-integration-gaps`, tarea 2.2). Excluye `_prisma_migrations`
 * y los datos de referencia del seed.
 */
export async function resetTables(prisma: PrismaClient): Promise<void> {
  const rows = await prisma.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public'
  `;
  const tables = rows
    .map((row) => row.tablename)
    .filter((table) => !PROTECTED_TABLES.has(table));

  if (tables.length === 0) return;

  const quoted = tables
    .map((table) => `"${table.replace(/"/g, '""')}"`)
    .join(', ');
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE ${quoted} RESTART IDENTITY CASCADE`
  );

  // `users` se protege por los usuarios de seed (admin/user2), pero los creados
  // por `createTestUser` sí deben limpiarse para que los conteos sean fiables.
  await prisma.users.deleteMany({
    where: { email: { notIn: SEED_USER_EMAILS } },
  });
}
