#!/usr/bin/env node

// ============================================================================
// stage10-production-smoke.mjs — Production Smoke Tests Stage 10
// (change `cd-stage10-production-smoke`).
// ============================================================================
// Reglas:
//   1. El smoke corre despues del 100% promovido y de la invalidacion de CDN
//      (D1, D11). Precondicion explicita; un fallo advisory de CDN (exit 0 con
//      verdict ADVISORY) no salta ni bloquea falsamente el gate.
//   2. Suite = subconjunto `@smoke-prod` solo lectura; guard estatico
//      anti-escritura: falla si un spec `@smoke-prod` contiene acciones de
//      escritura (create/persist/charge/notify y variantes ES, metodos HTTP de
//      escritura) (D2).
//   3. Identidad dedicada de solo lectura via secretos de repo
//      (`SMOKE_PROD_EMAIL`/`SMOKE_PROD_PASSWORD`), nunca la cuenta admin o de
//      cliente (D3, D5).
//   4. Trafico marcado con header/User-Agent propio para excluirlo de KPI/SLO
//      (D4).
//   5. Timeout total 2-5 min (120..300 s), fail-fast (D6).
//   6. Reintentos 0; un test flaky se registra como ADVERTENCIA visible (D7).
//   7. Evidencia JUnit + traces como artifact, referenciada por el Deployment
//      event record (D8).
//   8. Fallo -> Auto-rollback [FF] (blue-green: scaleDownDelaySeconds >
//      smoke + CDN; canary: probado en staging) o roll-forward [F1] si revertir
//      ya no es seguro (D9).
//
// Uso:
//   node scripts/ci/stage10-production-smoke.mjs --mode guard \
//     [--specs e2e/tests] [--config e2e/playwright.smoke-prod.config.js] \
//     [--timeout-seconds 180] [--out stage10-reports/production-smoke-guard.json]
//   node scripts/ci/stage10-production-smoke.mjs --mode precondition \
//     [--needs-file needs.json] [--cdn-report <file>] [--rollout-weight 100] \
//     [--out stage10-reports/smoke-precondition.json]
//   node scripts/ci/stage10-production-smoke.mjs --mode result \
//     --exit-code success|failure|skipped [--junit <junit.xml>] \
//     [--traces-dir <dir>] [--evidence-ref <ref>] \
//     [--out stage10-reports/smoke-prod-result.json]
//   node scripts/ci/stage10-production-smoke.mjs --mode action \
//     [--strategy blue-green|canary] [--scale-down-delay-seconds 30] \
//     [--smoke-duration-seconds 180] [--cdn-duration-seconds 60] \
//     [--canary-rollback-proven true|false] [--rollback-safe true|false] \
//     [--dry-run] [--out stage10-reports/smoke-prod-action.json]
// Exit 0 PASS, 1 FAIL, 2 error de uso/escritura.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const REPORT_KIND = 'stage10-production-smoke';
export const PRECONDITION_KIND = 'stage10-production-smoke-precondition';
export const RESULT_KIND = 'stage10-production-smoke-result';
export const ACTION_KIND = 'stage10-production-smoke-action';
export const SMOKE_PROD_TAG = '@smoke-prod';
export const MIN_TIMEOUT_SECONDS = 120;
export const MAX_TIMEOUT_SECONDS = 300;
export const TRAFFIC_HEADER = 'X-Smoke-Prod';
export const TRAFFIC_USER_AGENT = 'project-one-smoke-prod/1.0';
export const ACCEPTED_CDN_VERDICTS = ['PASS', 'N/A', 'ADVISORY'];
export const WRITE_ACTIONS = [
  {
    name: 'http-write-method',
    pattern: /method\s*:\s*['"](?:POST|PUT|PATCH|DELETE)['"]/i,
  },
  { name: 'request-write-call', pattern: /\.(?:post|put|patch|delete)\s*\(/ },
  {
    name: 'domain-write',
    pattern:
      /\b(?:create|crear|crea|persist|persistir|charge|cobrar|notify|notificar|guardar|save)/i,
  },
];

function normalizeText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** Quita comentarios (// y bloque) para no marcar texto documental. */
export function stripComments(source) {
  return String(source ?? '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

/** Busca acciones de escritura en un spec (D2). Devuelve coincidencias. */
export function findWriteActions(source) {
  const clean = stripComments(source);
  const lines = clean.split(/\r?\n/);
  const matches = [];
  for (let index = 0; index < lines.length; index += 1) {
    for (const action of WRITE_ACTIONS) {
      const found = action.pattern.exec(lines[index]);
      if (found) {
        matches.push({
          line: index + 1,
          pattern: action.name,
          match: found[0].slice(0, 80),
        });
      }
    }
  }
  return matches;
}

/**
 * Descubre los specs `@smoke-prod` y aplica el guard anti-escritura. Si no
 * hay ningun spec `@smoke-prod` -> FAIL (fail-closed).
 */
export function evaluateSpecGuard({ files = [] } = {}) {
  const errors = [];
  const warnings = [];
  const specs = [];
  for (const file of Array.isArray(files) ? files : []) {
    if (!isPlainObject(file)) continue;
    const filePath = normalizeText(file.path);
    const content = String(file.content ?? '');
    if (!content.includes(SMOKE_PROD_TAG)) continue;
    const matches = findWriteActions(content);
    specs.push({
      path: filePath,
      writeActions: matches,
      ok: matches.length === 0,
    });
    for (const match of matches) {
      errors.push(
        `spec @smoke-prod con accion de escritura: ${filePath}:${match.line} [${match.pattern}] "${match.match}" (fail-closed)`
      );
    }
  }
  if (specs.length === 0) {
    errors.push(
      `sin specs ${SMOKE_PROD_TAG} en el arbol: el smoke de produccion no tiene suite (fail-closed)`
    );
  }
  return {
    kind: REPORT_KIND,
    verdict: errors.length === 0 ? 'PASS' : 'FAIL',
    specs,
    errors,
    warnings,
  };
}

/** Valida la config de Playwright para el smoke de produccion (D2, D4, D6, D7). */
export function evaluatePlaywrightConfig({ configText = '' } = {}) {
  const text = String(configText ?? '');
  const checks = [
    ['grep @smoke-prod', /@smoke-prod/.test(text)],
    ['retries: 0', /retries\s*:\s*0\b/.test(text)],
    [
      "trace: 'retain-on-failure'",
      /trace\s*:\s*['"]retain-on-failure['"]/.test(text),
    ],
    ['reporter junit', /['"]junit['"]/.test(text)],
    ['globalTimeout', /globalTimeout\s*:/.test(text)],
    ['fail-fast (maxFailures)', /maxFailures\s*:\s*1\b/.test(text)],
    ['marca de trafico X-Smoke-Prod', /X-Smoke-Prod/.test(text)],
    ['sin webServer (ruta publica real)', !/webServer\s*:\s*\[/.test(text)],
  ];
  const errors = [];
  for (const [label, ok] of checks) {
    if (!ok) errors.push(`config Playwright @smoke-prod: falta ${label}`);
  }
  return { verdict: errors.length === 0 ? 'PASS' : 'FAIL', errors, checks };
}

/** Identidad dedicada de solo lectura (D3, D5): nunca admin/cliente. */
export function evaluateIdentity({
  email = '',
  password = '',
  adminEmail = '',
} = {}) {
  const errors = [];
  const mail = normalizeText(email).toLowerCase();
  const pass = normalizeText(password);
  const admin = normalizeText(adminEmail).toLowerCase();
  if (!mail) {
    errors.push(
      'SMOKE_PROD_EMAIL ausente: se exige identidad dedicada de solo lectura (fail-closed)'
    );
  }
  if (!pass) {
    errors.push(
      'SMOKE_PROD_PASSWORD ausente: se exige identidad dedicada de solo lectura (fail-closed)'
    );
  }
  if (mail && admin && mail === admin) {
    errors.push(
      'SMOKE_PROD_EMAIL coincide con E2E_ADMIN_EMAIL: el smoke de produccion nunca usa la cuenta admin/cliente (fail-closed)'
    );
  }
  return {
    verdict: errors.length === 0 ? 'PASS' : 'FAIL',
    identity: mail || null,
    errors,
  };
}

/** Trafico marcado (D4): header y User-Agent propios obligatorios. */
export function evaluateTrafficMarker({
  headerName = '',
  headerValue = '',
  userAgent = '',
  release = 'true',
  service = 'project-one',
} = {}) {
  const errors = [];
  const name = normalizeText(headerName);
  const value = normalizeText(headerValue);
  const ua = normalizeText(userAgent);
  if (!name) errors.push('header de trafico marcado ausente (fail-closed)');
  if (!value) errors.push('valor del header de trafico marcado ausente');
  if (!ua.includes('smoke-prod')) {
    errors.push(
      `User-Agent sin marca smoke-prod: "${ua || '(vacio)'}" (fail-closed)`
    );
  }
  if (
    name &&
    (!/^X-Smoke-Prod/i.test(name) ||
      authorizeMarker({ name, value, release, service }) === false)
  ) {
    errors.push(
      `trafico no marcado con los valores esperados (${TRAFFIC_HEADER}=${release}, servicio ${service})`
    );
  }
  return {
    verdict: errors.length === 0 ? 'PASS' : 'FAIL',
    marker: {
      header: name || null,
      value: value || null,
      userAgent: ua || null,
    },
    errors,
  };
}

function authorizeMarker({ name, value, release, service }) {
  return (
    name.toLowerCase() === TRAFFIC_HEADER.toLowerCase() &&
    value === 'true' &&
    release === 'true' &&
    Boolean(service)
  );
}

/** Timeout total 2-5 min (D6). */
export function evaluateTimeout({ timeoutSeconds = 180 } = {}) {
  const parsed = Number(timeoutSeconds);
  if (
    !Number.isFinite(parsed) ||
    !Number.isInteger(parsed) ||
    parsed < MIN_TIMEOUT_SECONDS ||
    parsed > MAX_TIMEOUT_SECONDS
  ) {
    return {
      verdict: 'FAIL',
      timeoutSeconds: null,
      errors: [
        `timeout total invalido: "${timeoutSeconds}" (rango ${MIN_TIMEOUT_SECONDS}-${MAX_TIMEOUT_SECONDS} s, fail-closed)`,
      ],
    };
  }
  return {
    verdict: 'PASS',
    timeoutSeconds: parsed,
    errors: [],
  };
}

/**
 * Precondicion (D1, D11): 100% promovido Y paso CDN completado. Un fallo
 * advisory de CDN (verdict ADVISORY, exit 0) no salta ni bloquea el gate.
 */
export function evaluatePrecondition({
  needs = {},
  cdnReport = null,
  rolloutWeight = 100,
} = {}) {
  const errors = [];
  const warnings = [];
  const cdnNeed = isPlainObject(needs)
    ? needs['cd-stage10-cdn-invalidation']
    : undefined;
  if (!isPlainObject(cdnNeed)) {
    errors.push(
      'needs no contiene cd-stage10-cdn-invalidation: no se puede verificar la precondicion CDN (fail-closed)'
    );
  } else if (cdnNeed.result !== 'success') {
    errors.push(
      `paso CDN no completado: cd-stage10-cdn-invalidation.result=${cdnNeed.result ?? 'missing'} (fail-closed)`
    );
  }
  const weight = Number(rolloutWeight);
  if (!Number.isFinite(weight) || weight !== 100) {
    errors.push(
      `rollout no esta al 100% (${rolloutWeight}): el smoke solo corre tras el 100% promovido (D1)`
    );
  }
  let cdnVerdict = null;
  if (isPlainObject(cdnReport)) {
    cdnVerdict = normalizeText(cdnReport.verdict) || null;
    if (cdnVerdict === 'FAIL') {
      errors.push('reporte CDN FAIL: precondicion de CDN no cumplida');
    } else if (cdnVerdict && !ACCEPTED_CDN_VERDICTS.includes(cdnVerdict)) {
      errors.push(`verdict CDN desconocido: "${cdnVerdict}" (fail-closed)`);
    } else if (cdnVerdict === 'ADVISORY') {
      warnings.push(
        'invalidacion CDN ADVISORY (fallo advisory, no bloquea el gate de smoke)'
      );
    } else if (cdnVerdict === 'N/A') {
      warnings.push(
        'CloudFront no configurado (N/A): CDN completado sin accion'
      );
    }
  } else {
    errors.push(
      'reporte de invalidacion CDN ausente: no se puede confirmar el paso CDN (fail-closed)'
    );
  }
  const verdict = errors.length === 0 ? 'PASS' : 'FAIL';
  return {
    version: 1,
    kind: PRECONDITION_KIND,
    verdict,
    status: verdict,
    promoted: weight === 100,
    rolloutWeight: Number.isFinite(weight) ? weight : null,
    cdn: {
      needsResult: cdnNeed?.result ?? null,
      verdict: cdnVerdict,
      completed: isPlainObject(cdnNeed) && cdnNeed.result === 'success',
    },
    warnings,
    errors,
  };
}

/** Parseo simple de JUnit XML (Playwright): totales y tests flaky. */
export function parseJunit(xml = '') {
  const text = String(xml ?? '');
  const testcases = [];
  const re = /<testcase\b([^>]*?)(\/?)>/g;
  let match;
  while ((match = re.exec(text)) !== null) {
    const attrs = match[1];
    const name = /(?:^|\s)name="([^"]*)"/.exec(attrs)?.[1] ?? '';
    const classname = /(?:^|\s)classname="([^"]*)"/.exec(attrs)?.[1] ?? '';
    const key = `${classname}::${name}`;
    testcases.push({ key, name, classname, selfClosing: match[2] === '/' });
  }
  const failures = (text.match(/<failure\b/g) || []).length;
  const skipped = (text.match(/<skipped\b/g) || []).length;
  const totals = {
    total: testcases.length,
    failed: failures,
    skipped,
    passed: Math.max(0, testcases.length - failures - skipped),
  };
  const counts = new Map();
  for (const testcase of testcases) {
    counts.set(testcase.key, (counts.get(testcase.key) || 0) + 1);
  }
  const repeated = [...counts.entries()]
    .filter(([, count]) => count > 1)
    .map(([key]) => key);
  const flakyWarnings = repeated.map(
    (key) =>
      `test flaky (reintentado o repetido en JUnit): ${key} — visible, nunca silenciado (D7)`
  );
  return { totals, flakyWarnings };
}

/**
 * Resultado del smoke (D7, D8): PASS solo si exit 0, al menos un test y cero
 * fallos. Un test flaky queda como ADVERTENCIA visible. La evidencia JUnit +
 * traces se referencia con `evidenceRef`.
 */
export function evaluateResult({
  exitCode = 'failure',
  junitXml = '',
  tracesDir = '',
  evidenceRef = '',
} = {}) {
  const errors = [];
  const warnings = [];
  const outcome = normalizeText(exitCode).toLowerCase();
  const junit = parseJunit(junitXml);
  warnings.push(...junit.flakyWarnings);
  if (!['success', 'failure', 'skipped'].includes(outcome)) {
    errors.push(`exit-code invalido: "${exitCode}" (success|failure|skipped)`);
  }
  if (junit.totals.total === 0) {
    errors.push(
      'evidencia JUnit ausente o sin tests: el smoke no dejo evidencia (fail-closed)'
    );
  }
  if (junit.totals.failed > 0) {
    errors.push(`${junit.totals.failed} test(s) fallaron en JUnit`);
  }
  if (outcome !== 'success') {
    errors.push(`el paso de smoke termino en ${outcome || 'missing'}`);
  }
  const verdict = errors.length === 0 ? 'PASS' : 'FAIL';
  return {
    version: 1,
    kind: RESULT_KIND,
    verdict,
    status: verdict,
    smokeExit: outcome || null,
    tests: junit.totals,
    warnings,
    errors,
    evidence: {
      junit: normalizeText(junitXml) ? 'reports/junit-smoke-prod.xml' : null,
      traces: normalizeText(tracesDir) || 'reports/test-results-smoke-prod',
      ref: normalizeText(evidenceRef) || null,
    },
  };
}

/**
 * Accion en fallo (D9): rollback [FF] si es seguro; si no -> roll-forward
 * [F1]. Blue-green exige scaleDownDelaySeconds > smoke + CDN. Canary exige
 * mecanismo probado en staging.
 */
export function evaluateFailureAction({
  strategy = 'blue-green',
  scaleDownDelaySeconds = 30,
  smokeDurationSeconds = 180,
  cdnDurationSeconds = 60,
  canaryRollbackProven = false,
  rollbackSafe = true,
} = {}) {
  const errors = [];
  const warnings = [];
  const reasons = [];
  const strat = normalizeText(strategy).toLowerCase() || 'blue-green';
  const scale = Number(scaleDownDelaySeconds);
  const smoke = Number(smokeDurationSeconds);
  const cdn = Number(cdnDurationSeconds);
  const safe = rollbackSafe === true || rollbackSafe === 'true';
  let trigger = 'rollback';
  let mode = 'FF';
  let mechanism;
  let command = null;
  let requirements = null;

  if (!safe) {
    trigger = 'roll-forward';
    mode = 'F1';
    reasons.push(
      'revertir ya no es seguro: roll-forward [F1] con el hotfix/roll-forward de Stage 9'
    );
  } else if (strat === 'blue-green') {
    const requiredMinimum =
      (Number.isFinite(smoke) ? smoke : 0) + (Number.isFinite(cdn) ? cdn : 0);
    requirements = {
      metric: 'scaleDownDelaySeconds',
      configured: Number.isFinite(scale) ? scale : null,
      requiredMinimum,
      ok: Number.isFinite(scale) && scale > requiredMinimum,
    };
    if (!requirements.ok) {
      trigger = 'roll-forward';
      mode = 'F1';
      reasons.push(
        `blue-green: scaleDownDelaySeconds ${scaleDownDelaySeconds} <= smoke+CDN ${requiredMinimum} s (default 30 s insuficiente): rollback [FF] no es seguro, roll-forward [F1]`
      );
    } else {
      mechanism = 'blue-green';
      reasons.push(
        `blue-green: scaleDownDelaySeconds ${scale} > smoke+CDN ${requiredMinimum} s: rollback [FF] al servicio anterior`
      );
      command = [
        'aws',
        'ecs',
        'update-service',
        '--cluster',
        'project-one-prod',
        '--service',
        'api',
        '--force-new-deployment',
      ];
    }
  } else if (strat === 'canary') {
    const proven =
      canaryRollbackProven === true || canaryRollbackProven === 'true';
    if (!proven) {
      trigger = 'roll-forward';
      mode = 'F1';
      reasons.push(
        'canary: mecanismo de vuelta a la revision anterior no probado en staging: roll-forward [F1]'
      );
    } else {
      mechanism = 'canary';
      reasons.push(
        'canary: aborta el rollout y devuelve el trafico a la revision anterior (probado en staging)'
      );
      command = ['kubectl', 'argo', 'rollouts', 'abort', 'project-one-server'];
    }
  } else {
    errors.push(
      `strategy invalida: "${strategy}" (blue-green | canary, fail-closed)`
    );
  }

  return {
    version: 1,
    kind: ACTION_KIND,
    strategy: strat,
    trigger,
    mode,
    mechanism: mechanism ?? null,
    command,
    requirements,
    container: null,
    dryRun: true,
    reasons,
    warnings,
    errors,
    verdict: errors.length === 0 ? 'PASS' : 'FAIL',
  };
}

/**
 * Ejecuta la accion en fallo si `dryRun` es false y `exec` lo permite. Nunca
 * lanza: devuelve ok/error.
 */
export function executeFailureAction(
  action,
  { dryRun = true, exec = execFileSync } = {}
) {
  if (!action || !action.command) {
    return { ...action, executed: false, execution: null };
  }
  if (dryRun) {
    return {
      ...action,
      dryRun: true,
      executed: false,
      execution: { ok: null, error: null, output: '' },
    };
  }
  const [command, ...args] = action.command;
  try {
    const output = exec(command, args, { encoding: 'utf8', stdio: 'pipe' });
    return {
      ...action,
      dryRun: false,
      executed: true,
      execution: { ok: true, error: null, output: String(output ?? '').trim() },
    };
  } catch (error) {
    return {
      ...action,
      dryRun: false,
      executed: true,
      execution: {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
        output: '',
      },
    };
  }
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const value = argv[i + 1];
    if (value !== undefined && !value.startsWith('--')) {
      args[key] = value;
      i += 1;
    } else {
      args[key] = 'true';
    }
  }
  return args;
}

function listSpecFiles(dirPath) {
  const files = [];
  const walk = (target) => {
    const abs = path.resolve(target);
    if (!fs.existsSync(abs)) return;
    const stat = fs.statSync(abs);
    if (stat.isDirectory()) {
      for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name === '.git') continue;
        walk(path.join(abs, entry.name));
      }
      return;
    }
    if (stat.isFile() && /\.spec\.js$/i.test(abs)) files.push(abs);
  };
  walk(dirPath);
  return files.sort();
}

function readTextFile(filePath) {
  if (!filePath) return { content: '', error: null, exists: false };
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    return { content: '', error: null, exists: false };
  }
  try {
    return {
      content: fs.readFileSync(resolved, 'utf8'),
      error: null,
      exists: true,
    };
  } catch (error) {
    return {
      content: '',
      error: `no se pudo leer ${filePath}: ${error instanceof Error ? error.message : String(error)}`,
      exists: false,
    };
  }
}

function runGuard(args) {
  const specsDir = args.specs || 'e2e/tests';
  const configPath = args.config || 'e2e/playwright.smoke-prod.config.js';
  const timeoutCheck = evaluateTimeout({
    timeoutSeconds:
      args['timeout-seconds'] ?? process.env.SMOKE_PROD_TIMEOUT_SECONDS ?? 180,
  });
  const specFiles = listSpecFiles(specsDir);
  const files = [];
  const inputErrors = [];
  for (const filePath of specFiles) {
    const read = readTextFile(filePath);
    if (read.error) inputErrors.push(read.error);
    else
      files.push({
        path: path.relative(process.cwd(), filePath),
        content: read.content,
      });
  }
  const guard = evaluateSpecGuard({ files });
  const configRead = readTextFile(configPath);
  const configCheck = evaluatePlaywrightConfig({
    configText: configRead.content,
  });
  const identity = evaluateIdentity({
    email: args['identity-email'] ?? process.env.SMOKE_PROD_EMAIL ?? '',
    password:
      args['identity-password'] ?? process.env.SMOKE_PROD_PASSWORD ?? '',
    adminEmail: args['admin-email'] ?? process.env.E2E_ADMIN_EMAIL ?? '',
  });
  const traffic = evaluateTrafficMarker({
    headerName: args['header-name'] ?? TRAFFIC_HEADER,
    headerValue: args['header-value'] ?? 'true',
    userAgent:
      args['user-agent'] ??
      process.env.SMOKE_PROD_USER_AGENT ??
      TRAFFIC_USER_AGENT,
  });
  const errors = [
    ...inputErrors,
    ...guard.errors,
    ...configCheck.errors,
    ...identity.errors,
    ...traffic.errors,
    ...timeoutCheck.errors,
  ];
  if (configRead.error) errors.push(configRead.error);
  if (!configRead.exists && !configRead.error) {
    errors.push(`config Playwright ausente: ${configPath} (fail-closed)`);
  }
  const report = {
    version: 1,
    kind: REPORT_KIND,
    generatedAt: new Date().toISOString(),
    verdict: errors.length === 0 ? 'PASS' : 'FAIL',
    status: errors.length === 0 ? 'PASS' : 'FAIL',
    timeout: {
      seconds: timeoutCheck.timeoutSeconds,
      min: MIN_TIMEOUT_SECONDS,
      max: MAX_TIMEOUT_SECONDS,
    },
    specs: guard.specs,
    config: { path: configPath, checks: configCheck.checks },
    identity: { verdict: identity.verdict, identity: identity.identity },
    trafficMarker: { verdict: traffic.verdict, ...traffic.marker },
    retries: 0,
    errors,
    warnings: guard.warnings,
  };
  return { report, exitCode: report.verdict === 'PASS' ? 0 : 1 };
}

function runPrecondition(args) {
  let needs = {};
  const inputErrors = [];
  if (args['needs-file']) {
    const read = readTextFile(args['needs-file']);
    if (!read.exists)
      inputErrors.push(`needs-file ausente: ${args['needs-file']}`);
    else {
      try {
        needs = JSON.parse(read.content);
      } catch (error) {
        inputErrors.push(
          `needs-file invalido: ${error instanceof Error ? error.message : String(error)}`
        );
      }
    }
  } else if (process.env.NEEDS) {
    try {
      needs = JSON.parse(process.env.NEEDS);
    } catch (error) {
      inputErrors.push(
        `NEEDS invalido: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }
  const cdnPath =
    args['cdn-report'] ||
    process.env.STAGE10_CDN_REPORT ||
    'smoke-input/cdn/cdn-invalidation.json';
  let cdnReport = null;
  const cdnRead = readTextFile(cdnPath);
  if (cdnRead.exists) {
    try {
      cdnReport = JSON.parse(cdnRead.content);
    } catch (error) {
      inputErrors.push(
        `reporte CDN invalido: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }
  const report = evaluatePrecondition({
    needs,
    cdnReport,
    rolloutWeight:
      args['rollout-weight'] ?? process.env.STAGE10_ROLLOUT_WEIGHT ?? 100,
  });
  if (inputErrors.length > 0) {
    report.errors = [...inputErrors, ...report.errors];
    report.verdict = 'FAIL';
    report.status = 'FAIL';
  }
  return { report, exitCode: report.verdict === 'PASS' ? 0 : 1 };
}

function runResult(args) {
  const junitPath = args.junit || 'e2e/reports/junit-smoke-prod.xml';
  const junitRead = readTextFile(junitPath);
  const report = evaluateResult({
    exitCode: args['exit-code'] ?? 'failure',
    junitXml: junitRead.content,
    tracesDir: args['traces-dir'] || 'e2e/reports/test-results-smoke-prod',
    evidenceRef:
      args['evidence-ref'] ||
      `evidence-stage10-production-smoke-${process.env.GITHUB_RUN_ID || 'local'}`,
  });
  return { report, exitCode: report.verdict === 'PASS' ? 0 : 1 };
}

function runAction(args) {
  const action = evaluateFailureAction({
    strategy: args.strategy || process.env.STAGE10_STRATEGY || 'blue-green',
    scaleDownDelaySeconds:
      args['scale-down-delay-seconds'] ??
      process.env.STAGE10_SCALE_DOWN_DELAY_SECONDS ??
      30,
    smokeDurationSeconds:
      args['smoke-duration-seconds'] ??
      process.env.SMOKE_PROD_TIMEOUT_SECONDS ??
      180,
    cdnDurationSeconds:
      args['cdn-duration-seconds'] ??
      process.env.STAGE10_CDN_DURATION_SECONDS ??
      60,
    canaryRollbackProven:
      args['canary-rollback-proven'] ??
      process.env.STAGE10_CANARY_ROLLBACK_PROVEN ??
      'false',
    rollbackSafe:
      args['rollback-safe'] ?? process.env.STAGE10_ROLLBACK_SAFE ?? 'true',
  });
  const dryRun =
    args['dry-run'] === 'true' ||
    process.env.STAGE10_ROLLBACK_EXECUTE !== 'true';
  const executed = executeFailureAction(action, { dryRun });
  return {
    report: executed,
    exitCode: action.verdict === 'FAIL' ? 1 : 0,
  };
}

function runCli(argv) {
  const args = parseArgs(argv);
  const mode = args.mode || 'guard';
  const { report, exitCode } = (() => {
    if (mode === 'guard') return runGuard(args);
    if (mode === 'precondition') return runPrecondition(args);
    if (mode === 'result') return runResult(args);
    if (mode === 'action') return runAction(args);
    return {
      report: {
        version: 1,
        kind: REPORT_KIND,
        verdict: 'FAIL',
        errors: [`modo invalido: "${mode}" (guard|precondition|result|action)`],
      },
      exitCode: 2,
    };
  })();
  const outPath = path.resolve(
    args.out ||
      {
        guard: 'stage10-reports/production-smoke-guard.json',
        precondition: 'stage10-reports/smoke-precondition.json',
        result: 'stage10-reports/smoke-prod-result.json',
        action: 'stage10-reports/smoke-prod-action.json',
      }[mode] ||
      'stage10-reports/production-smoke.json'
  );
  try {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
  } catch (error) {
    console.error(
      `❌ Stage 10 production smoke: no se pudo escribir el reporte: ${error instanceof Error ? error.message : String(error)}`
    );
    return 2;
  }
  for (const warning of report.warnings ?? []) {
    console.log(`::warning title=Stage 10 production smoke::${warning}`);
  }
  if (mode === 'action') {
    console.log(
      `${report.trigger === 'rollback' ? '↩️' : '➡️'} Stage 10 production smoke failure action: ${report.trigger} [${report.mode}] (${report.mechanism ?? 'roll-forward'}) → ${outPath}`
    );
  }
  if (exitCode === 0) {
    if (mode === 'action') return 0;
    console.log(`✅ Stage 10 production smoke ${mode} PASS → ${outPath}`);
    return 0;
  }
  if (exitCode === 2) {
    console.error(
      `❌ Stage 10 production smoke: ${(report.errors ?? []).join('; ')}`
    );
    return 2;
  }
  console.error(`❌ Stage 10 production smoke ${mode} FAIL:`);
  for (const error of report.errors ?? []) console.error(`   ${error}`);
  console.error(`   report=${outPath}`);
  return 1;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runCli(process.argv.slice(2)));
}
