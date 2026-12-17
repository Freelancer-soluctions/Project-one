#!/usr/bin/env node

// ============================================================================
// authz-ab.mjs — BOLA/BFLA dinámico A/B contra staging (Stage 7).
// Change `ci-stage7-api-security-testing`.
// ============================================================================
// Usa la misma matriz rol × endpoint × código de Stage 4
// (`e2e/security/authz-matrix.json`) con dos cuentas dedicadas A/B.
// Fail-closed: sin cuentas/credenciales, sin STAGING_URL o cualquier status
// inesperado (incluido 200 donde se espera 403) → exit 1.
// Vive en `e2e/security/` (fuera de `e2e/tests/`, no lo descubre Playwright).
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_MATRIX_PATH = path.join(HERE, 'authz-matrix.json');

const xmlEscape = (value) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

export function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const value = argv[i + 1];
    if (value !== undefined && !value.startsWith('--')) {
      args[token.slice(2)] = value;
      i += 1;
    } else {
      args[token.slice(2)] = 'true';
    }
  }
  return args;
}

export function extractAccessToken(payload) {
  const candidates = [payload?.data, payload];
  for (const candidate of candidates) {
    if (
      candidate &&
      typeof candidate === 'object' &&
      typeof candidate.accessToken === 'string' &&
      candidate.accessToken
    ) {
      return candidate.accessToken;
    }
    if (
      candidate &&
      typeof candidate === 'object' &&
      typeof candidate.token === 'string' &&
      candidate.token
    ) {
      return candidate.token;
    }
  }
  return null;
}

export function validateAuthzTargets({ stagingUrl, prodUrl }) {
  const errors = [];
  if (!stagingUrl) {
    errors.push('STAGING_URL ausente (fail-closed)');
    return { ok: false, errors };
  }
  let staging;
  try {
    staging = new URL(stagingUrl);
  } catch {
    errors.push('STAGING_URL inválida (fail-closed)');
    return { ok: false, errors };
  }
  if (prodUrl) {
    try {
      const prod = new URL(prodUrl);
      if (prod.origin === staging.origin) {
        errors.push('STAGING_URL coincide con PROD_URL (fail-closed)');
      }
    } catch {
      errors.push('PROD_URL inválida (fail-closed)');
    }
  }
  return { ok: errors.length === 0, errors, origin: staging.origin };
}

export function buildJunit(
  results,
  { generatedAt = new Date().toISOString() } = {}
) {
  const failures = results.filter((result) => !result.pass).length;
  const cases = results
    .map((result) => {
      const name = xmlEscape(
        `${result.id} [${result.account}] ${result.method} ${result.path} expected=${result.expected} actual=${result.actual}`
      );
      if (result.pass) {
        return `    <testcase name="${name}" classname="e2e.security.authz-ab" />`;
      }
      const detail = xmlEscape(
        result.error || `expected ${result.expected}, got ${result.actual}`
      );
      return `    <testcase name="${name}" classname="e2e.security.authz-ab">\n      <failure message="${detail}" />\n    </testcase>`;
    })
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<testsuites name="security-api-authz-ab" tests="${results.length}" failures="${failures}" timestamp="${xmlEscape(generatedAt)}">
  <testsuite name="security-api-authz-ab" tests="${results.length}" failures="${failures}">
${cases}
  </testsuite>
</testsuites>
`;
}

async function loginAccount({ baseUrl, email, password, fetchImpl = fetch }) {
  if (!email || !password) {
    return { ok: false, error: 'credenciales de cuenta ausentes' };
  }
  try {
    const response = await fetchImpl(`${baseUrl}/api/v1/auth/signin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    const token = extractAccessToken(payload);
    if (!response.ok || !token) {
      return {
        ok: false,
        status: response.status,
        error: `login falló (HTTP ${response.status}, token ${token ? 'sí' : 'no'})`,
      };
    }
    return { ok: true, token, status: response.status };
  } catch (error) {
    return {
      ok: false,
      error: `login error: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

/**
 * Ejecuta la matriz A/B y devuelve resultados + JUnit.
 *
 * @param {object} input
 * @param {string} input.baseUrl
 * @param {string} [input.prodUrl]
 * @param {Record<string, {email?: string, password?: string}>} input.accounts
 * @param {Array} input.matrix
 * @param {typeof fetch} [input.fetchImpl]
 * @param {string} [input.generatedAt]
 */
export async function runAuthzSuite({
  baseUrl,
  prodUrl = '',
  accounts = {},
  matrix = [],
  fetchImpl = fetch,
  generatedAt = new Date().toISOString(),
}) {
  const results = [];
  const target = validateAuthzTargets({ stagingUrl: baseUrl, prodUrl });
  if (!target.ok) {
    for (const error of target.errors) {
      results.push({
        id: 'TARGET-GUARD',
        account: 'n/a',
        role: 'n/a',
        method: 'N/A',
        path: 'N/A',
        expected: 'staging',
        actual: 'blocked',
        pass: false,
        error,
      });
    }
    return {
      ok: false,
      results,
      junitXml: buildJunit(results, { generatedAt }),
    };
  }

  const base = baseUrl.replace(/\/+$/, '');
  const tokens = { anonymous: null };
  for (const accountName of ['accountA', 'accountB']) {
    const creds = accounts[accountName] ?? {};
    const login = await loginAccount({
      baseUrl: base,
      email: creds.email,
      password: creds.password,
      fetchImpl,
    });
    tokens[accountName] = login.ok ? login.token : null;
    if (!login.ok) tokens[`${accountName}:error`] = login.error;
  }

  for (const row of matrix) {
    const token = tokens[row.account] ?? null;
    const loginError = tokens[`${row.account}:error`];
    if (row.account !== 'anonymous' && !token) {
      results.push({
        id: row.id,
        account: row.account,
        role: row.role,
        method: row.method,
        path: row.path,
        expected: row.expected,
        actual: 'NO_TOKEN',
        pass: false,
        error: loginError || 'token ausente (fail-closed)',
      });
      continue;
    }
    try {
      const headers = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const response = await fetchImpl(`${base}${row.path}`, {
        method: row.method,
        headers,
      });
      const actual = response.status;
      const pass = actual === row.expected;
      results.push({
        id: row.id,
        account: row.account,
        role: row.role,
        method: row.method,
        path: row.path,
        expected: row.expected,
        actual,
        pass,
        ...(pass
          ? {}
          : {
              error:
                actual === 200 && row.expected === 403
                  ? 'BOLA/BFLA: acceso no autorizado permitido (200 en vez de 403)'
                  : `esperado ${row.expected}, recibido ${actual}`,
            }),
      });
    } catch (error) {
      results.push({
        id: row.id,
        account: row.account,
        role: row.role,
        method: row.method,
        path: row.path,
        expected: row.expected,
        actual: 'ERROR',
        pass: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const ok = results.length > 0 && results.every((result) => result.pass);
  return {
    ok,
    results,
    junitXml: buildJunit(results, { generatedAt }),
  };
}

export function resolveAccountsFromEnv(env = process.env) {
  return {
    accountA: {
      email: env.E2E_SECURITY_USER_A_EMAIL || '',
      password: env.E2E_SECURITY_USER_A_PASSWORD || '',
    },
    accountB: {
      email: env.E2E_SECURITY_USER_B_EMAIL || '',
      password: env.E2E_SECURITY_USER_B_PASSWORD || '',
    },
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const matrixPath = args.matrix || DEFAULT_MATRIX_PATH;
  const reportsDir = args['reports-dir'] || path.join(HERE, '..', 'reports');
  let matrix = [];
  let matrixError = null;
  try {
    const parsed = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
    matrix = Array.isArray(parsed?.cases) ? parsed.cases : [];
    if (matrix.length === 0) matrixError = 'matriz de autorización vacía';
  } catch (error) {
    matrixError = `no se pudo leer matriz ${matrixPath}: ${error instanceof Error ? error.message : String(error)}`;
  }

  const result = matrixError
    ? {
        ok: false,
        results: [
          {
            id: 'MATRIX',
            account: 'n/a',
            role: 'n/a',
            method: 'N/A',
            path: matrixPath,
            expected: 'matrix',
            actual: 'ERROR',
            pass: false,
            error: matrixError,
          },
        ],
        junitXml: '',
      }
    : await runAuthzSuite({
        baseUrl: process.env.STAGING_URL || process.env.BASE_URL || '',
        prodUrl: process.env.PROD_URL || '',
        accounts: resolveAccountsFromEnv(process.env),
        matrix,
      });
  if (matrixError) {
    result.junitXml = buildJunit(result.results);
  }

  fs.mkdirSync(reportsDir, { recursive: true });
  fs.writeFileSync(
    path.join(reportsDir, 'junit-security-api-authz-ab.xml'),
    result.junitXml
  );
  fs.writeFileSync(
    path.join(reportsDir, 'security-api-authz-ab.json'),
    `${JSON.stringify({ ok: result.ok, results: result.results }, null, 2)}\n`
  );

  if (!result.ok) {
    console.error('❌ API security authz A/B (fail-closed):');
    for (const row of result.results.filter((entry) => !entry.pass)) {
      console.error(
        `   ${row.id}: ${row.account} ${row.method} ${row.path} -> ${row.actual} (esperado ${row.expected}) ${row.error ?? ''}`
      );
    }
    process.exit(1);
  }
  console.log(
    `✅ API security authz A/B OK (${result.results.length} casos permitidos/denegados)`
  );
  process.exit(0);
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}
