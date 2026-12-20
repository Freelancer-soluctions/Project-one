# Stage 10 — Roll-forward / Hotfix-forward [F1]

Change `cd-stage10-roll-forward-hotfix`. **Bloqueante (politica).** Implementa
el item 8 de la caja DEPLOY Stage 10 (§14.9 y diagrama §23.3).

## 1. Regla de decision (D1, D2)

- **Roll-forward / hotfix-forward [F1]**: se usa **solo** cuando el rollback
  ya no es seguro:
  - se ejecuto CONTRACT (`STAGE10_CONTRACT_EXECUTED=true`), o
  - hay datos escritos en formato nuevo
    (`STAGE10_NEW_FORMAT_DATA_WRITTEN=true`), o
  - el rollback se marca como no seguro (`STAGE10_ROLLBACK_SAFE=false`).
- **En caso contrario** se prefiere rollback [FF] (`rollback`). Pedir
  `roll-forward`/`hotfix-forward` cuando el rollback es seguro es una
  violacion de la regla → FAIL.
- Pedir rollback cuando ya no es seguro → FAIL (se requiere [F1]).
- Revision humana: los flags salen de `vars.STAGE10_*` y del dispatch manual;
  el job determinista no improvisa la decision.

## 2. Enforcement determinista (D4, task 1.2)

Job `cd-stage10-roll-forward-policy-check` en `deploy.yml` (member de
`stage10-deploy-analysis`):

- `if: always()`, `permissions: { contents: read }`, `timeout-minutes: 5`.
- Ejecuta `node scripts/ci/stage10-roll-forward-policy.mjs --mode policy` con
  `STAGE10_REQUESTED_ACTION` (del input `hotfix_forward` o vars),
  `STAGE10_ROLLBACK_SAFE`, `STAGE10_CONTRACT_EXECUTED`,
  `STAGE10_NEW_FORMAT_DATA_WRITTEN`.
- Salida `stage10-reports/roll-forward-policy.json` (`kind:
stage10-roll-forward-policy`, `verdict: PASS|FAIL`, `decision`,
  `requiredAction`, `requestedAction`, `signals`, `reasons`, `errors`).
  Exit 0 PASS, 1 FAIL.
- Sube `evidence-stage10-roll-forward-policy-<run_id>` (90 dias).

## 3. Ruta hotfix (D3, tasks 1.3 y 1.3b)

- **Ejecucion manual** via `workflow_dispatch` en el job
  `cd-stage10-roll-forward-hotfix` (member de `stage10-deploy-analysis`):
  - Inputs: `hotfix_forward` (boolean), `hotfix_reason`,
    `hotfix_approved_by`, `hotfix_deployed_at`, `hotfix_checklist` (JSON).
  - Sin `hotfix_forward=true` el job registra **N/A** y termina en success
    (no es un skip; el agregador no autoriza skips).
  - Con `hotfix_forward=true`: valida la regla de decision + el checklist
    reducido de Stage 9 y ejecuta la ruta hotfix de
    `cd-stage9-acceptance-verification` (`--hotfix`): aprobacion de emergencia
    nombrada (`emergencyApprovedBy`) y post-revision <= 5 dias habiles (o
    waiver time-boxed vigente).
  - Checklist reducido obligatorio (todos con `checked: true`):
    `tests`, `security-scan`, `roll-forward-decision`. Falta o sin marcar →
    FAIL.
  - Sube `evidence-stage10-roll-forward-hotfix-<run_id>` (90 dias), incluido
    `roll-forward-hotfix.json` (`kind: stage10-roll-forward-hotfix`) y
    `hotfix-acceptance-verification.json`.
- El hotfix-forward pasa por el mismo pipeline (mismo `deploy.yml`, gates de
  produccion no se saltan) con el checklist reducido de Stage 9.

## 4. Script

`scripts/ci/stage10-roll-forward-policy.mjs`:

- `--mode policy` (default): `evaluateDecision` con `--requested-action`,
  `--rollback-safe`, `--contract-executed`, `--new-format-data-written` (o
  env `STAGE10_*`); `--out` default
  `stage10-reports/roll-forward-policy.json`.
- `--mode hotfix`: `evaluateHotfixMode` con `--triggered` (o
  `STAGE10_HOTFIX_FORWARD`), `--record` (JSON) o flags
  `--reason`/`--approved-by`/`--deployed-at`/`--checklist`, y
  `--today`/`--deploy-date`/`--post-review-completed-at`/
  `--post-review-waiver-deadline`/`--post-review-business-days`; `--out`
  default `stage10-reports/roll-forward-hotfix.json`.
- Reutiliza `evaluateHotfix` y `evaluateDecision`; exit 0 PASS/N/A, 1 FAIL,
  2 error de uso/escritura.
- Funciones puras exportadas: `evaluateDecision`, `normalizeChecklist`,
  `evaluateHotfixChecklist`, `evaluateHotfixMode`; constantes
  `REPORT_KIND`, `HOTFIX_REPORT_KIND`, `REDUCED_CHECKLIST_ITEMS`.

## 5. Agregador

- `stage10-deploy-analysis` en `scripts/ci/stage-aggregator-verdict.mjs`
  incluye ahora `cd-stage10-roll-forward-policy-check` (13 member jobs en
  `STAGE10_TOPOLOGY`). El `needs` del agregador en `deploy.yml` se actualizo
  en el mismo change. `deploy-production.needs` sigue enganchando solo
  agregadores (sin ciclo).

## 6. Pruebas

`scripts/ci/stage10-roll-forward-policy.test.mjs`: regla de decision
(rollback seguro, CONTRACT, formato nuevo, rollbackSafe=false, violaciones en
ambos sentidos, accion invalida); checklist reducido (formatos, completo,
incompleto, sin checked, ausente, aprobacion de emergencia, post-revision
vencida, hotfix con rollback seguro, ruta no habilitada); modo manual
(N/A sin dispatch, PASS/FAIL con dispatch); CLI de ambos modos (flags, env,
record JSON, checklist inline); wiring de los dos jobs, inputs
`workflow_dispatch`, membership en `stage10-deploy-analysis` y reutilizacion
de `stage9-acceptance-verification.mjs --hotfix`.
