#!/usr/bin/env node

// ============================================================================
// release-readiness-report.mjs — Release Readiness Report de Stage 7
// (change `ci-stage7-release-readiness-report`).
// ============================================================================
// Calcula el veredicto PASS/FAIL de readiness a partir de los resultados de
// TESTING, SECURITY y QUALITY de Stage 7 (jobs de `deploy.yml`), y produce:
//   - `readiness.json` (veredicto, timestamp, resultados por categoría,
//     acceptance record consumido y enlaces a runs/artifacts);
//   - `release-readiness-summary.md` (job summary, ≤1 MiB, con enlaces);
//   - `waiver-register.json` (waivers de `docs/quality/waivers.json`,
//     a11y fingerprints, DAST findings y tests en cuarentena por run ID);
//   - `evidence-manifest.json` (commit, image digest, run ID, entorno, fecha
//     y SHA-256 de cada archivo de evidencia; SIN firma — diferida a Stage 5/10).
//
// Fail-closed: si falta un gate o cualquier gate no está en `success`, el
// veredicto es FAIL y el CLI sale con código 1. El job debe ejecutarse con
// `if: always()` para emitir evidencia también cuando los gates fallan.
// No re-ejecuta UAT: consume `acceptance-record.json` de TESTING.
//
// Uso:
//   node scripts/ci/release-readiness-report.mjs \
//     --jobs stage7-jobs.json --waivers docs/quality/waivers.json \
//     --baseline e2e/a11y-baseline.json --quarantine .github/flaky-quarantine.yml \
//     --acceptance-dir acceptance-input --out-dir release-readiness
//   node scripts/ci/release-readiness-report.mjs \
//     --verify-readiness readiness.json --verify-manifest evidence-manifest.json
// ============================================================================

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseQuarantine } from './quarantine-exclude.mjs';

export const SUMMARY_MAX_BYTES = 1024 * 1024;
export const READINESS_ARTIFACT_PREFIX = 'evidence-release-readiness-';
export const WAIVER_REQUIRED_FIELDS = [
  'id',
  'type',
  'description',
  'owner',
  'deadline',
  'reason',
  'created',
];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

/** Jobs que forman cada categoría y su artefacto de evidencia. */
export const CATEGORIES = [
  {
    key: 'functional',
    label: 'Functional (E2E / smoke)',
    artifacts: [
      'evidence-smoke-journeys',
      'evidence-e2e-regression',
      'acceptance-record',
    ],
    gates: [
      { name: 'Stage 7: Smoke Journeys', artifact: 'evidence-smoke-journeys' },
      { name: 'Stage 7: E2E Regression', artifact: 'evidence-e2e-regression' },
      { name: 'Stage 7: Acceptance Record', artifact: 'acceptance-record' },
      { name: 'Stage 7 Testing Complete' },
      { name: 'Stage 7 Acceptance Complete' },
    ],
  },
  {
    key: 'security',
    label: 'Security (DAST, cloud posture)',
    artifacts: [
      'evidence-security-dast-active-scan',
      'evidence-security-api-authz-ab',
      'evidence-security-api-rate-limit-burst',
    ],
    gates: [
      {
        name: 'Stage 7: DAST Active Scan (ZAP AF)',
        artifact: 'evidence-security-dast-active-scan',
      },
      {
        name: 'Stage 7: API Security Authz A/B (BOLA/BFLA)',
        artifact: 'evidence-security-api-authz-ab',
      },
      {
        name: 'Stage 7: API Rate-Limit Burst (k6)',
        artifact: 'evidence-security-api-rate-limit-burst',
      },
      { name: 'Stage 7 Security Complete' },
    ],
    advisory: [
      {
        name: 'Cloud posture (Prowler)',
        note: 'advisory, runs in scheduled-security.yml (separate scheduled run)',
        workflow: 'scheduled-security.yml',
      },
    ],
  },
  {
    key: 'quality',
    label: 'Quality (a11y, visual)',
    artifacts: ['evidence-quality-a11y-audit'],
    gates: [
      {
        name: 'Stage 7: Accessibility Audit (WCAG 2.1 AA)',
        artifact: 'evidence-quality-a11y-audit',
      },
      { name: 'Stage 7 Quality Complete' },
    ],
    optionalGatePattern: /Visual Regression/i,
    optionalGateNote: 'pending ci-stage7-visual-regression',
  },
];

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

export function sha256(content) {
  return crypto.createHash('sha256').update(content).digest('hex');
}

function isDateOnly(value) {
  return (
    typeof value === 'string' &&
    DATE_RE.test(value) &&
    !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`))
  );
}

export function addDays(dateOnly, days) {
  const date = new Date(`${dateOnly}T00:00:00Z`);
  return new Date(date.getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

function readJsonIfExists(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function findFileRecursive(dir, fileName) {
  if (!dir || !fs.existsSync(dir)) return null;
  const stat = fs.statSync(dir);
  if (stat.isFile()) return path.basename(dir) === fileName ? dir : null;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const result = findFileRecursive(path.join(dir, entry.name), fileName);
    if (result) return result;
  }
  return null;
}

export function validateWaiverEntries(entries) {
  const errors = [];
  if (!Array.isArray(entries)) {
    return ['waivers debe ser una lista'];
  }
  const seen = new Set();
  entries.forEach((entry, index) => {
    const label =
      entry && typeof entry.id === 'string' && entry.id.trim()
        ? `waiver ${entry.id}`
        : `waiver #${index + 1}`;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      errors.push(`${label}: debe ser un objeto`);
      return;
    }
    for (const field of WAIVER_REQUIRED_FIELDS) {
      if (typeof entry[field] !== 'string' || entry[field].trim() === '') {
        errors.push(`${label}: campo obligatorio ausente o vacío \`${field}\``);
      }
    }
    for (const field of ['deadline', 'created']) {
      if (entry[field] && !isDateOnly(entry[field])) {
        errors.push(`${label}: \`${field}\` debe ser YYYY-MM-DD`);
      }
    }
    if (typeof entry.id === 'string' && entry.id.trim()) {
      if (seen.has(entry.id)) errors.push(`${label}: \`id\` duplicado`);
      seen.add(entry.id);
    }
  });
  return errors;
}

/**
 * Chequeo de expiración de waivers (change `cd-stage9-waiver-expiry`).
 * Compara `deadline` (YYYY-MM-DD) contra la fecha de referencia (hoy por
 * defecto, `Date.now()`). Un waiver con deadline en el pasado bloquea
 * (fail-closed). Deadline == hoy sigue siendo válido.
 *
 * @param {Array<object>} entries
 * @param {{today?: string}} [options]
 * @returns {{ok: boolean, today: string, expired: Array<object>, valid: Array<object>, errors: string[]}}
 */
export function evaluateWaiverExpiry(
  entries,
  { today = new Date().toISOString().slice(0, 10) } = {}
) {
  const errors = [];
  const expired = [];
  const valid = [];
  if (!isDateOnly(today)) {
    errors.push(
      `fecha de referencia inválida: "${today}" (se espera YYYY-MM-DD)`
    );
    return { ok: false, today, expired, valid, errors };
  }
  if (!Array.isArray(entries)) {
    errors.push('waivers debe ser una lista');
    return { ok: false, today, expired, valid, errors };
  }
  const todayMs = new Date(`${today}T00:00:00Z`).getTime();
  entries.forEach((entry, index) => {
    const id =
      entry && typeof entry.id === 'string' && entry.id.trim()
        ? entry.id
        : `waiver-${index + 1}`;
    const label =
      entry && typeof entry.id === 'string' && entry.id.trim()
        ? `waiver ${entry.id}`
        : `waiver #${index + 1}`;
    const deadline =
      entry && typeof entry.deadline === 'string' ? entry.deadline : '';
    if (!isDateOnly(deadline)) {
      errors.push(
        `${label}: \`deadline\` inválido o ausente (fail-closed; se espera YYYY-MM-DD)`
      );
      return;
    }
    const deadlineMs = new Date(`${deadline}T00:00:00Z`).getTime();
    if (deadlineMs < todayMs) {
      const daysExpired = Math.round((todayMs - deadlineMs) / DAY_MS);
      expired.push({ id, deadline, daysExpired });
      errors.push(
        `${label}: vencido (deadline ${deadline} < hoy ${today}, ${daysExpired} día(s)) — bloquea (fail-closed)`
      );
      return;
    }
    valid.push({ id, deadline });
  });
  return { ok: errors.length === 0, today, expired, valid, errors };
}

export function loadWaivers(doc) {
  const entries = Array.isArray(doc)
    ? doc
    : Array.isArray(doc?.waivers)
      ? doc.waivers
      : null;
  const errors = validateWaiverEntries(entries);
  if (errors.length > 0) {
    throw new Error(`waivers inválidos: ${errors.join('; ')}`);
  }
  return entries;
}

export function buildAcceptanceSummary(
  record,
  {
    author = '',
    runId = 'local',
    date = new Date().toISOString().slice(0, 10),
  } = {}
) {
  if (!record || typeof record !== 'object') {
    return {
      present: false,
      complete: false,
      approvedBy: '',
      approvedAt: '',
      requirements: { total: 0, covered: 0, passed: 0 },
      missing: [],
      sodException: null,
    };
  }
  const requirements = Array.isArray(record.automated?.requirements)
    ? record.automated.requirements
    : [];
  let sodException =
    record.sodException ??
    (Array.isArray(record.sodExceptions) ? record.sodExceptions[0] : null) ??
    null;
  const approver = String(record.manual?.approvedBy ?? '').trim();
  const sameActor =
    approver !== '' &&
    author !== '' &&
    approver.toLowerCase() === String(author).trim().toLowerCase();
  if (!sodException && sameActor) {
    sodException = {
      id: `sod-${runId}`,
      type: 'sod-exception',
      description: 'Approver equals the author of the change',
      owner: approver,
      deadline: addDays(date, 90),
      reason:
        'Approver equals change author (AC-5 separation-of-functions exception; only mandatory if a client/auditor requires AC-5 or equivalent)',
      created: date,
    };
  }
  return {
    present: true,
    complete: record.complete === true,
    approvedBy: approver,
    approvedAt: String(record.manual?.approvedAt ?? '').trim(),
    requirements: {
      total: requirements.length,
      covered: requirements.filter((item) => item?.covered === true).length,
      passed: requirements.filter((item) => item?.passed === true).length,
    },
    missing: Array.isArray(record.missing) ? record.missing : [],
    sodException,
  };
}

export function buildWaiverRegister({
  waivers = [],
  quarantineEntries = [],
  baseline = null,
  acceptanceRecord = null,
  runId = 'local',
  generatedAt = new Date().toISOString(),
  author = '',
} = {}) {
  const entries = [...waivers];
  quarantineEntries.forEach((entry, index) => {
    for (const field of ['test', 'file', 'date', 'reason', 'owner']) {
      if (!entry?.[field]) {
        throw new Error(
          `entrada de cuarentena #${index + 1}: falta el campo obligatorio "${field}"`
        );
      }
    }
    if (!isDateOnly(entry.date)) {
      throw new Error(
        `entrada de cuarentena #${index + 1}: "date" debe ser YYYY-MM-DD`
      );
    }
    entries.push({
      id: `quarantined-test-${index + 1}`,
      type: 'quarantined-test',
      description: `${entry.file} :: ${entry.test}`,
      owner: entry.owner,
      deadline: addDays(entry.date, 90),
      reason: entry.reason,
      created: entry.date,
    });
  });

  const acceptance = buildAcceptanceSummary(acceptanceRecord, {
    author,
    runId,
    date: generatedAt.slice(0, 10),
  });
  if (acceptance.sodException) {
    const sod = acceptance.sodException;
    const normalized = {
      id: sod.id ?? `sod-${runId}`,
      type: sod.type ?? 'sod-exception',
      description: sod.description ?? 'Separation-of-functions exception',
      owner: sod.owner,
      deadline: sod.deadline,
      reason: sod.reason,
      created: sod.created ?? generatedAt.slice(0, 10),
    };
    for (const field of ['owner', 'deadline', 'reason']) {
      if (!normalized[field]) {
        throw new Error(
          `excepción SoD del acceptance record sin campo obligatorio \`${field}\``
        );
      }
    }
    entries.push(normalized);
  }

  const fingerprints = Array.isArray(baseline?.violations)
    ? baseline.violations
        .map((violation) => violation?.fingerprint)
        .filter(Boolean)
    : [];

  return {
    version: 1,
    kind: 'stage7-waiver-register',
    generatedAt,
    runId,
    entries,
    references: {
      runId,
      a11y: {
        baseline: 'e2e/a11y-baseline.json',
        fingerprints,
        artifact: `evidence-quality-a11y-audit-${runId}`,
      },
      dast: {
        artifact: `evidence-security-dast-active-scan-${runId}`,
        findings: 'see artifact reports/dast/ for the run',
      },
      quarantinedTests: quarantineEntries.map((entry) => ({
        test: entry.test,
        file: entry.file,
        owner: entry.owner,
        reason: entry.reason,
        date: entry.date,
        deadline: addDays(entry.date, 90),
      })),
    },
  };
}

function resolveGate(gateSpec, jobsByName, runUrl) {
  const job = jobsByName.get(gateSpec.name);
  if (!job) {
    return {
      name: gateSpec.name,
      result: 'NOT RUN',
      conclusion: 'not-found',
      url: runUrl,
      artifact: gateSpec.artifact ?? null,
      missing: true,
    };
  }
  const conclusion = job.conclusion ?? 'unknown';
  return {
    name: gateSpec.name,
    result: conclusion === 'success' ? 'PASS' : 'FAIL',
    conclusion,
    url: job.html_url || runUrl,
    artifact: gateSpec.artifact ?? null,
    missing: false,
  };
}

export function evaluateReadiness({
  jobs = [],
  needs = {},
  metadata = {},
} = {}) {
  const jobList = Array.isArray(jobs)
    ? jobs
    : Array.isArray(jobs?.jobs)
      ? jobs.jobs
      : [];
  const jobsByName = new Map(jobList.map((job) => [job.name, job]));
  const runUrl = metadata.runUrl ?? '';

  const categories = CATEGORIES.map((definition) => {
    const gates = definition.gates.map((gate) =>
      resolveGate(gate, jobsByName, runUrl)
    );
    let optionalGates = [];
    if (definition.optionalGatePattern) {
      const matches = jobList.filter((job) =>
        definition.optionalGatePattern.test(job.name ?? '')
      );
      optionalGates = matches.map((job) => ({
        name: job.name,
        result: job.conclusion === 'success' ? 'PASS' : 'FAIL',
        conclusion: job.conclusion ?? 'unknown',
        url: job.html_url || runUrl,
        artifact: null,
        missing: false,
        optional: true,
      }));
      if (optionalGates.length === 0) {
        optionalGates = [
          {
            name: 'Visual Regression',
            result: 'NOT RUN',
            conclusion: 'not-found',
            url: runUrl,
            artifact: null,
            missing: true,
            optional: true,
            note: definition.optionalGateNote,
          },
        ];
      }
    }
    const found = gates.filter((gate) => !gate.missing);
    let result;
    if (found.length === 0) {
      result = 'NOT RUN';
    } else if (
      gates.every((gate) => gate.result === 'PASS') &&
      optionalGates.every(
        (gate) =>
          gate.optional !== true || gate.missing || gate.result === 'PASS'
      )
    ) {
      result = 'PASS';
    } else {
      result = 'FAIL';
    }
    return {
      key: definition.key,
      label: definition.label,
      result,
      gates,
      optionalGates,
      advisories: (definition.advisory ?? []).map((advisory) => ({
        ...advisory,
        url:
          metadata.serverUrl && metadata.repository && advisory.workflow
            ? `${metadata.serverUrl}/${metadata.repository}/actions/workflows/${advisory.workflow}`
            : runUrl,
      })),
      artifacts: definition.artifacts.map(
        (prefix) => `${prefix}-${metadata.runId ?? 'local'}`
      ),
    };
  });

  const stage7Job = jobsByName.get('Stage 7 Complete');
  const stage7CompleteResult =
    needs?.['stage7-complete']?.result ?? stage7Job?.conclusion ?? 'missing';
  const stage7Url = stage7Job?.html_url || runUrl;

  const reasons = [];
  if (stage7CompleteResult !== 'success') {
    reasons.push(`stage7-complete: ${stage7CompleteResult}`);
  }
  for (const category of categories) {
    if (category.result === 'PASS') continue;
    const badGates = [...category.gates, ...category.optionalGates]
      .filter(
        (gate) => gate.result !== 'PASS' && !(gate.optional && gate.missing)
      )
      .map((gate) => `${gate.name} (${gate.result})`);
    reasons.push(
      `${category.label}: ${category.result}${badGates.length ? ` — ${badGates.join(', ')}` : ''}`
    );
  }

  const verdict =
    stage7CompleteResult === 'success' &&
    categories.every((category) => category.result === 'PASS')
      ? 'PASS'
      : 'FAIL';

  return {
    version: 1,
    kind: 'stage7-release-readiness-report',
    verdict,
    generatedAt: metadata.generatedAt ?? new Date().toISOString(),
    commitSha: metadata.commitSha ?? 'unknown',
    imageDigest: metadata.imageDigest ?? 'unknown',
    runId: metadata.runId ?? 'local',
    runUrl,
    environment: metadata.environment ?? 'staging',
    stage7Complete: { result: stage7CompleteResult, url: stage7Url },
    categories: Object.fromEntries(
      categories.map((category) => [category.key, category])
    ),
    reasons,
  };
}

function link(label, url) {
  return url ? `[${label}](${url})` : label;
}

export function renderSummaryMarkdown(report, register) {
  const lines = [
    `## Stage 7 Release Readiness Report — ${report.verdict}`,
    '',
    `- **Verdict:** ${report.verdict}`,
    `- **Commit:** \`${report.commitSha}\``,
    `- **Image digest:** \`${report.imageDigest}\``,
    `- **Run:** ${link(`#${report.runId}`, report.runUrl)}`,
    `- **Environment:** ${report.environment}`,
    `- **Generated:** ${report.generatedAt}`,
    '',
    '| Category | Result |',
    '| --- | --- |',
  ];
  for (const category of Object.values(report.categories)) {
    lines.push(`| ${category.label} | **${category.result}** |`);
  }
  lines.push('');

  for (const category of Object.values(report.categories)) {
    lines.push(`### ${category.label}`, '');
    lines.push('| Gate | Result | Conclusion | Evidence |');
    lines.push('| --- | --- | --- | --- |');
    for (const gate of [...category.gates, ...category.optionalGates]) {
      const evidence = gate.artifact
        ? `${link('run/artifact', gate.url)} (\`${gate.artifact}-${report.runId}\`)`
        : link('run', gate.url);
      const note = gate.note ? ` — ${gate.note}` : '';
      lines.push(
        `| ${link(gate.name, gate.url)} | **${gate.result}** | ${gate.conclusion} | ${evidence}${note} |`
      );
    }
    for (const advisory of category.advisories ?? []) {
      lines.push(
        `| ${link(advisory.name, advisory.url)} | ADVISORY | advisory | ${advisory.note} |`
      );
    }
    lines.push('');
  }

  lines.push(
    '### Acceptance record (consumed from TESTING, UAT not re-run)',
    ''
  );
  const acceptance = report.acceptance ?? {};
  lines.push(`- Present: ${acceptance.present ? 'yes' : 'no'}`);
  lines.push(`- Complete: ${acceptance.complete ? 'yes' : 'no'}`);
  lines.push(`- Approved by: ${acceptance.approvedBy || '—'}`);
  lines.push(`- Approved at: ${acceptance.approvedAt || '—'}`);
  if (acceptance.requirements) {
    lines.push(
      `- Requirements: ${acceptance.requirements.passed}/${acceptance.requirements.total} passed`
    );
  }
  if (acceptance.sodException) {
    lines.push(
      `- SoD exception: owner=${acceptance.sodException.owner}, deadline=${acceptance.sodException.deadline}, reason=${acceptance.sodException.reason}`
    );
  } else {
    lines.push('- SoD exception: none');
  }
  lines.push('');

  lines.push(
    `### Waiver / known-issues register (${register.entries.length} entries)`,
    ''
  );
  if (register.entries.length === 0) {
    lines.push('No accepted exceptions recorded.');
  } else {
    lines.push('| ID | Type | Owner | Deadline | Reason |');
    lines.push('| --- | --- | --- | --- | --- |');
    for (const entry of register.entries) {
      lines.push(
        `| ${entry.id} | ${entry.type} | ${entry.owner} | ${entry.deadline} | ${entry.reason} |`
      );
    }
  }
  lines.push('');
  lines.push(
    `References: a11y baseline fingerprints=${register.references.a11y.fingerprints.length}, ` +
      `DAST artifact=\`${register.references.dast.artifact}\`, ` +
      `quarantined tests=${register.references.quarantinedTests.length}, run=\`${register.runId}\``
  );
  lines.push('');

  if (report.verdict !== 'PASS') {
    lines.push('### Failure reasons', '');
    for (const reason of report.reasons) lines.push(`- ${reason}`);
    lines.push('');
  }

  let summary = `${lines.join('\n')}\n`;
  if (Buffer.byteLength(summary, 'utf8') > SUMMARY_MAX_BYTES) {
    const notice = '\n\n_(summary truncated to 1 MiB limit)_\n';
    const max = SUMMARY_MAX_BYTES - Buffer.byteLength(notice, 'utf8');
    summary = `${Buffer.from(summary, 'utf8').subarray(0, max).toString('utf8')}${notice}`;
  }
  return summary;
}

export function buildEvidenceManifest({
  files,
  metadata = {},
  generatedAt = new Date().toISOString(),
}) {
  return {
    version: 1,
    kind: 'stage7-evidence-manifest',
    commitSha: metadata.commitSha ?? 'unknown',
    imageDigest: metadata.imageDigest ?? 'unknown',
    deploymentId: `run-${metadata.runId ?? 'local'}`,
    runId: metadata.runId ?? 'local',
    environment: metadata.environment ?? 'staging',
    date: generatedAt,
    generatedAt,
    signed: false,
    signatureDeferredTo:
      'Stage 5/10 (cosign/Rekor) — SHA-256 only provides tamper-evidence',
    files,
  };
}

export function writeReadinessEvidence({
  jobs = [],
  needs = {},
  waivers = [],
  quarantineEntries = [],
  baseline = null,
  acceptanceRecord = null,
  outDir = 'release-readiness',
  metadata = {},
  generatedAt = new Date().toISOString(),
  today = generatedAt.slice(0, 10),
}) {
  const meta = { generatedAt, ...metadata };
  const report = evaluateReadiness({ jobs, needs, metadata: meta });
  const acceptance = buildAcceptanceSummary(acceptanceRecord, {
    author: meta.author ?? '',
    runId: meta.runId ?? 'local',
    date: generatedAt.slice(0, 10),
  });
  report.acceptance = acceptance;
  const register = buildWaiverRegister({
    waivers,
    quarantineEntries,
    baseline,
    acceptanceRecord,
    runId: meta.runId ?? 'local',
    generatedAt,
    author: meta.author ?? '',
  });
  // Change `cd-stage9-waiver-expiry`: waiver vencido bloquea (fail-closed).
  const waiverExpiry = evaluateWaiverExpiry(register.entries, { today });
  report.waiversExpiry = waiverExpiry;
  register.expiry = waiverExpiry;
  if (!waiverExpiry.ok) {
    report.verdict = 'FAIL';
    report.reasons = [...(report.reasons ?? []), ...waiverExpiry.errors];
  }
  const summary = renderSummaryMarkdown(report, register);

  fs.mkdirSync(outDir, { recursive: true });
  const readinessPath = path.join(outDir, 'readiness.json');
  const summaryPath = path.join(outDir, 'release-readiness-summary.md');
  const registerPath = path.join(outDir, 'waiver-register.json');
  const manifestPath = path.join(outDir, 'evidence-manifest.json');

  const readinessContent = `${JSON.stringify(report, null, 2)}\n`;
  const registerContent = `${JSON.stringify(register, null, 2)}\n`;
  fs.writeFileSync(readinessPath, readinessContent);
  fs.writeFileSync(summaryPath, summary);
  fs.writeFileSync(registerPath, registerContent);

  const manifest = buildEvidenceManifest({
    files: [
      { path: 'readiness.json', sha256: sha256(readinessContent) },
      { path: 'release-readiness-summary.md', sha256: sha256(summary) },
      { path: 'waiver-register.json', sha256: sha256(registerContent) },
    ],
    metadata: meta,
    generatedAt,
  });
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

  return { report, register, summary, manifest, readinessPath, manifestPath };
}

export function verifyManifestFile(manifestPath) {
  const errors = [];
  const manifest = readJsonIfExists(manifestPath, null);
  if (!manifest || typeof manifest !== 'object') {
    return [`manifest ausente o inválido: ${manifestPath}`];
  }
  for (const field of [
    'commitSha',
    'imageDigest',
    'runId',
    'environment',
    'date',
  ]) {
    if (!manifest[field]) errors.push(`manifest sin campo \`${field}\``);
  }
  if (!Array.isArray(manifest.files) || manifest.files.length === 0) {
    errors.push('manifest sin files');
    return errors;
  }
  if ('signature' in manifest) {
    errors.push('manifest no debe incluir firma (diferida a Stage 5/10)');
  }
  const dir = path.dirname(manifestPath);
  for (const file of manifest.files) {
    const target = path.join(dir, file.path ?? '');
    if (!file.path || !fs.existsSync(target)) {
      errors.push(`archivo de evidencia ausente: ${file.path}`);
      continue;
    }
    const actual = sha256(fs.readFileSync(target));
    if (actual !== file.sha256) {
      errors.push(
        `SHA-256 mismatch para ${file.path}: esperado ${file.sha256}, actual ${actual}`
      );
    }
  }
  return errors;
}

export function verifyReadinessFile(
  readinessPath,
  { today = new Date().toISOString().slice(0, 10) } = {}
) {
  const report = readJsonIfExists(readinessPath, null);
  if (!report || typeof report !== 'object') {
    return [`readiness.json ausente o inválido: ${readinessPath}`];
  }
  const errors = [];
  if (report.verdict !== 'PASS') {
    errors.push(`verdict es ${report.verdict ?? 'missing'} (se espera PASS)`);
  }
  for (const key of ['functional', 'security', 'quality']) {
    if (!report.categories?.[key]) {
      errors.push(`categoría ausente en readiness.json: ${key}`);
    }
  }
  // Change `cd-stage9-waiver-expiry`: re-verifica expiración del waiver
  // register hermano contra la fecha actual (fail-closed).
  if (readinessPath && typeof readinessPath === 'string') {
    const registerPath = path.join(
      path.dirname(readinessPath),
      'waiver-register.json'
    );
    const register = readJsonIfExists(registerPath, null);
    if (register && typeof register === 'object') {
      const expiry = evaluateWaiverExpiry(register.entries, { today });
      errors.push(...expiry.errors);
    } else if (report.waiversExpiry && report.waiversExpiry.ok === false) {
      const stored = Array.isArray(report.waiversExpiry.errors)
        ? report.waiversExpiry.errors
        : [];
      errors.push(
        ...(stored.length > 0
          ? stored
          : ['waivers vencidos en readiness.json (fail-closed)'])
      );
    } else {
      errors.push(
        'waiver-register.json ausente junto a readiness.json (fail-closed)'
      );
    }
  }
  return errors;
}

function readQuarantineFile(file) {
  if (!file || !fs.existsSync(file)) return [];
  return parseQuarantine(fs.readFileSync(file, 'utf8'));
}

function metadataFromEnv(env = process.env) {
  const runId = env.GITHUB_RUN_ID ?? 'local';
  const serverUrl = env.GITHUB_SERVER_URL ?? 'https://github.com';
  const repository = env.GITHUB_REPOSITORY ?? '';
  return {
    serverUrl,
    repository,
    runId,
    runUrl:
      repository && env.GITHUB_RUN_ID
        ? `${serverUrl}/${repository}/actions/runs/${runId}`
        : '',
    commitSha: env.GITHUB_SHA ?? 'unknown',
    imageDigest: env.IMAGE_DIGEST || 'unknown',
    environment: env.ENVIRONMENT || 'staging',
    author: env.CHANGE_AUTHOR ?? '',
  };
}

function runCli(argv) {
  const args = parseArgs(argv);

  if (args['verify-manifest'] || args['verify-readiness']) {
    const errors = [];
    if (args['verify-readiness']) {
      errors.push(
        ...verifyReadinessFile(args['verify-readiness'], {
          today: args.today || new Date().toISOString().slice(0, 10),
        })
      );
    }
    if (args['verify-manifest']) {
      errors.push(...verifyManifestFile(args['verify-manifest']));
    }
    if (errors.length > 0) {
      console.error('❌ Release readiness evidence inválida (fail-closed):');
      for (const error of errors) console.error(`   ${error}`);
      return 1;
    }
    console.log('✅ Release readiness evidence PASS y SHA-256 verificado');
    return 0;
  }

  try {
    const jobsPath = args.jobs || 'stage7-jobs.json';
    const jobs = readJsonIfExists(jobsPath, { jobs: [] });
    const needsRaw = process.env.NEEDS;
    let needs = {};
    if (needsRaw) {
      try {
        needs = JSON.parse(needsRaw);
      } catch (error) {
        throw new Error(`NEEDS no es JSON válido: ${error.message}`);
      }
    }
    const waiversDoc = readJsonIfExists(
      args.waivers || 'docs/quality/waivers.json',
      null
    );
    if (!waiversDoc) {
      throw new Error(
        `no se pudo leer ${args.waivers || 'docs/quality/waivers.json'} (fail-closed)`
      );
    }
    const waivers = loadWaivers(waiversDoc);
    const baseline = readJsonIfExists(
      args.baseline || 'e2e/a11y-baseline.json',
      null
    );
    const quarantineEntries = readQuarantineFile(
      args.quarantine || '.github/flaky-quarantine.yml'
    );
    const acceptanceDir = args['acceptance-dir'] || 'acceptance-input';
    const acceptancePath = findFileRecursive(
      acceptanceDir,
      'acceptance-record.json'
    );
    const acceptanceRecord = acceptancePath
      ? readJsonIfExists(acceptancePath, null)
      : null;
    const outDir = args['out-dir'] || 'release-readiness';

    const result = writeReadinessEvidence({
      jobs,
      needs,
      waivers,
      quarantineEntries,
      baseline,
      acceptanceRecord,
      outDir,
      metadata: metadataFromEnv(process.env),
      today: args.today || new Date().toISOString().slice(0, 10),
    });

    if (process.env.GITHUB_STEP_SUMMARY) {
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, result.summary);
    }

    console.log(
      `${result.report.verdict === 'PASS' ? '✅' : '❌'} Release readiness verdict: ${result.report.verdict}`
    );
    if (result.report.verdict !== 'PASS') {
      for (const reason of result.report.reasons) {
        console.error(`   ${reason}`);
      }
      return 1;
    }
    return 0;
  } catch (error) {
    console.error(
      `❌ Release readiness report error: ${error instanceof Error ? error.message : String(error)}`
    );
    return 1;
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runCli(process.argv.slice(2)));
}
