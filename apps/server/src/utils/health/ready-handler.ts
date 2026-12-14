// ============================================================================
// ready-handler.ts — handler de `GET /ready` (change
// `cd-stage6-deployment-smoke`)
// ============================================================================
// 200 solo si la DB responde y no hay migraciones pendientes. El body se
// limita a `{ status, timestamp }`: nunca expone detalles de DB ni el error.
// ============================================================================

import type { RequestHandler } from 'express';
import { isMigrationsApplied, type MigrationRow } from './migrations.js';

export interface ReadyLogger {
  warn(message: string, detail?: string): void;
}

/**
 * Crea el handler con la query inyectada (testeable sin DB).
 *
 * @param query consulta de migraciones pendientes
 * @param logger destino del warning (no se filtra al cliente)
 */
export function createReadyHandler(
  query: () => Promise<MigrationRow[]>,
  logger: ReadyLogger = console
): RequestHandler {
  return async (_req, res) => {
    let ready = false;
    try {
      ready = await isMigrationsApplied(query);
    } catch (error) {
      logger.warn(
        'Ready check: migrations/DB not ready',
        error instanceof Error ? error.message : String(error)
      );
    }
    res.status(ready ? 200 : 503).json({
      status: ready ? 'ready' : 'not_ready',
      timestamp: new Date().toISOString(),
    });
  };
}
