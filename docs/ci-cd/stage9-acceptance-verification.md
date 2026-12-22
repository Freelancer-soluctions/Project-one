# Stage 9 — Acceptance Verification (UAT record gate)

Cubre el change `cd-stage9-acceptance-verification`. **Bloqueante**
(fail-closed). Verifica el Acceptance record de Stage 7 sin ejecutar ni
repetir UAT. Contrato de consumo: `docs/quality/test-evidence-convention.md`
§5.3.

> **Consumidor downstream (Stage 10 DEPLOY box, §14.9):** el record PASS de Stage 9
> debe estar **vigente para el digest a desplegar**. El DEPLOY box falla cerrado si el
> record no está vigente o el digest difiere del aprobado en Stage 9 / desplegado en
> staging. El deploy a producción no re-valida Stages 5–9: solo verifica precondiciones.

## 1. Script

`scripts/ci/stage9-acceptance-verification.mjs`:

```bash
node scripts/ci/stage9-acceptance-verification.mjs \
  --record acceptance-record.json \
  --manifest evidence-manifest.json \
  --candidate-commit <sha> \
  --candidate-digest <sha256:...> \
  --max-age-days 30 \
  --out stage9-reports/acceptance-verification.json
```

Opcionales: `--waivers <waiver-register.json>` (si no se pasa, busca
`waiver-register.json` junto al manifiesto o al record), `--hotfix`,
`--post-review-business-days`, `--post-review-completed-at`,
`--post-review-waiver-deadline`, `--deploy-date`, `--today`,
`--artifact-available <true|false>`, `--expected-manifest-digest`.

Salida: `stage9-verdict.json` (`kind: stage9-acceptance-verification`) con
`verdict` (`PASS|FAIL`), `reasons`, `checks` y `reference` (referencia al
record: archivo, kind, status, approvedBy/approvedAt, `manifestSha256`,
commit, digest). Exit 0 PASS, 1 FAIL, 2 error de uso. El reporte se escribe
también cuando el veredicto es FAIL.

## 2. Checks (fail-closed)

1. **Disponibilidad**: artifact/record/manifiesto descargables. Si no →
   FAIL con razón `artifact expired`. Sin fallback automático a la copia
   duradera: el release queda bloqueado hasta regenerar el record en Stage 7.
2. **Integridad**: recalcula SHA-256 de cada archivo de
   `manifest.files` (`kind: stage7-evidence-manifest`) y exige que
   `acceptance-record.json` esté cubierto por el manifiesto. Archivo ausente
   o hash distinto → FAIL (con diff esperado/actual). Si el manifiesto trae
   `digest`/`sha256` o se pasa `--expected-manifest-digest`, debe coincidir
   con el SHA-256 del manifiesto.
3. **Enlace exacto**: `manifest.commitSha == --candidate-commit` y
   `manifest.imageDigest == --candidate-digest`. Valor ausente o distinto →
   FAIL. Un commit/digest nuevo invalida el record.
4. **Vigencia**: `record.generatedAt` no más antiguo que `--max-age-days`
   (default 30; `vars.STAGE9_RECORD_MAX_AGE_DAYS`). Vencido → FAIL.
5. **Completitud**: `complete: true`, `missing` vacío, checklist firmado
   (`approvedBy` + `approvedAt` ISO), todos los ítems `checked: true`,
   aprobador nombrado, criterios con IDs de requisito del PRD (`RN-xxx`)
   cubiertos y pasados, sin `pending`, y definidos ANTES
   (`criteriaDefinedAt` <= `approvedAt`). Falta cualquiera → FAIL.
6. **Waivers**: lee el registro de Stage 7 (read-only). Waiver con `deadline`
   vencido (`< hoy`) → FAIL. Registro ausente/inválido → FAIL (fail-closed).
   La producción del registro es de `cd-stage9-waiver-expiry`.
7. **SoD**: si aprobador (o `approver_actor`) == autor, debe existir
   `sodException` con `owner`, `deadline` (`YYYY-MM-DD`) y `reason`. Falta →
   FAIL.
8. **Rechazo**: `status: "rejected"` (o `rejected: true`) se conserva y
   bloquea → FAIL.
9. **Hotfix**: el gate no se salta. Además exige aprobación de emergencia
   nombrada (`hotfix.emergencyApprovedBy`, fallback aprobador) y
   post-revisión ≤ 5 días hábiles (diseño propio, configurable con
   `--post-review-business-days`) desde `deployDate`/`hotfix.deployedAt`/
   `approvedAt`. Post-revisión completada tarde o vencida sin waiver
   time-boxed vigente (`--post-review-waiver-deadline`) → FAIL.

## 3. Workflow

`.github/workflows/deploy.yml`:

- Job `cd-stage9-acceptance-verification` (Stage 9 TESTING):
  - `needs: [deploy-staging, governance-acceptance-record]`, `if: always()`,
    `timeout-minutes: 10`, `permissions: { contents: read, actions: read }`.
  - Descarga `acceptance-record-<run_id>` y
    `evidence-release-readiness-<run_id>` (`continue-on-error: true` para
    detectar disponibilidad; si faltan el script falla con `artifact
expired`). `cd-stage9-evidence-archive` (copia duradera, change
    pendiente) se añade a `needs` cuando aterrice; no es fallback del gate.
  - Variables: `vars.STAGE9_RECORD_MAX_AGE_DAYS` (default 30),
    `vars.STAGE9_HOTFIX_MODE`, `vars.STAGE9_DEPLOY_DATE`,
    `vars.STAGE9_POST_REVIEW_COMPLETED_AT`,
    `vars.STAGE9_POST_REVIEW_WAIVER_DEADLINE`. Candidato:
    `github.sha` + `needs.deploy-staging.outputs.digest`.
  - Sube `evidence-stage9-acceptance-verification-<run_id>`
    (`if: always()`, retención 90 d).
- Agregador `stage9-testing`: `needs: [cd-stage9-acceptance-verification]`,
  `if: always()`, `timeout-minutes: 5`, ejecuta
  `stage-aggregator-verdict.mjs stage9-testing`. Ningún skip está autorizado.

## 4a. Reutilizacion en Stage 10 (ruta hotfix)

El change `cd-stage10-roll-forward-hotfix` reutiliza esta ruta hotfix: el job
manual `cd-stage10-roll-forward-hotfix` (workflow_dispatch) ejecuta
`stage9-acceptance-verification.mjs --hotfix` cuando se solicita el hotfix y
valida el checklist reducido (`tests`, `security-scan`,
`roll-forward-decision`) + aprobacion de emergencia + post-revision. Ver
`docs/ci-cd/stage10-roll-forward-hotfix.md`.

## 4b. Integridad reforzada (re-verificación #2)

Stage 7 publica `artifact-id` y `artifact-digest` como salidas del job. El gate
descarga por ese ID (run-id + token con `actions:read` si es otro workflow) y
compara el digest, además de recalcular SHA-256 por archivo contra el manifiesto.
Límite honesto: todo corre en el mismo repo y con el mismo token; protege contra
reemplazos accidentales, no contra un administrador del repo. No vender a un
auditor como no repudio.

## 4. Pruebas

`scripts/ci/stage9-acceptance-verification.test.mjs`: integridad (hash OK,
mismatch con diff, archivo ausente, record no cubierto, digest del
manifiesto), disponibilidad (`artifact expired`), enlace exacto
(commit/digest), vigencia (30 d / configurable), completitud (checklist,
aprobador, criterios PRD definidos antes, pendientes), waivers (vencido,
válido, ausente), SoD (sin/con excepción, campos obligatorios), rechazo
(FAIL + record conservado), hotfix (reduced checklist, aprobación de
emergencia, post-revisión en plazo/vencida/waiver/completada tarde), helpers
de días hábiles, CLI (PASS exit 0 / FAIL exit 1) y wiring del workflow +
agregador.
