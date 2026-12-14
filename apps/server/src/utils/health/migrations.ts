// ============================================================================
// migrations.ts — readiness de migraciones (change `cd-stage6-deployment-smoke`)
// ============================================================================
// `/ready` responde 200 solo si NO hay migraciones pendientes en
// `_prisma_migrations`. La consulta es raw (Prisma no expone la tabla) con
// timeout corto: DB caída, tabla ausente o timeout => NOT ready (503).
// ============================================================================

export interface MigrationRow {
  pending: number | bigint | string;
}

/** Timeout corto alineado con el smoke (1 s). */
export const READY_TIMEOUT_MS = 1000;

function timeoutAfter(ms: number): Promise<never> {
  return new Promise((_, reject) => {
    const timer = setTimeout(
      () => reject(new Error('ready check timeout')),
      ms
    );
    // No mantener vivo el proceso por el timer en tests/CLI.
    timer.unref?.();
  });
}

/**
 * Cuenta las migraciones pendientes (`finished_at IS NULL`). Un resultado
 * vacío cuenta como 0 (sin filas no hay pendientes).
 *
 * @throws si la query falla o supera `timeoutMs`
 */
export async function countPendingMigrations(
  query: () => Promise<MigrationRow[]>,
  timeoutMs: number = READY_TIMEOUT_MS
): Promise<number> {
  const rows = await Promise.race([query(), timeoutAfter(timeoutMs)]);
  const pending = rows?.[0]?.pending ?? 0;
  const value = Number(pending);
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`pending migrations count inválido: ${String(pending)}`);
  }
  return value;
}

/** `true` solo si la consulta funciona y no hay pendientes. */
export async function isMigrationsApplied(
  query: () => Promise<MigrationRow[]>,
  timeoutMs: number = READY_TIMEOUT_MS
): Promise<boolean> {
  return (await countPendingMigrations(query, timeoutMs)) === 0;
}
