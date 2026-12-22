#!/usr/bin/env node

// ============================================================================
// stage10-canary-strategy.mjs — Gate de estrategia de despliegue Stage 10
// (change `cd-stage10-canary-strategy`).
// ============================================================================
// Valida (fail-closed):
//   1. Canary es la estrategia por defecto para todos los servicios
//      (Argo Rollouts Rollout CRD con spec.strategy.canary).
//   2. blue-green y rolling solo se habilitan por servicio con registro
//      documentado (ADR por servicio que existe y menciona servicio+estrategia).
//   3. El Rollout CRD es valido antes de iniciar (apiVersion, metadata, una
//      sola estrategia declarada y coherente con el registro).
//   4. Router de trafico: si existe (`--router-status` / env
//      STAGE10_ROUTER_STATUS), debe estar READY con proveedor valido
//      (alb | gateway-api); si NO existe, canary best-effort por replicas
//      (documentado, no bloquea).
//
// Uso:
//   node scripts/ci/stage10-canary-strategy.mjs \
//     [--manifests deploy/argo-rollouts] \
//     [--registry deploy/strategies/registry.json] \
//     [--router-status <json|path>] \
//     [--now <iso>] [--out stage10-reports/canary-strategy.json]
// Exit 0 PASS, 1 FAIL, 2 error de uso.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAllDocuments } from 'yaml';

export const REPORT_KIND = 'stage10-canary-strategy';
export const DEFAULT_STRATEGY = 'canary';
export const ALLOWED_STRATEGIES = ['canary', 'blue-green', 'rolling'];
export const OPT_IN_STRATEGIES = ['blue-green', 'rolling'];
export const ROUTER_PROVIDERS = ['alb', 'gateway-api'];
export const DEFAULT_MANIFEST_DIR = 'deploy/argo-rollouts';
export const DEFAULT_REGISTRY_PATH = 'deploy/strategies/registry.json';

function normalizeText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function flattenDocs(docs = []) {
  const items = [];
  for (const doc of Array.isArray(docs) ? docs : []) {
    if (!isPlainObject(doc)) continue;
    if (
      String(doc.kind ?? '').toLowerCase() === 'list' &&
      Array.isArray(doc.items)
    ) {
      items.push(...doc.items.filter(isPlainObject));
    } else {
      items.push(doc);
    }
  }
  return items;
}

/**
 * Valida el registro de estrategia por servicio.
 * - defaultStrategy debe ser canary (fail-closed).
 * - blue-green/rolling exigen ADR existente que mencione servicio y estrategia.
 */
export function evaluateRegistry({
  registry = null,
  rootDir = process.cwd(),
} = {}) {
  const errors = [];
  const warnings = [];
  const root = path.resolve(rootDir);
  const services = [];
  if (!isPlainObject(registry)) {
    return {
      status: 'FAIL',
      errors: ['registro de estrategias ausente o invalido (fail-closed)'],
      warnings,
      defaultStrategy: null,
      services,
    };
  }
  if (registry.version !== 1) {
    errors.push(
      `registro: version debe ser 1 (encontrado: ${JSON.stringify(registry.version)})`
    );
  }
  const defaultStrategy = normalizeText(registry.defaultStrategy);
  if (defaultStrategy !== DEFAULT_STRATEGY) {
    errors.push(
      `registro: defaultStrategy debe ser "${DEFAULT_STRATEGY}" (encontrado: "${defaultStrategy || '(vacío)'}", fail-closed)`
    );
  }
  if (registry.services !== undefined && !isPlainObject(registry.services)) {
    errors.push(
      'registro: services debe ser un objeto { servicio: { strategy } }'
    );
  }
  const declared = isPlainObject(registry.services) ? registry.services : {};
  for (const [rawName, entry] of Object.entries(declared)) {
    const service = normalizeText(rawName);
    if (!service) {
      errors.push('registro: nombre de servicio vacio');
      continue;
    }
    if (!isPlainObject(entry)) {
      errors.push(
        `${service}: entrada de registro invalida (objeto requerido)`
      );
      continue;
    }
    const strategy = normalizeText(entry.strategy);
    if (!ALLOWED_STRATEGIES.includes(strategy)) {
      errors.push(
        `${service}: estrategia desconocida "${strategy || '(vacía)'}" (se espera ${ALLOWED_STRATEGIES.join(' | ')}, fail-closed)`
      );
      continue;
    }
    const adr = normalizeText(entry.adr);
    if (strategy === DEFAULT_STRATEGY) {
      if (adr) {
        warnings.push(
          `${service}: ADR declarada para la estrategia por defecto canary (ignorada)`
        );
      }
      services.push({ service, strategy, adr: null, source: 'registered' });
      continue;
    }
    if (!adr) {
      errors.push(
        `${service}: ${strategy} es opt-in y exige registro documentado (ADR por servicio, campo adr, fail-closed)`
      );
      continue;
    }
    const adrPath = path.resolve(root, adr);
    const insideRoot =
      adrPath === root || adrPath.startsWith(`${root}${path.sep}`);
    if (!insideRoot) {
      errors.push(
        `${service}: ADR fuera del repositorio no permitida ("${adr}", fail-closed)`
      );
      continue;
    }
    if (!fs.existsSync(adrPath) || !fs.statSync(adrPath).isFile()) {
      errors.push(
        `${service}: ADR registrada no existe ("${adr}", fail-closed)`
      );
      continue;
    }
    const content = fs.readFileSync(adrPath, 'utf8').toLowerCase();
    if (!content.includes(service.toLowerCase())) {
      errors.push(
        `${service}: ADR "${adr}" no menciona el servicio (registro no documentado, fail-closed)`
      );
      continue;
    }
    if (!content.includes(strategy)) {
      errors.push(
        `${service}: ADR "${adr}" no menciona la estrategia ${strategy} (fail-closed)`
      );
      continue;
    }
    services.push({ service, strategy, adr, source: 'registered' });
  }
  return {
    status: errors.length === 0 ? 'PASS' : 'FAIL',
    errors,
    warnings,
    defaultStrategy: defaultStrategy || null,
    services,
  };
}

/**
 * Valida los Rollout CRD canary contra el registro de estrategia.
 * Canary por defecto; blue-green/rolling solo con registro + ADR.
 */
export function evaluateRollouts({
  docs = [],
  registry = null,
  rootDir = process.cwd(),
} = {}) {
  const registryResult = evaluateRegistry({ registry, rootDir });
  const errors = [...registryResult.errors];
  const warnings = [...registryResult.warnings];
  const items = flattenDocs(docs);
  const rollouts = items.filter(
    (item) => String(item.kind ?? '').toLowerCase() === 'rollout'
  );
  if (rollouts.length === 0) {
    errors.push('sin Rollout CRD en los manifests (fail-closed)');
  }
  const strategyByService = new Map(
    registryResult.services.map((item) => [item.service, item.strategy])
  );
  const results = [];
  for (const rollout of rollouts) {
    const name = normalizeText(rollout?.metadata?.name);
    const rolloutErrors = [];
    if (!name) {
      rolloutErrors.push('Rollout sin metadata.name (fail-closed)');
    }
    const apiVersion = normalizeText(rollout?.apiVersion);
    if (!apiVersion.startsWith('argoproj.io/')) {
      rolloutErrors.push(
        `${name || '(Rollout sin nombre)'}: apiVersion invalida (${apiVersion || 'ausente'}, se espera argoproj.io/...)`
      );
    }
    const strategySpec = isPlainObject(rollout?.spec?.strategy)
      ? rollout.spec.strategy
      : null;
    let manifestStrategy = null;
    if (!strategySpec) {
      rolloutErrors.push(
        `${name || '(Rollout sin nombre)'}: spec.strategy ausente (fail-closed)`
      );
    } else {
      const hasCanary = isPlainObject(strategySpec.canary);
      const hasBlueGreen = isPlainObject(strategySpec.blueGreen);
      if (hasCanary && hasBlueGreen) {
        rolloutErrors.push(
          `${name || '(Rollout sin nombre)'}: declara canary y blueGreen a la vez (fail-closed)`
        );
      } else if (!hasCanary && !hasBlueGreen) {
        rolloutErrors.push(
          `${name || '(Rollout sin nombre)'}: spec.strategy sin canary ni blueGreen (fail-closed)`
        );
      } else {
        manifestStrategy = hasCanary ? 'canary' : 'blue-green';
      }
    }
    const registeredStrategy = name
      ? (strategyByService.get(name) ?? DEFAULT_STRATEGY)
      : DEFAULT_STRATEGY;
    if (registeredStrategy === 'rolling') {
      rolloutErrors.push(
        `${name}: registrado como rolling no debe usar un Rollout CRD canary/blue-green (fail-closed)`
      );
    } else if (manifestStrategy && manifestStrategy !== registeredStrategy) {
      rolloutErrors.push(
        `${name}: manifest usa ${manifestStrategy} pero el registro (o el default) exige ${registeredStrategy} (alternativa opt-in solo por servicio con registro documentado)`
      );
    }
    results.push({
      name: name || '(sin nombre)',
      registeredStrategy,
      manifestStrategy,
      ok: rolloutErrors.length === 0,
      errors: rolloutErrors,
    });
    errors.push(...rolloutErrors);
  }
  return {
    status: errors.length === 0 ? 'PASS' : 'FAIL',
    errors,
    warnings,
    defaultStrategy: registryResult.defaultStrategy,
    services: registryResult.services,
    rollouts: results,
  };
}

/**
 * Evalua el router de trafico. Ausente → best-effort por replicas.
 * Presente pero no listo / proveedor invalido → FAIL (fail-closed).
 */
export function evaluateRouter({ router = null } = {}) {
  if (router === null || router === undefined) {
    return {
      status: 'BEST-EFFORT',
      provider: null,
      ready: false,
      trafficWeights: 'replica-best-effort',
      errors: [],
      warnings: [
        'sin router de trafico: canary best-effort por replicas (documentado; los pesos reales requieren ALB o Gateway API)',
      ],
    };
  }
  const errors = [];
  if (!isPlainObject(router)) {
    return {
      status: 'NOT-READY',
      provider: null,
      ready: false,
      trafficWeights: null,
      errors: ['router-status invalido (objeto JSON requerido, fail-closed)'],
      warnings: [],
    };
  }
  const provider = normalizeText(router.provider);
  if (!ROUTER_PROVIDERS.includes(provider)) {
    errors.push(
      `router: proveedor invalido "${provider || '(vacío)'}" (se espera ${ROUTER_PROVIDERS.join(' | ')}, fail-closed)`
    );
  }
  if (router.ready !== true) {
    errors.push(
      'router: no listo antes de iniciar el rollout (ready !== true, fail-closed)'
    );
  }
  if (errors.length > 0) {
    return {
      status: 'NOT-READY',
      provider: provider || null,
      ready: false,
      trafficWeights: null,
      errors,
      warnings: [],
    };
  }
  return {
    status: 'READY',
    provider,
    ready: true,
    trafficWeights: 'weighted',
    errors: [],
    warnings: [],
  };
}

/**
 * Evalua el gate completo: registro + Rollout CRD + router.
 */
export function evaluateGate({
  docs = [],
  manifestPaths = [],
  manifestErrors = [],
  registry = null,
  registryPath = DEFAULT_REGISTRY_PATH,
  rootDir = process.cwd(),
  router = null,
  routerErrors = [],
  now = new Date(),
} = {}) {
  const rollouts = evaluateRollouts({ docs, registry, rootDir });
  const routerResult = evaluateRouter({ router });
  const errors = [
    ...manifestErrors,
    ...rollouts.errors,
    ...routerErrors,
    ...routerResult.errors,
  ];
  const warnings = [...rollouts.warnings, ...routerResult.warnings];
  const verdict = errors.length === 0 ? 'PASS' : 'FAIL';
  return {
    version: 1,
    kind: REPORT_KIND,
    generatedAt:
      now instanceof Date ? now.toISOString() : new Date(now).toISOString(),
    verdict,
    status: verdict,
    strategy: {
      defaultStrategy: rollouts.defaultStrategy,
      services: rollouts.services,
    },
    router: {
      status: routerResult.status,
      provider: routerResult.provider,
      ready: routerResult.ready,
      trafficWeights: routerResult.trafficWeights,
    },
    manifests: {
      files: manifestPaths,
      registry: registryPath,
      rollouts: rollouts.rollouts,
    },
    warnings,
    errors,
  };
}

function parseFile(filePath) {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    return { docs: [], error: `archivo ausente: ${filePath}` };
  }
  try {
    const content = fs.readFileSync(resolved, 'utf8');
    const parsed = parseAllDocuments(content);
    for (const doc of parsed) {
      if (Array.isArray(doc.errors) && doc.errors.length > 0) {
        throw doc.errors[0];
      }
    }
    return { docs: parsed.map((doc) => doc.toJS()), error: null };
  } catch (error) {
    return {
      docs: [],
      error: `manifest invalido en ${filePath}: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

function listManifestFiles(inputPaths = []) {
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
    if (stat.isFile() && /\.(ya?ml|json)$/i.test(abs)) files.push(abs);
  };
  for (const input of inputPaths) walk(input);
  return files.sort();
}

function parseRouterStatus(value) {
  const raw = normalizeText(value);
  if (!raw) return { router: null, error: null };
  const text = raw.startsWith('{')
    ? raw
    : fs.existsSync(path.resolve(raw))
      ? fs.readFileSync(path.resolve(raw), 'utf8')
      : null;
  if (text === null) {
    return { router: null, error: `router-status: archivo ausente: ${raw}` };
  }
  try {
    return { router: JSON.parse(text), error: null };
  } catch (error) {
    return {
      router: null,
      error: `router-status invalido: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

function parseArgs(argv) {
  const args = { manifests: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const value = argv[i + 1];
    if (value !== undefined && !value.startsWith('--')) {
      if (key === 'manifests') args.manifests.push(value);
      else args[key] = value;
      i += 1;
    } else {
      args[key] = 'true';
    }
  }
  return args;
}

function runCli(argv) {
  const args = parseArgs(argv);
  const manifestPaths =
    args.manifests.length > 0 ? args.manifests : [DEFAULT_MANIFEST_DIR];
  const registryPath = args.registry || DEFAULT_REGISTRY_PATH;
  const outPath = path.resolve(
    args.out || 'stage10-reports/canary-strategy.json'
  );
  const errors = [];
  const docs = [];
  for (const input of manifestPaths) {
    if (!fs.existsSync(path.resolve(input))) {
      errors.push(`manifests inexistentes: ${input}`);
      continue;
    }
    const files = listManifestFiles([input]);
    if (files.length === 0) {
      errors.push(`sin manifests YAML/JSON en ${input}`);
      continue;
    }
    for (const file of files) {
      const parsed = parseFile(file);
      if (parsed.error) errors.push(parsed.error);
      else docs.push(...parsed.docs);
    }
  }
  let registry = null;
  if (!fs.existsSync(path.resolve(registryPath))) {
    errors.push(`registro ausente: ${registryPath}`);
  } else {
    try {
      registry = JSON.parse(
        fs.readFileSync(path.resolve(registryPath), 'utf8')
      );
    } catch (error) {
      errors.push(
        `registro invalido: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }
  const routerValue =
    args['router-status'] ?? process.env.STAGE10_ROUTER_STATUS ?? '';
  const parsedRouter = parseRouterStatus(routerValue);
  const routerErrors = parsedRouter.error ? [parsedRouter.error] : [];
  const report = evaluateGate({
    docs,
    manifestPaths,
    manifestErrors: errors,
    registry,
    registryPath,
    rootDir: process.cwd(),
    router: parsedRouter.router,
    routerErrors,
    now: args.now || new Date(),
  });
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
  if (report.verdict === 'PASS') {
    console.log(
      `✅ Stage 10 canary strategy PASS: default=${report.strategy.defaultStrategy}, router=${report.router.status} (${report.router.trafficWeights}) → ${outPath}`
    );
    return 0;
  }
  console.error('❌ Stage 10 canary strategy FAIL (fail-closed):');
  for (const error of report.errors) console.error(`   ${error}`);
  console.error(`   report=${outPath}`);
  return 1;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runCli(process.argv.slice(2)));
}
