// ============================================================================
// feature-flags.ts — evaluación de feature flags fail-closed
// (change `cd-stage6-feature-flags-init`)
// ============================================================================
// Contrato (docs/ci-cd/stage-6-feature-flags.md):
//
//   1. Todo flag nace OFF. Solo una entrada `true` EXPLÍCITA del snapshot del
//      entorno lo enciende; nombre ausente o desconocido => OFF.
//   2. Inicialización fail-closed: proveedor inalcanzable, timeout, JSON roto o
//      variable ausente => snapshot vacío (todo OFF) y la app sigue arrancando.
//      `initFeatureFlags` NUNCA lanza.
//   3. Evaluación por entorno: el snapshot lo inyecta el despliegue
//      (`FEATURE_FLAGS`, JSON `{ "FEATURE_X": true }`) o un `FlagProvider`
//      (adaptador LaunchDarkly/Unleash/OpenFeature). El repo no necesita SDK
//      para funcionar; el adaptador se enchufa sin cambiar los call-sites.
//   4. Los dos caminos (ON/OFF) son testeables: `parseFlagSnapshot` y
//      `createFlagEvaluator` son puros.
// ============================================================================

/** Variable de entorno con el snapshot JSON del entorno. */
export const FLAG_ENV_VAR = 'FEATURE_FLAGS';

/** Tiempo máximo que se espera a un proveedor externo en el arranque. */
export const DEFAULT_PROVIDER_TIMEOUT_MS = 2000;

export type FlagType = 'release' | 'experiment' | 'ops' | 'permission';

export type FlagSnapshot = Readonly<Record<string, boolean>>;

/** Snapshot vacío: cualquier flag evalúa OFF. */
export const ALL_FLAGS_OFF: FlagSnapshot = Object.freeze({});

/**
 * Adaptador de proveedor externo (LaunchDarkly, Unleash, OpenFeature...).
 *
 * `loadSnapshot` devuelve el estado completo del entorno. Si lanza o excede el
 * timeout, `initFeatureFlags` cae a todo OFF sin propagar el error.
 */
export interface FlagProvider {
  readonly name: string;
  loadSnapshot(): Promise<unknown>;
}

export interface FlagEvaluator {
  /** Proveedor que resolvió el snapshot (`env` o `provider.name`). */
  readonly provider: string;
  /** `true` si había fuente de flags; `false` si se arrancó sin ella. */
  readonly ready: boolean;
  /** `true` solo si el snapshot trae `true` explícito para `name`. */
  isEnabled(name: string): boolean;
  /** Copia inmutable-ish del snapshot vigente. */
  snapshot(): FlagSnapshot;
  /** Nombres de los flags encendidos (orden de inserción). */
  enabledFlags(): readonly string[];
}

export interface FlagInitOptions {
  /** Snapshot JSON crudo. Por defecto `process.env.FEATURE_FLAGS`. */
  raw?: string | null | undefined;
  /** Proveedor externo. Tiene prioridad sobre `raw`. */
  provider?: FlagProvider | undefined;
  /** Timeout del proveedor. Por defecto 2000 ms. */
  timeoutMs?: number | undefined;
  /** Logger mínimo; por defecto `console`. */
  logger?: Pick<Console, 'info' | 'warn'> | undefined;
}

function toSnapshot(value: unknown): FlagSnapshot {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return ALL_FLAGS_OFF;
  }
  const flags: Record<string, boolean> = {};
  for (const [name, flagValue] of Object.entries(
    value as Record<string, unknown>
  )) {
    // Valores que no son booleanos se descartan (=> OFF), no se coercen:
    // "false" (string), 1 o null jamás encienden un flag.
    if (flagValue === true || flagValue === false) {
      flags[name] = flagValue;
    }
  }
  return Object.freeze(flags);
}

/**
 * Convierte el snapshot JSON del entorno en un mapa de flags. Fail-closed:
 * entrada ausente, vacía, JSON inválido o no-objeto => snapshot vacío.
 */
export function parseFlagSnapshot(
  raw: string | null | undefined
): FlagSnapshot {
  if (typeof raw !== 'string' || raw.trim() === '') return ALL_FLAGS_OFF;
  try {
    return toSnapshot(JSON.parse(raw) as unknown);
  } catch {
    return ALL_FLAGS_OFF;
  }
}

/** Crea un evaluador puro sobre un snapshot ya resuelto. */
export function createFlagEvaluator(
  snapshot: FlagSnapshot,
  provider = 'env',
  ready = true
): FlagEvaluator {
  const frozen = Object.freeze({ ...snapshot });
  return {
    provider,
    ready,
    isEnabled(name: string): boolean {
      return frozen[name] === true;
    },
    snapshot(): FlagSnapshot {
      return frozen;
    },
    enabledFlags(): readonly string[] {
      return Object.keys(frozen).filter((name) => frozen[name] === true);
    },
  };
}

function countEnabled(snapshot: FlagSnapshot): number {
  return Object.keys(snapshot).filter((name) => snapshot[name] === true).length;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function loadProviderSnapshot(
  provider: FlagProvider,
  timeoutMs: number
): Promise<FlagSnapshot> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new Error(`flag provider '${provider.name}' timeout ${timeoutMs}ms`)
        ),
      timeoutMs
    );
  });
  try {
    const snapshot = await Promise.race([provider.loadSnapshot(), timeout]);
    return toSnapshot(snapshot);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/**
 * Inicializa la evaluación de flags. NUNCA lanza: cualquier fallo degrada a
 * todo OFF (fail-closed) para que el arranque del servidor no dependa del
 * proveedor de flags.
 */
export async function initFeatureFlags(
  options: FlagInitOptions = {}
): Promise<FlagEvaluator> {
  const logger = options.logger ?? console;
  const provider = options.provider;

  if (provider !== undefined) {
    try {
      const snapshot = await loadProviderSnapshot(
        provider,
        options.timeoutMs ?? DEFAULT_PROVIDER_TIMEOUT_MS
      );
      logger.info(
        `Feature flags ready: provider=${provider.name} flags=${Object.keys(snapshot).length} enabled=${countEnabled(snapshot)}`
      );
      return createFlagEvaluator(snapshot, provider.name, true);
    } catch (error) {
      logger.warn(
        `Feature flags init failed (provider=${provider.name}); all flags default OFF (fail-closed): ${errorMessage(error)}`
      );
      return createFlagEvaluator(ALL_FLAGS_OFF, provider.name, false);
    }
  }

  const raw = options.raw ?? process.env[FLAG_ENV_VAR];
  if (typeof raw !== 'string' || raw.trim() === '') {
    logger.warn(
      `Feature flags: ${FLAG_ENV_VAR} is not set; all flags default OFF (fail-closed)`
    );
    return createFlagEvaluator(ALL_FLAGS_OFF, 'env', false);
  }

  const snapshot = parseFlagSnapshot(raw);
  logger.info(
    `Feature flags ready: provider=env flags=${Object.keys(snapshot).length} enabled=${countEnabled(snapshot)}`
  );
  return createFlagEvaluator(snapshot, 'env', true);
}
