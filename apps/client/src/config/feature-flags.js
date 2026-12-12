// ============================================================================
// feature-flags.js — evaluación de feature flags en el cliente (fail-closed)
// (change `cd-stage6-feature-flags-init`)
// ============================================================================
// Contrato (docs/ci-cd/stage-6-feature-flags.md):
//
//   1. Todo flag nace OFF. Solo un `true` explícito del snapshot del entorno lo
//      enciende; nombre ausente o desconocido => OFF.
//   2. Inicialización fail-closed: variable ausente, JSON roto o proveedor
//      inalcanzable => todo OFF y la app renderiza igual. `initFeatureFlags`
//      NUNCA lanza.
//   3. El snapshot lo inyecta el build/despliegue en `VITE_FEATURE_FLAGS`
//      (JSON `{ "FEATURE_X": true }`). Es config pública del bundle: NO lleva
//      secretos (el SDK key del server jamás se expone al cliente).
//   4. `parseFlagSnapshot` y `createFlagClient` son puros: los dos caminos
//      (ON/OFF) se testean sin red ni proveedor.
// ============================================================================

/** Variable de entorno pública (build-time) con el snapshot JSON. */
export const FLAG_ENV_VAR = 'VITE_FEATURE_FLAGS';

/** Snapshot vacío: cualquier flag evalúa OFF. */
export const ALL_FLAGS_OFF = Object.freeze({});

function toSnapshot(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return ALL_FLAGS_OFF;
  }
  const flags = {};
  for (const [name, flagValue] of Object.entries(value)) {
    // Sin coerción: "true" (string), 1 o null jamás encienden un flag.
    if (flagValue === true || flagValue === false) {
      flags[name] = flagValue;
    }
  }
  return Object.freeze(flags);
}

/**
 * Convierte el snapshot JSON del entorno en un mapa de flags. Fail-closed:
 * entrada ausente, vacía, JSON inválido o no-objeto => snapshot vacío.
 *
 * @param {string | null | undefined} raw
 * @returns {Readonly<Record<string, boolean>>}
 */
export function parseFlagSnapshot(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return ALL_FLAGS_OFF;
  try {
    return toSnapshot(JSON.parse(raw));
  } catch {
    return ALL_FLAGS_OFF;
  }
}

/**
 * Crea un evaluador puro sobre un snapshot ya resuelto.
 *
 * @param {Readonly<Record<string, boolean>>} snapshot
 * @param {string} [provider]
 * @param {boolean} [ready]
 */
export function createFlagClient(snapshot, provider = 'env', ready = true) {
  const frozen = Object.freeze({ ...snapshot });
  return {
    provider,
    ready,
    /** `true` solo si el snapshot trae `true` explícito para `name`. */
    isEnabled(name) {
      return frozen[name] === true;
    },
    snapshot() {
      return frozen;
    },
    enabledFlags() {
      return Object.keys(frozen).filter((name) => frozen[name] === true);
    },
  };
}

function countEnabled(snapshot) {
  return Object.keys(snapshot).filter((name) => snapshot[name] === true).length;
}

// Instancia vigente. Arranca TODO OFF y se reemplaza en `initFeatureFlags`.
let activeClient = createFlagClient(ALL_FLAGS_OFF, 'env', false);

/**
 * Inicializa la evaluación de flags. NUNCA lanza: sin variable, con JSON roto
 * o con un proveedor que falla, la app arranca con todo OFF (fail-closed).
 *
 * @param {{ raw?: string | null | undefined, logger?: Pick<Console, 'info' | 'warn'> }} [options]
 */
export function initFeatureFlags(options = {}) {
  const raw = options.raw ?? import.meta.env?.VITE_FEATURE_FLAGS;
  const logger = options.logger ?? console;

  if (typeof raw !== 'string' || raw.trim() === '') {
    logger.warn(
      `Feature flags: ${FLAG_ENV_VAR} is not set; all flags default OFF (fail-closed)`
    );
    activeClient = createFlagClient(ALL_FLAGS_OFF, 'env', false);
    return activeClient;
  }

  const snapshot = parseFlagSnapshot(raw);
  logger.info(
    `Feature flags ready: provider=env flags=${Object.keys(snapshot).length} enabled=${countEnabled(snapshot)}`
  );
  activeClient = createFlagClient(snapshot, 'env', true);
  return activeClient;
}

/**
 * Fachada estable para componentes: siempre delega en la instancia vigente.
 * Uso: `if (featureFlags.isEnabled('FEATURE_X')) { ... }`.
 */
export const featureFlags = {
  isEnabled: (name) => activeClient.isEnabled(name),
  snapshot: () => activeClient.snapshot(),
  enabledFlags: () => activeClient.enabledFlags(),
  get provider() {
    return activeClient.provider;
  },
  get ready() {
    return activeClient.ready;
  },
};
