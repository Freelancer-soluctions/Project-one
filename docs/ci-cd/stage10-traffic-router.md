# Stage 10 — Traffic Router (ALB / Gateway API)

Change `cd-stage10-traffic-router`. **Bloqueante para ALB; advisory para
Gateway API hasta decision** (ADR-0001 cierra la decision a favor de ALB).
Implementa el item 6 de la caja DEPLOY Stage 10 (§14.9 y diagrama §23.3).

## 1. Reglas

- **ALB bloqueante por defecto** (D1): AWS Load Balancer Controller
  **>= 1.1.5**, **IP mode** (`targetType: ip`), `--aws-region` configurado y
  **permisos ELB de lectura** (`elasticloadbalancing:DescribeTargetGroups` y
  `elasticloadbalancing:DescribeTargetHealth`). Si falta cualquiera → FAIL
  fail-closed.
- **Target group healthy** (D3): `state: healthy` o todos los targets sanos
  (`healthyTargets === totalTargets > 0`). Si no → FAIL.
- **Gateway API advisory** (D2): con el ADR aceptado que selecciona ALB,
  `gateway-api` emite `ADVISORY` (exit 0) con warning. Solo un ADR aceptado
  con `Decision: Gateway API` lo vuelve bloqueante (exige
  `gatewayReady=true`).
- **Decision ALB vs Gateway API** (D5): ADR
  `docs/adr/ADR-0001-stage10-traffic-router.md` (**Status: Accepted**,
  **Decision: ALB**).
- **Sin router** (D4): modo best-effort por replica, documentado abajo.

## 2. Script

`scripts/ci/stage10-traffic-router.mjs`:

- Entradas: `--router` (`auto|alb|gateway-api|none`; env
  `STAGE10_TRAFFIC_ROUTER`, default `auto`), `--alb-status <archivo-o-json>`
  (env `STAGE10_ALB_STATUS`), `--adr` (default
  `docs/adr/ADR-0001-stage10-traffic-router.md`), `--gateway-ready`
  (`STAGE10_GATEWAY_API_READY`), `--now`, `--out` (default
  `stage10-reports/traffic-router.json`).
- `alb-status` JSON: `{ controllerVersion, targetType: 'ip', awsRegion,
permissions: [...], targetGroup: { arn, state, healthyTargets, totalTargets } }`.
  `permissions` acepta array o mapa `{ nombre: true }`.
- Modo `auto`: con `alb-status` presente → ALB; sin `alb-status` → `none`
  (best-effort N/A, exit 0).
- Salida `kind: stage10-traffic-router` con `verdict`
  (`PASS|FAIL|N/A|ADVISORY`), `router: { requested, mode }`, `adr`
  (`closed`, `status`, `selected`), `alb.checks` (`version`, `ipMode`,
  `awsRegion`, `elbPermissions`, `targetGroupHealthy`), `alb.targetGroup`,
  `gateway`, `bestEffort`, `warnings`, `errors`.
- Exit: 0 `PASS`/`N/A`/`ADVISORY`; 1 `FAIL`; 2 error de uso/escritura.
- Funciones puras exportadas: `compareVersions`, `validateAlbController`,
  `evaluateAdrStatus`, `evaluateGate`; constantes `REPORT_KIND`,
  `MIN_AWS_LB_CONTROLLER_VERSION`, `REQUIRED_ELB_PERMISSIONS`,
  `DEFAULT_ADR_PATH`.

## 3. Modo best-effort sin router (D4, task 1.4)

Cuando no hay router configurado (`STAGE10_TRAFFIC_ROUTER=none`, o `auto` sin
`vars.STAGE10_ALB_STATUS`):

- El job devuelve **N/A** (`exit 0`) y registra
  `bestEffort: { byReplica: true, documented: true }`.
- El canary de Argo Rollouts sigue en modo **best-effort por replica**: los
  pasos 5 → 25 → 50 → 100 se aproximan por proporcion de pods, **no** por
  porcentaje real de trafico.
- La limitacion queda documentada (este documento y el ADR-0001). Los pesos
  reales requieren ALB (o un ADR futuro que seleccione Gateway API).

## 4. Job en `deploy.yml`

- `cd-stage10-traffic-router` (Stage 10 DEPLOY),
  `needs: [cd-stage10-canary-strategy]`, `if: success()`,
  `permissions: { contents: read }`, `timeout-minutes: 5`.
- Ejecuta el script con `vars.STAGE10_TRAFFIC_ROUTER`,
  `vars.STAGE10_ALB_STATUS`, `vars.STAGE10_GATEWAY_API_READY` y
  `docs/adr/ADR-0001-stage10-traffic-router.md`.
- Sube `evidence-stage10-traffic-router-<run_id>` (`if: always()`, 90 dias).
- `cd-stage10-canary-analysis-rollback` consume el router via
  `needs: [cd-stage10-traffic-router]`.
- Agregador: membership en `stage10-deploy-strategy` (dueño
  `cd-stage10-deploy-aggregator-topology`); `deploy-production.needs` engancha
  el agregador, no el job individual.

## 5. Pruebas

`scripts/ci/stage10-traffic-router.test.mjs`: version minima y comparacion
semver; permisos ELB obligatorios (array y objeto); target group healthy;
version < 1.1.5; targetType no IP; region ausente; permisos faltantes; target
group unhealthy/parcial/vacio; `alb-status` ausente o invalido; ADR aceptado
ALB, propuesto, Gateway API; Gateway API advisory con ADR ALB o sin ADR;
Gateway API bloqueante con ADR Gateway API (`gatewayReady` true/false); N/A
best-effort; `auto` con ALB; router invalido; CLI de todos los casos; wiring
del job, artifact, `needs`, membership y ADR.
