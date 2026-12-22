# Stage 10 — CDN Invalidation (CloudFront)

Change `cd-stage10-cdn-invalidation`. **Bloqueante si CloudFront en uso; no
bloquea el release (advisory post-100%).** Implementa el ultimo paso de la
caja DEPLOY Stage 10 (§14.9 y diagrama §23.3).

## 1. Reglas

- **Solo paths no versionados** (sin hash en el nombre) se invalidan.
  - Un nombre con hash (p. ej. `/assets/index-3f2a1b9c.js`,
    `/main.a1b2c3d4.css`) es un asset versionado y **no se invalida**.
- **Despues del 100%**: la invalidacion solo corre cuando el rollout llego al
  100% (`rolloutWeight === 100`). Si llega antes → FAIL.
- **Cuota**: 1.000 paths gratis/mes de **toda la cuenta AWS**. Un comodin
  (`*` o `/*`) cuenta como **1**. El gate lleva un contador por mes
  (`YYYY-MM`); si se excede la cuota → warning (no falla).
- **Sin CloudFront → N/A (exit 0)**: si no hay distribution id, se registra
  `N/A` y no bloquea el release.
- **Fallo de invalidacion → advisory (exit 0 + warning)**: no bloquea el
  release ni salta el gate smoke. El reporte registra el warning y el agregador
  estricto cuenta el job como success.

## 2. Paths por defecto

`deploy/cdn/invalidation-paths.txt`: lista de paths candidatos (uno por
linea, comentarios con `#`). Default: `/` y `/index.html`. Los assets con
hash se pueden listar: el gate los filtra y los reporta en `skipped`.

## 3. Script gate

`scripts/ci/stage10-cdn-invalidation.mjs` (Node + `child_process`):

- Entradas: `--distribution-id <id>` (o env
  `STAGE10_CLOUDFRONT_DISTRIBUTION_ID`), `--paths <p1,p2>` (repetible) o
  `--paths-file <archivo>` (default `deploy/cdn/invalidation-paths.txt`),
  `--rollout-weight <0..100>` (o env `STAGE10_ROLLOUT_WEIGHT`, default 100),
  `--monthly-limit <n>` (default 1000), `--quota-ledger <json>` (default
  `stage10-reports/cdn-quota.json`), `--dry-run`, `--now`, `--out` (default
  `stage10-reports/cdn-invalidation.json`).
- Implementacion: `aws cloudfront create-invalidation --distribution-id <id>
--paths <paths...>`.
- Salida: reporte `kind: stage10-cdn-invalidation` con `verdict`
  (`PASS | FAIL | N/A | ADVISORY`), `advisory`, `cloudfront`, `rolloutWeight`,
  `paths` (`invalidate`, `skipped`), `quota` (`used`, `additional`, `total`,
  `limit`, `remaining`, `status`), `invalidation` (`status`, `command`,
  `output`, `error`), `warnings`, `errors`.
- Exit: 0 PASS / N/A / ADVISORY, 1 FAIL (precondicion), 2 error de uso.

Checks (fail-closed en precondiciones):

1. `rolloutWeight` valido y `=== 100`; si no → FAIL.
2. Paths validos (`/...`, `*` o `/*`); invalido → FAIL.
3. CloudFront ausente → `N/A` (exit 0).
4. Clasificacion de paths: hashed → `skipped`; resto → `invalidate`.
5. Cuota: `ledger.count` del mismo mes + paths a invalidar; excedido →
   warning. Contador actualizado tras invalidacion exitosa.
6. Llamada AWS: exito → `PASS`; fallo → `ADVISORY` + warning (exit 0).

## 4. Job en `deploy.yml`

- `cd-stage10-cdn-invalidation` en Stage 10 DEPLOY,
  `needs: [cd-stage10-canary-analysis-rollback]`, `if: success()`,
  `permissions: { contents: read }`, `timeout-minutes: 10`.
- Ejecuta el script con `deploy/cdn/invalidation-paths.txt`,
  `vars.STAGE10_CLOUDFRONT_DISTRIBUTION_ID` (si falta → N/A) y
  `vars.STAGE10_ROLLOUT_WEIGHT` (default `100`).
- Sube `evidence-stage10-cdn-invalidation-<run_id>` (retencion 90 d).
- Agregador: membership declarada aqui; el registro en `stage10-deploy-*`
  (`needs`) solo lo escribe `cd-stage10-deploy-aggregator-topology`.

## 5. Pruebas

`scripts/ci/stage10-cdn-invalidation.test.mjs`: deteccion de hash, separacion
no versionados/versionados, path invalido, cuota bajo/sobre limite, reinicio
mensual, comodin cuenta 1, limite invalido; comando aws; smoke path no
versionado; fallo de invalidacion advisory; `runCloudFrontInvalidation` no
lanza; N/A sin CloudFront; FAIL antes del 100% y peso invalido; dry-run no
actualiza ledger; ledger actualizado en exito; warning de cuota; CLI N/A (0),
dry-run PASS (0), peso <100 FAIL (1), env vars; wiring del job en `deploy.yml`.

## 6. Limites

- No hay distribucion CloudFront ni credenciales AWS en este entorno; la
  llamada real a `aws cloudfront create-invalidation` no se ejecuto. La
  clasificacion, cuota y ramas PASS/N/A/ADVISORY/FAIL se prueban con
  invalidadores simulados y `--dry-run`.
- La infraestructura no declara CloudFront hoy (Terraform sin recursos CDN):
  el job registra `N/A` mientras `vars.STAGE10_CLOUDFRONT_DISTRIBUTION_ID` no
  este definida.
- El wiring completo al deploy a produccion (agregadores `stage10-deploy-*`)
  depende de `cd-stage10-deploy-aggregator-topology`.
