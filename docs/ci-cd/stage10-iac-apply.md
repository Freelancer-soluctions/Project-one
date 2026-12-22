# Stage 10 — IaC Apply (produccion)

Change `cd-stage10-iac-apply`. **Bloqueante si hay cambio de infra; N/A si
no.** Implementa el primer paso de la caja DEPLOY Stage 10 (§14.9 y diagrama
§23.3): `terraform plan -out` → `terraform show` del plan guardado (evidencia)
→ `apply` SOLO de ese archivo.

## 1. Reglas

- **Deteccion de cambio** (D1): si el plan no tiene cambios de infra → `N/A`
  (exit 0) y no se aplica nada. El agregador cuenta success.
- **Plan guardado** (D2): `terraform plan -out=plan.tfplan` y
  `terraform show -no-color plan.tfplan` (evidencia legible) + `show -json`
  (para el gate). Si el plan falla → FAIL (fail-closed).
- **Apply solo del plan guardado** (D3): `terraform apply -auto-approve
plan.tfplan`; nunca re-plan en apply, sin `-target`/`-var`/`-replace`. Sin
  `plan.tfplan` → FAIL (fail-closed). Aplicar el plan guardado no pide
  confirmacion: el gate es el record PASS de Stage 9.
- **Gate destroy/replace** (D4): si el plan contiene `delete` (destroy) o
  `delete`+`create` (replace), el job se **pausa** (exit 3, verdict `PAUSED`)
  y exige confirmacion explicita:
  - `workflow_dispatch:<actor>:<motivo>` (input `confirm_destroy`), o
  - `environment:<env>:<reviewer>` (environment protection / variable
    `vars.STAGE10_IAC_DESTROY_CONFIRMATION`).
    Cualquier otra fuente o valor vacio → PAUSED/FAIL; nunca auto-aplica.
- **Credenciales separadas** (D6): el plan usa el rol read-only
  (`vars.STAGE10_PLAN_ROLE_ARN`); el apply usa el rol de mutacion
  (`vars.STAGE10_APPLY_ROLE_ARN`) **solo** despues de que el gate
  (preconditions PASS) de `verdict=PASS`. Asumir el rol apply sin el gate →
  FAIL (fail-closed). Plan y apply no pueden compartir ARN.

## 2. Script

`scripts/ci/iac-apply-prod.mjs`:

| Subcomando      | Que hace                                                                                 |
| --------------- | ---------------------------------------------------------------------------------------- |
| `plan-out`      | `terraform init` + `terraform plan -out=plan.tfplan` (nunca apply)                       |
| `show`          | `terraform show -no-color plan.tfplan` (evidencia) y `-json` (plan.json)                 |
| `detect-change` | Lee `plan.json`: cambios → `PASS`; sin cambios → `N/A`; plan invalido → `FAIL`           |
| `destroy-gate`  | Detecta destroy/replace: sin confirmacion → `PAUSED` (exit 3); con confirmacion → `PASS` |
| `apply-saved`   | `terraform apply` SOLO de `plan.tfplan`; sin plan → `FAIL`                               |
| `gate`          | Preconditions Stage 9 + creds + cambios + destroy gate + plan guardado → verdict         |

- Flags principales: `--plan-json`, `--plan-file`, `--dir`, `--out-file`,
  `--json-out`, `--preconditions`, `--plan-role-arn`, `--apply-role-arn`,
  `--role plan|apply`, `--confirmation`, `--out`, `--github-output`, `--now`,
  `--dry-run`.
- Salida: reporte `kind: cd-stage10-iac-apply` con `verdict`
  (`PASS|N/A|PAUSED|FAIL`), `preconditions`, `creds`, `changeDetection`,
  `destroyGate`, `savedPlan`, `applyAllowed`, `warnings`, `errors`.
- Exit: 0 PASS/N/A; 1 FAIL; 2 error de uso; 3 PAUSED (destroy/replace sin
  confirmacion).

## 3. Job en `deploy.yml`

- `cd-stage10-iac-apply`, `needs: [cd-stage10-deploy-preconditions]`,
  `if: success()`, `environment: production`,
  `permissions: { contents: read, id-token: write }`,
  `timeout-minutes: 30`, concurrency `deploy-production`
  (`cancel-in-progress: false`).
- Pasos: harden-runner, checkout, mise (locked), descarga
  `evidence-stage10-deploy-preconditions-<run_id>`, credenciales plan
  (read-only), `plan-out`, `show` (texto + JSON), gate (`id: iac-gate`,
  `--github-output`), credenciales apply (solo si `verdict == 'PASS'`),
  `apply-saved` (solo si `verdict == 'PASS'`).
- Sube `evidence-stage10-iac-apply-<run_id>` (`if: always()`, 90 dias) con
  `plan.tfplan`, `plan.json`, `plan-show.txt` y `stage10-reports`.
- Agregador: member de `stage10-deploy-iac` (dueno
  `cd-stage10-deploy-aggregator-topology`). Consumidor:
  `cd-stage10-db-expand` (`needs: [cd-stage10-iac-apply]`).

## 4. Limites

- `infrastructure/envs/prod` no existe aun en el repo (solo
  `infrastructure/envs/staging`). Si falta el directorio, `plan-out` falla
  fail-closed; la creacion del env prod es una tarea externa de
  infraestructura.
- No se ejecuto terraform ni AWS reales; la verificacion es estatica y
  unitaria (ejecucion inyectada).

## 5. Pruebas

`scripts/ci/iac-apply-prod.test.mjs`: args terraform (plan -out, show,
apply); validacion de apply (solo plan guardado); clasificacion de cambios
(create/update/delete/replace/no-op/read); plan invalido; no-change → N/A;
cambios → CHANGES; confirmaciones workflow_dispatch/environment y fuentes
invalidas; destroy/replace sin confirmacion → PAUSED y con confirmacion → OK;
preconditions Stage 9 PASS/FAIL; separacion de roles (apply sin gate, mismo
ARN, rol plan ausente); `evaluateGate` N/A/PASS/FAIL/PAUSED; `runApplySaved`
ok/missing-plan/dry-run/fallo; `runPlanOut` directorio ausente/ok/fallo;
`runShow` evidencia + JSON/missing-plan; CLI (detect-change N/A, destroy-gate
PAUSED exit 3 y confirmado exit 0, apply-saved missing exit 1 y dry-run exit
0, gate PASS/FAIL/PAUSED, uso exit 2); wiring del job, artifact y membership.
