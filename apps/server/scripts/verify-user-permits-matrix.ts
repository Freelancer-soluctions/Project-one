import '../src/config/dotenv.js';

/**
 * Deploy-time verification for `server-fix-role-permits-authorization` task 1.1.
 *
 * Prints the real `userPermits × permissions × users` matrix of whatever
 * database `DATABASE_URL` points to. Run it against production before/at
 * deploy:
 *
 *   npm run verify:user-permits --workspace=apps/server
 *
 * Exit code:
 *   0 → `userPermits` is empty (fix is a runtime no-op; fail-closed preserved)
 *   2 → `userPermits` has rows: the owner MUST review the printed matrix and
 *       re-confirm the sign-off before deploying (then re-run with
 *       `--allow-non-empty` for the documented evidence log)
 */
const allowNonEmpty = process.argv.includes('--allow-non-empty');

const main = async (): Promise<void> => {
  // Silence Prisma query logging (development config) so stdout stays valid
  // JSON evidence for the sign-off record.
  if (process.env['NODE_ENV'] === 'development') {
    process.env['NODE_ENV'] = 'test';
  }
  // Dynamic import AFTER overriding NODE_ENV so the client is created silent.
  const { prisma } = await import('../src/config/db.js');

  try {
    const permits = await prisma.userPermits.findMany({
      include: {
        users: { include: { roles: true } },
        permissions: true,
      },
    });
    const users = await prisma.users.findMany({
      include: { roles: true, permits: true },
    });
    const permissions = await prisma.permissions.findMany({
      include: { userPermits: true },
    });

    const matrixRows = permits
      .map((permit) => ({
        userId: permit.userId,
        email: permit.users.email,
        roleCode: permit.users.roles.code,
        permissionCode: permit.permissions.code,
        permissionDescription: permit.permissions.description,
      }))
      .sort(
        (a, b) =>
          a.userId - b.userId ||
          a.permissionCode.localeCompare(b.permissionCode)
      );

    const usersWithoutPermits = users
      .filter((user) => user.permits.length === 0)
      .map((user) => ({
        userId: user.id,
        email: user.email,
        roleCode: user.roles.code,
        permits: 0,
      }))
      .sort((a, b) => a.userId - b.userId);

    const permissionsWithoutUsers = permissions
      .filter((permission) => permission.userPermits.length === 0)
      .map((permission) => ({
        code: permission.code,
        description: permission.description,
        users: 0,
      }))
      .sort((a, b) => a.code.localeCompare(b.code));

    console.log(
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          matrixRows,
          usersWithoutPermits,
          permissionsWithoutUsers,
        },
        null,
        2
      )
    );

    if (matrixRows.length > 0 && !allowNonEmpty) {
      console.error(
        `⚠️ userPermits has ${matrixRows.length} row(s): the fix is NOT a runtime no-op. ` +
          'Review the matrix above, re-confirm the product sign-off for these users, ' +
          'then re-run with --allow-non-empty to record the evidence.'
      );
      process.exitCode = 2;
    }
  } finally {
    await prisma.$disconnect();
  }
};

main().catch((error) => {
  console.error(
    'verify-user-permits-matrix failed:',
    error instanceof Error ? error.message : String(error)
  );
  process.exitCode = 1;
});
