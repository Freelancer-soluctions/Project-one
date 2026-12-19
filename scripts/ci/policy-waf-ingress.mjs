#!/usr/bin/env node

// ============================================================================
// policy-waf-ingress.mjs — Policy-as-code: Ingress público (class alb) DEBE
// declarar la anotación `alb.ingress.kubernetes.io/wafv2-acl-arn`
// (change `cd-stage9-policy-waf-ingress`).
// ============================================================================
// El AWS Load Balancer Controller crea el ALB para Ingress con clase `alb`.
// Sin la anotación `alb.ingress.kubernetes.io/wafv2-acl-arn`, el controller
// DESASOCIA la web ACL (GHSA advisory). Esta regla bloquea (fail-closed) todo
// Ingress con class `alb` (spec.ingressClassName o anotación legacy
// `kubernetes.io/ingress.class`) que no declare un ARN no vacío.
//
// Evalúa manifests renderizados (YAML/JSON, multi-documento, kind: List) en
// Stage 9 (aprobación/gobernanza) antes del deploy. La misma regla está como
// policy-as-code Rego en `policies/waf-ingress.rego` (Conftest/OPA/Kyverno).
//
// Uso:
//   node scripts/ci/policy-waf-ingress.mjs --input <dir|file> [--input ...] \
//     [--out stage9-reports/policy-waf-ingress.json]
// Exit 0 PASS, 1 FAIL.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAllDocuments } from 'yaml';

export const WAF_ANNOTATION = 'alb.ingress.kubernetes.io/wafv2-acl-arn';
export const INGRESS_CLASS_ANNOTATION = 'kubernetes.io/ingress.class';
export const POLICY_ID = 'wafv2-acl-arn';
export const ALB_CLASS = 'alb';

function listManifestFiles(inputPaths = []) {
  const result = [];
  const seen = new Set();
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
    if (!stat.isFile()) return;
    if (!/\.(ya?ml|json)$/i.test(abs)) return;
    if (seen.has(abs)) return;
    seen.add(abs);
    result.push(abs);
  };
  for (const input of inputPaths) walk(input);
  return result.sort();
}

function flattenDocuments(docs = []) {
  const items = [];
  for (const doc of docs) {
    if (
      doc &&
      typeof doc === 'object' &&
      String(doc.kind ?? '').toLowerCase() === 'list' &&
      Array.isArray(doc.items)
    ) {
      items.push(...doc.items);
    } else {
      items.push(doc);
    }
  }
  return items;
}

/**
 * Extrae los Ingress de una lista de documentos parseados.
 *
 * @param {unknown[]} docs
 * @param {string} [file]
 * @returns {Array<object>}
 */
export function extractIngresses(docs = [], file = '') {
  const ingresses = [];
  for (const item of flattenDocuments(docs)) {
    if (!item || typeof item !== 'object') continue;
    if (String(item.kind ?? '').toLowerCase() !== 'ingress') continue;
    const metadata =
      item.metadata && typeof item.metadata === 'object' ? item.metadata : {};
    const annotations =
      metadata.annotations && typeof metadata.annotations === 'object'
        ? metadata.annotations
        : {};
    const spec = item.spec && typeof item.spec === 'object' ? item.spec : {};
    const ingressClassName = String(
      spec.ingressClassName ?? annotations[INGRESS_CLASS_ANNOTATION] ?? ''
    )
      .trim()
      .toLowerCase();
    const rawArn = annotations[WAF_ANNOTATION];
    ingresses.push({
      file,
      name: String(metadata.name ?? '').trim() || '(sin nombre)',
      namespace: String(metadata.namespace ?? '').trim() || '(default)',
      ingressClassName,
      hasWafAnnotation: Object.prototype.hasOwnProperty.call(
        annotations,
        WAF_ANNOTATION
      ),
      wafAclArn: typeof rawArn === 'string' ? rawArn.trim() : '',
    });
  }
  return ingresses;
}

/**
 * Evalúa la política sobre Ingress extraídos (fail-closed).
 *
 * @param {{ingresses?: Array<object>}} input
 */
export function evaluateWafIngressPolicy({ ingresses = [] } = {}) {
  const errors = [];
  const evaluated = ingresses.map((ingress) => {
    const isAlb = ingress.ingressClassName === ALB_CLASS;
    if (!isAlb) {
      return { ...ingress, applicable: false, ok: true, errors: [] };
    }
    const itemErrors = [];
    if (!ingress.hasWafAnnotation || ingress.wafAclArn === '') {
      itemErrors.push(
        `${ingress.file || '(manifest)'}: Ingress ${ingress.namespace}/${ingress.name} con ingressClassName: alb sin anotación ${WAF_ANNOTATION} (fail-closed)`
      );
    }
    return {
      ...ingress,
      applicable: true,
      ok: itemErrors.length === 0,
      errors: itemErrors,
    };
  });
  for (const item of evaluated) errors.push(...item.errors);
  return {
    verdict: errors.length === 0 ? 'PASS' : 'FAIL',
    errors,
    ingresses: evaluated,
    checkedIngresses: evaluated.filter((item) => item.applicable).length,
    ignoredIngresses: evaluated.filter((item) => !item.applicable).length,
  };
}

/**
 * Recorre los manifests renderizados, extrae los Ingress y aplica la política.
 * Entrada inexistente, sin inputs o YAML/JSON inválido → FAIL (fail-closed).
 *
 * @param {{inputPaths?: string[], now?: Date|string}} input
 */
export function evaluateWafIngressManifests({
  inputPaths = [],
  now = new Date(),
} = {}) {
  const errors = [];
  const ingresses = [];
  const normalizedInputs = (Array.isArray(inputPaths) ? inputPaths : []).filter(
    (value) => typeof value === 'string' && value.trim() !== ''
  );
  if (normalizedInputs.length === 0) {
    errors.push('sin --input: no hay manifests renderizados que evaluar');
  }
  for (const input of normalizedInputs) {
    if (!fs.existsSync(path.resolve(input))) {
      errors.push(`input inexistente: ${input}`);
    }
  }
  const files = errors.length === 0 ? listManifestFiles(normalizedInputs) : [];
  for (const file of files) {
    let content;
    try {
      content = fs.readFileSync(file, 'utf8');
    } catch (error) {
      errors.push(`no se pudo leer ${path.basename(file)}: ${error.message}`);
      continue;
    }
    try {
      const documents = parseAllDocuments(content);
      for (const doc of documents) {
        if (Array.isArray(doc.errors) && doc.errors.length > 0) {
          throw doc.errors[0];
        }
      }
      const parsed = documents.map((doc) => doc.toJS());
      ingresses.push(...extractIngresses(parsed, path.basename(file)));
    } catch (error) {
      errors.push(
        `manifest inválido (YAML/JSON) en ${path.basename(file)}: ${error.message}`
      );
    }
  }
  const policyResult = evaluateWafIngressPolicy({ ingresses });
  const allErrors = [...errors, ...policyResult.errors];
  return {
    version: 1,
    kind: 'stage9-policy-waf-ingress',
    policy: POLICY_ID,
    generatedAt:
      now instanceof Date ? now.toISOString() : new Date(now).toISOString(),
    verdict: allErrors.length === 0 ? 'PASS' : 'FAIL',
    scannedFiles: files.length,
    checkedIngresses: policyResult.checkedIngresses,
    ignoredIngresses: policyResult.ignoredIngresses,
    ingresses: policyResult.ingresses,
    errors: allErrors,
  };
}

function parseArgs(argv) {
  const args = { input: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const value = argv[i + 1];
    if (value !== undefined && !value.startsWith('--')) {
      if (key === 'input') args.input.push(value);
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
  const inputs = args.input.length > 0 ? args.input : ['deploy'];
  const report = evaluateWafIngressManifests({ inputPaths: inputs });
  const outPath = path.resolve(
    args.out || 'stage9-reports/policy-waf-ingress.json'
  );
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);

  if (report.verdict === 'PASS') {
    console.log(
      `✅ Policy WAF Ingress PASS: ${report.checkedIngresses} Ingress alb verificados (${report.ignoredIngresses} no aplicables, ${report.scannedFiles} archivos) → ${outPath}`
    );
    return 0;
  }
  console.error('❌ Policy WAF Ingress FAIL (fail-closed):');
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
