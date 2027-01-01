// ============================================================================
// feature-flags.ts — evaluación de feature flags fail-closed
// (changes `cd-stage6-feature-flags-init` y `cd-stage11-feature-flag-kill-switch`)
// ============================================================================
// Contrato (docs/ci-cd/stage-6-feature-flags.md y
// docs/ci-cd/stage11-feature-flag-kill-switch.md):
//
//   1. Todo flag nace OFF. Solo una entrada `true` EXPLÍCITA del snapshot del
//      entorno lo enciende; nombre ausente o desconocido => OFF.
//   2. Inicialización fail-closed: proveedor inalcanzable, timeout, JSON roto o
//      variable ausente => snapshot vacío (todo OFF) y la app sigue arrancando.
//      `initFeatureFlags` NUNCA lanza.
//   3. Evaluación por entorno: el snapshot lo inyecta el despliegue
//      (`FEATURE_FLAGS`, JSON `{ "FEATURE_X": true }`) o un `FlagProvider`
//      (adaptador LaunchDarkly/Unleash). El repo no necesita SDK para
//      funcionar; el adaptador se enchufa sin cambiar los call-sites.
//   4. Los dos caminos (ON/OFF) son testeables: `parseFlagSnapshot` y
//      `createFlagEvaluator` son puros.
//
// Stage 11 (kill-switch):
//   - `createLiveFeatureFlags` sondea el proveedor (polling) y permite
//     refrescar sin redeploy; si el proveedor se cae, aplica la política por
//     flag: fail-closed por defecto (OFF), `fail-open` o
//     `cached-last-known-good` solo si el flag crítico la declara (ADR-002).
//   - Adaptadores incluidos: LaunchDarkly Developer (SDK key, polling
//     `/sdk/latest-all`) y Unleash OSS (client API `/api/client/features`).
//   - `initFeatureFlagsFromEnv` selecciona el proveedor por
//     `FEATURE_FLAG_PROVIDER` (`launchdarkly` | `unleash`); sin esa variable
//     mantiene el snapshot por entorno (`FEATURE_FLAGS`).
// ============================================================================

/** Variable de entorno con el snapshot JSON del entorno. */
export const FLAG_ENV_VAR = 'FEATURE_FLAGS';

/** Variable de entorno que selecciona proveedor externo. */
export const FLAG_PROVIDER_ENV_VAR = 'FEATURE_FLAG_PROVIDER';

/** Variable de entorno con políticas de respaldo JSON por flag. */
export const FLAG_FALLBACK_POLICIES_ENV_VAR = 'FEATURE_FLAG_FALLBACK_POLICIES';

/** Variable de entorno con el intervalo de polling (ms). */
export const FLAG_POLL_INTERVAL_ENV_VAR = 'FEATURE_FLAG_POLL_INTERVAL_MS';

/** Tiempo máximo que se espera a un proveedor externo en el arranque. */
export const DEFAULT_PROVIDER_TIMEOUT_MS = 2000;

/** Intervalo de polling por defecto (30 s): kill-switch sin redeploy. */
export const DEFAULT_POLL_INTERVAL_MS = 30000;

export type FlagType = 'release' | 'experiment' | 'ops' | 'permission';

export type FlagSnapshot = Readonly<Record<string, boolean>>;

/** Política de respaldo por flag cuando el proveedor no responde (ADR-002). */
export type FlagFallbackMode =
  | 'fail-closed'
  | 'fail-open'
  | 'cached-last-known-good';

export type FlagFallbackPolicies = Readonly<Record<string, FlagFallbackMode>>;

const FALLBACK_MODES: ReadonlySet<string> = new Set([
  'fail-closed',
  'fail-open',
  'cached-last-known-good',
]);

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

export interface LiveFlagEvaluator extends FlagEvaluator {
  /** `true` si el último fetch al proveedor fue exitoso. */
  readonly healthy: boolean;
  /** Re-lee el proveedor; nunca lanza. */
  refresh(): Promise<{ ok: boolean; error?: string }>;
  /** Detiene el polling. */
  stop(): void;
  /** ISO-8601 del último snapshot exitoso, o null. */
  lastUpdatedAt(): string | null;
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

export interface LiveFlagOptions {
  provider: FlagProvider;
  fallbackPolicies?: FlagFallbackPolicies | undefined;
  pollIntervalMs?: number | undefined;
  timeoutMs?: number | undefined;
  logger?: Pick<Console, 'info' | 'warn'> | undefined;
  /** `false` desactiva el timer de polling (tests/manual). */
  autoPoll?: boolean | undefined;
}

export interface LiveFlagEnvOptions {
  env?: NodeJS.ProcessEnv | Readonly<Record<string, string | undefined>>;
  fetchImpl?: typeof fetch | undefined;
  timeoutMs?: number | undefined;
  pollIntervalMs?: number | undefined;
  autoPoll?: boolean | undefined;
  logger?: Pick<Console, 'info' | 'warn'> | undefined;
}

export type FetchLike = typeof fetch;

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

/**
 * Normaliza políticas de respaldo por flag (ADR-002). Entradas inválidas se
 * descartan: un flag sin política explícita queda `fail-closed` (OFF).
 */
export function normalizeFallbackPolicies(
  input: unknown
): FlagFallbackPolicies {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    return Object.freeze({});
  }
  const out: Record<string, FlagFallbackMode> = {};
  for (const [name, mode] of Object.entries(input as Record<string, unknown>)) {
    if (typeof mode === 'string' && FALLBACK_MODES.has(mode)) {
      out[name] = mode as FlagFallbackMode;
    }
  }
  return Object.freeze(out);
}

/** Parsea `FEATURE_FLAG_FALLBACK_POLICIES` (JSON) de forma fail-closed. */
export function parseFallbackPolicies(
  raw: string | null | undefined
): FlagFallbackPolicies {
  if (typeof raw !== 'string' || raw.trim() === '') return Object.freeze({});
  try {
    return normalizeFallbackPolicies(JSON.parse(raw) as unknown);
  } catch {
    return Object.freeze({});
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
  let settleTimeout: (() => void) | undefined;
  const timeout = new Promise<never>((resolve, reject) => {
    settleTimeout = resolve as () => void;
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
    settleTimeout?.();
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

/**
 * Evaluador vivo (kill-switch sin redeploy): mantiene el último snapshot sano y
 * sondea el proveedor cada `pollIntervalMs`. Si el proveedor falla:
 *   - flags sin política (o `fail-closed`) => OFF;
 *   - `fail-open` => ON (solo flags críticos que lo declaran);
 *   - `cached-last-known-good` => último valor conocido (OFF si nunca hubo).
 * `refresh()` y `isEnabled()` nunca lanzan.
 */
function computeEffectiveSnapshot(
  healthy: boolean,
  currentSnapshot: FlagSnapshot,
  knownSnapshot: FlagSnapshot,
  policies: FlagFallbackPolicies
): FlagSnapshot {
  if (healthy) return currentSnapshot;
  const names = new Set<string>([
    ...Object.keys(currentSnapshot),
    ...Object.keys(knownSnapshot),
    ...Object.keys(policies),
  ]);
  const out: Record<string, boolean> = {};
  for (const name of names) {
    const mode = policies[name] ?? 'fail-closed';
    if (mode === 'fail-open') {
      out[name] = true;
    } else if (mode === 'cached-last-known-good') {
      out[name] = knownSnapshot[name] === true;
    } else {
      out[name] = false;
    }
  }
  return Object.freeze(out);
}

export async function createLiveFeatureFlags(
  options: LiveFlagOptions
): Promise<LiveFlagEvaluator> {
  const logger = options.logger ?? console;
  const provider = options.provider;
  const timeoutMs = options.timeoutMs ?? DEFAULT_PROVIDER_TIMEOUT_MS;
  const pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  const policies = normalizeFallbackPolicies(options.fallbackPolicies ?? {});

  let currentSnapshot: FlagSnapshot = ALL_FLAGS_OFF;
  let knownSnapshot: FlagSnapshot = ALL_FLAGS_OFF;
  let healthy = false;
  let ready = false;
  let lastUpdated: string | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;

  const effectiveSnapshot = (): FlagSnapshot =>
    computeEffectiveSnapshot(healthy, currentSnapshot, knownSnapshot, policies);

  const refresh = async (): Promise<{ ok: boolean; error?: string }> => {
    try {
      const snapshot = await loadProviderSnapshot(provider, timeoutMs);
      currentSnapshot = snapshot;
      knownSnapshot = snapshot;
      healthy = true;
      ready = true;
      lastUpdated = new Date().toISOString();
      logger.info(
        `Feature flags refreshed: provider=${provider.name} flags=${Object.keys(snapshot).length} enabled=${countEnabled(snapshot)}`
      );
      return { ok: true };
    } catch (error) {
      healthy = false;
      const message = errorMessage(error);
      logger.warn(
        `Feature flags refresh failed (provider=${provider.name}); applying fail-closed/fallback policies per flag: ${message}`
      );
      return { ok: false, error: message };
    }
  };

  await refresh();

  if (options.autoPoll !== false && pollIntervalMs > 0) {
    timer = setInterval(() => {
      void refresh();
    }, pollIntervalMs);
    if (typeof timer.unref === 'function') timer.unref();
  }

  return {
    provider: provider.name,
    get ready(): boolean {
      return ready;
    },
    get healthy(): boolean {
      return healthy;
    },
    isEnabled(name: string): boolean {
      return effectiveSnapshot()[name] === true;
    },
    snapshot(): FlagSnapshot {
      return effectiveSnapshot();
    },
    enabledFlags(): readonly string[] {
      const snapshot = effectiveSnapshot();
      return Object.keys(snapshot).filter((name) => snapshot[name] === true);
    },
    refresh,
    stop(): void {
      if (timer !== undefined) {
        clearInterval(timer);
        timer = undefined;
      }
    },
    lastUpdatedAt(): string | null {
      return lastUpdated;
    },
  };
}

async function fetchJson(
  fetchImpl: FetchLike,
  url: string,
  headers: Record<string, string>,
  timeoutMs: number
): Promise<unknown> {
  const controller = new AbortController();
  const abortTimer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return (await response.json()) as unknown;
  } finally {
    clearTimeout(abortTimer);
  }
}

/**
 * Interpreta la respuesta de polling de LaunchDarkly (`/sdk/latest-all`).
 * Fail-closed: un flag está ON solo si `on === true` y la variación por
 * defecto (`fallthrough`) es booleana `true`. Sin evaluación de reglas por
 * usuario/segmento: para kill-switch el flag es un booleano global por entorno.
 */
function parseLaunchDarklyFlag(rawFlag: unknown): boolean {
  if (rawFlag === null || typeof rawFlag !== 'object') return false;
  const flag = rawFlag as Record<string, unknown>;
  if (flag['on'] !== true) return false;
  const variations = flag['variations'];
  const fallthrough = flag['fallthrough'];
  const variationIndex =
    fallthrough && typeof fallthrough === 'object'
      ? (fallthrough as Record<string, unknown>)['variation']
      : undefined;
  if (
    !Array.isArray(variations) ||
    typeof variationIndex !== 'number' ||
    variationIndex < 0 ||
    variationIndex >= variations.length
  ) {
    return false;
  }
  const variation = variations[variationIndex];
  if (
    variation === null ||
    typeof variation !== 'object' ||
    (variation as Record<string, unknown>)['value'] !== true
  ) {
    return false;
  }
  return true;
}

export function parseLaunchDarklySnapshot(payload: unknown): FlagSnapshot {
  if (
    payload === null ||
    typeof payload !== 'object' ||
    Array.isArray(payload)
  ) {
    return ALL_FLAGS_OFF;
  }
  const flags = (payload as Record<string, unknown>)['flags'];
  if (flags === null || typeof flags !== 'object' || Array.isArray(flags)) {
    return ALL_FLAGS_OFF;
  }
  const out: Record<string, boolean> = {};
  for (const [key, rawFlag] of Object.entries(
    flags as Record<string, unknown>
  )) {
    out[key] = parseLaunchDarklyFlag(rawFlag);
  }
  return Object.freeze(out);
}

export interface LaunchDarklyProviderOptions {
  sdkKey: string;
  baseUrl?: string | undefined;
  fetchImpl?: FetchLike | undefined;
  timeoutMs?: number | undefined;
}

/**
 * Proveedor LaunchDarkly Developer por polling HTTP (`GET /sdk/latest-all`).
 * La SDK key es un secreto del servidor (nunca en el cliente). Fail-closed: si
 * la key está vacía o la respuesta no es 2xx, `loadSnapshot` lanza y el
 * evaluador aplica la política de respaldo.
 */
export function createLaunchDarklyProvider(
  options: LaunchDarklyProviderOptions
): FlagProvider {
  const baseUrl = (options.baseUrl ?? 'https://sdk.launchdarkly.com').replace(
    /\/+$/,
    ''
  );
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const timeoutMs = options.timeoutMs ?? DEFAULT_PROVIDER_TIMEOUT_MS;
  return {
    name: 'launchdarkly',
    async loadSnapshot(): Promise<unknown> {
      const sdkKey = options.sdkKey;
      if (typeof sdkKey !== 'string' || sdkKey.trim() === '') {
        throw new Error('LAUNCHDARKLY_SDK_KEY is not set');
      }
      const payload = await fetchJson(
        fetchImpl,
        `${baseUrl}/sdk/latest-all`,
        {
          Authorization: sdkKey.trim(),
          Accept: 'application/json',
        },
        timeoutMs
      );
      return parseLaunchDarklySnapshot(payload);
    },
  };
}

/** Interpreta `GET /api/client/features` de Unleash OSS. Fail-closed. */
export function parseUnleashSnapshot(payload: unknown): FlagSnapshot {
  if (
    payload === null ||
    typeof payload !== 'object' ||
    Array.isArray(payload)
  ) {
    return ALL_FLAGS_OFF;
  }
  const features = (payload as Record<string, unknown>)['features'];
  if (!Array.isArray(features)) return ALL_FLAGS_OFF;
  const out: Record<string, boolean> = {};
  for (const feature of features) {
    if (feature === null || typeof feature !== 'object') continue;
    const record = feature as Record<string, unknown>;
    const name = record['name'];
    if (typeof name !== 'string' || name.trim() === '') continue;
    out[name] = record['enabled'] === true;
  }
  return Object.freeze(out);
}

export interface UnleashProviderOptions {
  url: string;
  apiToken?: string | undefined;
  fetchImpl?: FetchLike | undefined;
  timeoutMs?: number | undefined;
}

/**
 * Proveedor Unleash OSS (fallback self-hosted) por client API
 * (`GET /api/client/features`). Token de cliente en `Authorization` si existe.
 */
export function createUnleashProvider(
  options: UnleashProviderOptions
): FlagProvider {
  const baseUrl = options.url.replace(/\/+$/, '');
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const timeoutMs = options.timeoutMs ?? DEFAULT_PROVIDER_TIMEOUT_MS;
  return {
    name: 'unleash',
    async loadSnapshot(): Promise<unknown> {
      if (typeof options.url !== 'string' || baseUrl === '') {
        throw new Error('UNLEASH_URL is not set');
      }
      const headers: Record<string, string> = {
        Accept: 'application/json',
      };
      if (
        typeof options.apiToken === 'string' &&
        options.apiToken.trim() !== ''
      ) {
        headers['Authorization'] = options.apiToken.trim();
      }
      const payload = await fetchJson(
        fetchImpl,
        `${baseUrl}/api/client/features`,
        headers,
        timeoutMs
      );
      return parseUnleashSnapshot(payload);
    },
  };
}

/**
 * Construye el proveedor externo según `FEATURE_FLAG_PROVIDER`. Sin variable
 * (o valor desconocido) devuelve `undefined`: se usa el snapshot por entorno.
 */
export function createFlagProviderFromEnv(
  env:
    | NodeJS.ProcessEnv
    | Readonly<Record<string, string | undefined>> = process.env,
  deps: {
    fetchImpl?: FetchLike | undefined;
    timeoutMs?: number | undefined;
  } = {}
): FlagProvider | undefined {
  const provider = String(env[FLAG_PROVIDER_ENV_VAR] ?? '')
    .trim()
    .toLowerCase();
  if (provider === 'launchdarkly') {
    return createLaunchDarklyProvider({
      sdkKey: String(env['LAUNCHDARKLY_SDK_KEY'] ?? ''),
      baseUrl: env['LAUNCHDARKLY_BASE_URL'] || undefined,
      fetchImpl: deps.fetchImpl,
      timeoutMs: deps.timeoutMs,
    });
  }
  if (provider === 'unleash') {
    return createUnleashProvider({
      url: String(env['UNLEASH_URL'] ?? ''),
      apiToken: env['UNLEASH_API_TOKEN'],
      fetchImpl: deps.fetchImpl,
      timeoutMs: deps.timeoutMs,
    });
  }
  return undefined;
}

/**
 * Punto de arranque para el server: usa proveedor externo si
 * `FEATURE_FLAG_PROVIDER` está configurado (live + polling, kill-switch sin
 * redeploy); si no, mantiene el snapshot `FEATURE_FLAGS` de Stage 6. Nunca
 * lanza.
 */
export async function initFeatureFlagsFromEnv(
  options: LiveFlagEnvOptions = {}
): Promise<FlagEvaluator> {
  const env = options.env ?? process.env;
  const logger = options.logger ?? console;
  const providerName = String(env[FLAG_PROVIDER_ENV_VAR] ?? '')
    .trim()
    .toLowerCase();
  if (providerName !== 'launchdarkly' && providerName !== 'unleash') {
    if (providerName !== '') {
      logger.warn(
        `Feature flags: unknown ${FLAG_PROVIDER_ENV_VAR}=${providerName}; using ${FLAG_ENV_VAR} snapshot (fail-closed)`
      );
    }
    return initFeatureFlags({ raw: env[FLAG_ENV_VAR], logger });
  }
  const provider = createFlagProviderFromEnv(env, {
    fetchImpl: options.fetchImpl,
    timeoutMs: options.timeoutMs,
  });
  if (provider === undefined) {
    return initFeatureFlags({ raw: env[FLAG_ENV_VAR], logger });
  }
  const parsedInterval = Number(env[FLAG_POLL_INTERVAL_ENV_VAR]);
  const pollIntervalMs =
    options.pollIntervalMs ??
    (Number.isFinite(parsedInterval) && parsedInterval > 0
      ? parsedInterval
      : DEFAULT_POLL_INTERVAL_MS);
  const fallbackPolicies = parseFallbackPolicies(
    env[FLAG_FALLBACK_POLICIES_ENV_VAR]
  );
  return createLiveFeatureFlags({
    provider,
    fallbackPolicies,
    pollIntervalMs,
    timeoutMs: options.timeoutMs,
    logger,
    autoPoll: options.autoPoll,
  });
}
