// ============================================================================
// rate-limit-load.js — contador 429 esperados vs inesperados por identidad
// (change `ci-stage8-security-rate-limit-load`).
// ============================================================================
// Módulo puro (sin imports de Node ni k6) para compartirlo entre load-test.js,
// el futuro spike test y las pruebas unitarias.
//
// - Endpoints con identidad (API): límite por identidad (cabecera/cookie) →
//   varias identidades; cada identidad recibe una tasa por debajo del límite.
// - Endpoints sin identidad (login/OTP): límite por IP → el generador usa una
//   sola IP y la tasa ofrecida queda por debajo del límite.
// - 429 esperado = tasa ofrecida >= límite (fuera de diseño); 429 inesperado =
//   dentro del límite (falla). 503 dentro del límite = inesperado (falla).
// - Exención: solo cabecera secreta en scope-down de STAGING, registrada en el
//   manifiesto; nunca por IP y nunca en producción.
// ============================================================================

/** Tope de seguridad de la tasa ofrecida respecto del límite (80%). */
export const SAFE_RATE_FACTOR = 0.8;

/**
 * Parsea `RATE_LIMIT_IDENTITIES` (JSON): lista de identidades de prueba.
 * Cada identidad debe tener `id` y al menos `headers` o `cookies`.
 *
 * @param {string|undefined} raw
 * @returns {Array<{id: string, headers?: Record<string, string>, cookies?: Record<string, string>}>}
 */
export function parseIdentities(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return [];
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('RATE_LIMIT_IDENTITIES debe ser JSON válido');
  }
  if (!Array.isArray(parsed)) {
    throw new Error('RATE_LIMIT_IDENTITIES debe ser un array JSON');
  }
  return parsed.map((identity, index) => {
    if (!identity || typeof identity !== 'object') {
      throw new Error(`Identidad ${index} inválida`);
    }
    const id = String(identity.id ?? identity.label ?? '').trim();
    if (!id) throw new Error(`Identidad ${index} sin id`);
    const headers =
      identity.headers && typeof identity.headers === 'object'
        ? identity.headers
        : undefined;
    const cookies =
      identity.cookies && typeof identity.cookies === 'object'
        ? identity.cookies
        : undefined;
    if (!headers && !cookies) {
      throw new Error(`Identidad ${id} sin headers ni cookies`);
    }
    return { id, headers, cookies };
  });
}

/**
 * Cabeceras de una identidad más la cabecera de exención (si aplica).
 * No incluye tokens en logs ni resúmenes; el resumen solo guarda `id`.
 *
 * @param {{id: string, headers?: Record<string, string>, cookies?: Record<string, string>}} identity
 * @param {Record<string, string>} [exemptionHeaders]
 * @returns {Record<string, string>}
 */
export function identityHeaders(identity, exemptionHeaders = {}) {
  const headers = { ...(identity?.headers ?? {}), ...exemptionHeaders };
  if (identity?.cookies) {
    const cookie = Object.entries(identity.cookies)
      .map(([key, value]) => `${key}=${value}`)
      .join('; ');
    if (cookie) {
      headers.Cookie = headers.Cookie ? `${headers.Cookie}; ${cookie}` : cookie;
    }
  }
  return headers;
}

/**
 * Construye la cabecera secreta de exención. Solo STAGING y solo por cabecera;
 * una exención por IP o fuera de staging es un error de configuración.
 *
 * @param {{headerName?: string, secret?: string, environment?: string}} input
 * @returns {Record<string, string>}
 */
export function buildExemptionHeader({
  headerName = '',
  secret = '',
  environment = '',
} = {}) {
  const name = String(headerName || '').trim();
  const value = String(secret || '');
  if (!name && !value) return {};
  if (!name || !value) {
    throw new Error(
      'Exención incompleta: cabecera secreta y secreto son obligatorios'
    );
  }
  if (environment !== 'staging') {
    throw new Error('Exención solo permitida en STAGING (nunca producción)');
  }
  if (/^(x-forwarded-for|forwarded|x-real-ip)$/i.test(name)) {
    throw new Error('Exención por IP prohibida (solo cabecera secreta)');
  }
  return { [name]: value };
}

/**
 * Plan de tasa segura y límites para la corrida legítima.
 * Garantiza que la tasa ofrecida por identidad (o por IP en anónimo) quede
 * estrictamente por debajo del límite configurado.
 *
 * @param {object} input
 * @param {boolean} [input.active]
 * @param {number} input.rate req/s deseada
 * @param {Array<object>} [input.identities]
 * @param {number} [input.identityLimit] máx. requests por ventana por identidad
 * @param {number} [input.anonLimit] máx. requests por ventana por IP
 * @param {number} [input.windowSeconds]
 */
export function resolveRateLimitPlan({
  active = false,
  rate = 20,
  identities = [],
  identityLimit = 100,
  anonLimit = 20,
  windowSeconds = 60,
} = {}) {
  const window = Number(windowSeconds) > 0 ? Number(windowSeconds) : 60;
  if (!active) {
    return {
      active: false,
      status: 'N/A',
      reason: 'staging sin rate-limit activo',
      mode: 'none',
      rate,
      windowSeconds: window,
      limit: null,
      offeredPerWindow: null,
      offeredPerIdentityPerWindow: null,
      identities: categoriesOf(identities),
    };
  }

  const hasIdentities = Array.isArray(identities) && identities.length > 0;
  if (hasIdentities) {
    const limit = positiveOrDefault(identityLimit, 100);
    const maxRate = (limit * SAFE_RATE_FACTOR * identities.length) / window;
    const effectiveRate = roundRate(
      Math.min(positiveOrDefault(rate, 20), maxRate)
    );
    const offeredPerIdentityPerWindow =
      (effectiveRate / identities.length) * window;
    return {
      active: true,
      status: 'PASS',
      mode: 'identity',
      identities: categoriesOf(identities),
      rate: effectiveRate,
      requestedRate: rate,
      windowSeconds: window,
      limit,
      offeredPerWindow: roundRate(offeredPerIdentityPerWindow),
      offeredPerIdentityPerWindow: roundRate(offeredPerIdentityPerWindow),
      belowLimit: offeredPerIdentityPerWindow < limit,
    };
  }

  // Sin identidad (login/OTP): límite por IP, generador de una sola IP.
  const limit = positiveOrDefault(anonLimit, 20);
  const maxRate = (limit * SAFE_RATE_FACTOR) / window;
  const effectiveRate = roundRate(
    Math.min(positiveOrDefault(rate, 20), maxRate)
  );
  const offeredPerWindow = effectiveRate * window;
  return {
    active: true,
    status: 'PASS',
    mode: 'anonymous-single-ip',
    identities: [],
    rate: effectiveRate,
    requestedRate: rate,
    windowSeconds: window,
    limit,
    offeredPerWindow: roundRate(offeredPerWindow),
    offeredPerIdentityPerWindow: roundRate(offeredPerWindow),
    singleIp: true,
    belowLimit: offeredPerWindow < limit,
  };
}

/**
 * Clasifica una respuesta HTTP dentro de la corrida legítima.
 *
 * @param {object} input
 * @param {number} input.status
 * @param {number} input.offeredPerWindow tasa ofrecida por identidad/IP en la ventana
 * @param {number} input.limit límite configurado en la ventana
 * @returns {'expected_429'|'unexpected_429'|'unexpected_503'|null}
 */
export function classifyStatus({ status, offeredPerWindow, limit }) {
  if (status === 429) {
    return Number(offeredPerWindow) >= Number(limit)
      ? 'expected_429'
      : 'unexpected_429';
  }
  if (status === 503) return 'unexpected_503';
  return null;
}

function positiveOrDefault(value, fallback) {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0 ? numeric : fallback;
}

function roundRate(value) {
  return Number(Number(value).toFixed(4));
}

function categoriesOf(identities) {
  return Array.isArray(identities)
    ? identities.map((identity) => identity.id)
    : [];
}
