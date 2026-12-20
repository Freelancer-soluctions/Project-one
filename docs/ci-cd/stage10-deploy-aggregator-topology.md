# Stage 10 — Deploy Aggregator Topology

Change `cd-stage10-deploy-aggregator-topology`. **Bloqueante.** Topologia de
los 8 agregadores `stage10-deploy-*` en
`scripts/ci/stage-aggregator-verdict.mjs` y `.github/workflows/deploy.yml`
(region `STAGE 10 DEPLOY AGGREGATORS`), siguiendo el patron de
`cd-stage9-aggregator-topology`.

## 1. Modos y mapeo job -> modo (D1, D2)

`STAGE10_TOPOLOGY` define 8 modos y 12 member jobs. Cada job Stage 10 se mapea
a exactamente un modo:

| Modo                           | Member jobs                                                                                     |
| ------------------------------ | ----------------------------------------------------------------------------------------------- |
| `stage10-deploy-preconditions` | `cd-stage10-deploy-preconditions`                                                               |
| `stage10-deploy-iac`           | `cd-stage10-iac-apply`                                                                          |
| `stage10-deploy-db`            | `cd-stage10-db-expand`                                                                          |
| `stage10-deploy-strategy`      | `cd-stage10-canary-strategy`, `cd-stage10-traffic-router`                                       |
| `stage10-deploy-analysis`      | `cd-stage10-canary-analysis-rollback`, `cd-stage10-roll-forward-hotfix`                         |
| `stage10-deploy-cdn`           | `cd-stage10-cdn-invalidation`                                                                   |
| `stage10-deploy-testing`       | `testing-production-smoke`                                                                      |
| `stage10-deploy-governance`    | `cd-stage10-deployment-event-record`, `cd-stage10-immutable-release`, `cd-stage10-dora-capture` |

Nota: el spec de requirements menciona 7 modos; el design (D1), tasks
y review findings v2 fijan **8 modos** incluyendo `stage10-deploy-governance`
(3 jobs de governance). Se implementan los 8.

## 2. Veredicto estricto (D3)

- Skip set vacio en los 8 modos (`DISABLED_JOBS[mode] = new Set()`).
- Un `failure`, `cancelled` o `skipped` en `needs` tine el agregador (exit 1).
- **N/A via exit 0** (job que registra N/A y termina en success) cuenta como
  success; no es un skip. No hay skips autorizados para gates de produccion.

## 3. Jobs en `deploy.yml`

- Region `STAGE 10 DEPLOY AGGREGATORS`: 8 jobs `<modo>` con
  `needs: <members>`, `if: always()`, `runs-on: ubuntu-latest`,
  `timeout-minutes: 5`, `permissions: { contents: read }`, harden-runner +
  checkout + step
  `node scripts/ci/stage-aggregator-verdict.mjs <modo>` con
  `NEEDS: ${{ toJSON(needs) }}`.
- Region `STAGE 10: PLACEHOLDERS DE MEMBER JOBS`: jobs placeholder (notice)
  para los member jobs de changes pendientes:
  `cd-stage10-deploy-preconditions`, `cd-stage10-roll-forward-hotfix`,
  `cd-stage10-deployment-event-record`, `cd-stage10-immutable-release`,
  `cd-stage10-dora-capture`, `testing-production-smoke`. Existen para que los
  agregadores puedan declarar `needs` y pasar actionlint. Cada change
  consumidor los reemplaza por su job real.

## 4. Raiz y verificacion de ciclo (D5)

- `deploy-production.needs` incluye los 8 agregadores `stage10-deploy-*` y
  **ningun** member job individual.
- `validateStage10Topology({ jobs })` (exportada por
  `stage-aggregator-verdict.mjs`) verifica:
  1. cada modo esta definido en el agregador;
  2. cada member job del mapeo existe en el workflow;
  3. cada job Stage 10 del workflow (`cd-stage10-*` o
     `testing-production-smoke`) esta mapeado a exactamente un modo;
  4. cada agregador declara `needs` igual a sus members;
  5. `deploy-production.needs` contiene los 8 agregadores y ningun member;
  6. no hay ciclo hacia `deploy-production`.
- Cualquier error → lista no vacia (la prueba exige `[]` sobre `deploy.yml`).

## 5. Pruebas

`scripts/ci/stage-aggregator-verdict.test.mjs` (bloques Stage 10):
8 modos × success/failure/cancelled/skipped; CLI `stage10-deploy-db` exit 0;
los 8 jobs agregador en la region `STAGE 10 DEPLOY AGGREGATORS` con
`always()`, timeout 5 y verdict step; mapeo de los 12 jobs y `needs`;
`deploy-production.needs` enganchado a los agregadores sin ciclo; fallos de
topologia (job sin modo, member faltante, needs distinto, ciclo hacia
`deploy-production`); agregacion por modo (strategy con traffic-router
failure, governance con dora-capture skipped).

## 6. Limites

- No se ejecuto el workflow en GitHub Actions; la verificacion es estatica
  (parseo YAML en tests + actionlint) y unitaria.
- 6 member jobs son placeholders hasta que aterricen sus changes
  (`cd-stage10-deploy-preconditions`, `cd-stage10-roll-forward-hotfix`,
  `cd-stage10-deployment-event-record`, `cd-stage10-immutable-release`,
  `cd-stage10-dora-capture`, `cd-stage10-production-smoke`). Los agregadores
  ya los agregan y fallaran si alguno falla o se salta.
