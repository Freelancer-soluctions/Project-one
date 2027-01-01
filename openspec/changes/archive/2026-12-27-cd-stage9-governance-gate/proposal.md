# Proposal

## Why

Stage 9 (Approval & Governance) tiene una sub-caja GOVERNANCE (gate pre-producción) que corre DESPUÉS del merge,
sobre `main`, y que hoy no tiene un change dedicado que la implemente de forma fail-closed. Cubre: verificaciones
automáticas (integridad/enlace, quality por registro de Stage 4, security por readiness.json de Stage 7, release
notes/CHANGELOG, policy-as-code sobre plan/task-def/WAF, rollback gate, code freeze, waivers/SoD), aprobación humana
(clasificación de riesgo, environment approval con prevent self-review, SRB solo si riesgo alto, change request),
sellado (release evidence bundle adjunto a la release en borrador, rechazo que bloquea) y ruta de emergencia.

## What Changes

- Implementar el gate fail-closed A→B→C: A (automático) → B (humano, solo si A pasa) → C (sellado).
- Integridad y enlace verificados UNA sola vez, compartidos por todo Stage 9.
- Quality: leer el registro de Stage 4 (`analysisId` + `alert_status` + commit), no la API en vivo (PR analyses se
  borran a los 30 d sin análisis; SonarQube Server retiene distinto que Cloud).
- Security: sección de seguridad del `readiness.json` de Stage 7 (DAST sin High/Critical nuevos sin waiver; Prowler
  advisory → solo informado).
- Policy-as-code (Conftest; Kyverno solo si hay K8s) sobre: plan de producción (read-only), task definition renderizada
  (imagen solo por digest), WAF del ALB (leer vía `configuration.expressions.references` + prueba negativa obligatoria,
  porque el ARN es desconocido antes del apply).
- Rollback gate: digest de prod vigente leído del Deployment event record (Stage 10), digest anterior retenido
  (no purgable por Stage 11) + attestation verificada, migraciones clasificadas expand-only (destructiva → waiver),
  contract phase es release aparte.
- Code freeze check (ventana vigente; excepción explícita y acotada; se REPITE en Stage 10).
- Waivers y SoD: ninguno vencido; excepciones de separación de funciones registradas.
- Aprobación humana: clasificación de riesgo automática (rutas/labels → estándar | alto), environment approval
  (prevent self-review, digest+commit fijados antes del job, caducidad ≤7 d, tope nativo 30 d), SRB solo si riesgo
  alto, change request (Issue con plantilla).
- Sellado: release evidence bundle (índice) adjunto a la release en BORRADOR (`draftRelease=true` de semantic-release);
  Stage 10 la publica como inmutable. Rechazo conservado y bloqueante.
- Ruta de emergencia: mismo gate, checklist reducido + post-revisión (igual que UAT).

## Capabilities

### New Capabilities

- `cd-stage9-governance-gate`: gate de gobernanza pre-producción (A→B→C, fail-closed).

### Modified Capabilities

- `.github/workflows/deploy.yml` (nuevo job en Stage 9 GOVERNANCE).
- `docs/ci-cd/ci-cd-pipeline-empresarial.md` (caja GOVERNANCE de Stage 9 en §23.3).

## Impact

- Affected workflows: `.github/workflows/deploy.yml`.
- Affected docs: `docs/ci-cd/ci-cd-pipeline-empresarial.md` §23.3 (caja GOVERNANCE de Stage 9), §71.
- Agregador: `stage9-governance` (depende de `cd-stage9-aggregator-topology`).

## Non-goals

- No re-decide quality/security (se leen registros de Stage 4/7).
- No aprueba el deploy por clic (eso es Environment Protection Rules / workflow_dispatch en privado+Free).
- No publica la release (eso es Stage 10).

## Riesgos

- `draftRelease=true` en Stage 5 es dependencia: si Stage 5 publica directamente, el bundle ya no puede adjuntarse.
- Repo público vs privado decide la variante B (environments vs workflow_dispatch).
- Migración destructiva sin herramienta elegida para clasificarla.

## Dependencias

- `cd-stage9-aggregator-topology` (debe aterrizar antes: escribe en `stage9-governance`).
- `cd-stage9-evidence-archive` (copia duradera).
- `cd-stage9-waiver-expiry` (waivers).
- `cd-stage9-approval-workflow-dispatch` (humano, GOVERNANCE).
- `ci-stage8-performance-verdict` (perf record consumido en A).
- Stage 5 (semantic-release con draftRelease=true).
