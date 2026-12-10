# E2E crítico efímero — Stage 4

> Job `e2e-critical` de `.github/workflows/ci.yml`, definido por el change `ci-e2e-ephemeral-critical`. Es la
> **segunda línea de defensa** (Fowler): en el PR corren solo los happy paths críticos; la regresión completa sigue en
> Stage 7. El job `e2e` completo permanece `if: false` y no se activa aquí.

## 1. Subset `@critical`

El proyecto Playwright `critical` (`e2e/playwright.critical.config.js`) filtra por tag `@critical`:

| Journey                                | Spec                        | Por qué es crítico               |
| -------------------------------------- | --------------------------- | -------------------------------- |
| Login válido + sesión persistida       | `tests/login.spec.js`       | puerta de entrada de toda la app |
| Listado de usuarios                    | `tests/users-crud.spec.js`  | módulo core de administración    |
| Listado de ventas                      | `tests/sales-view.spec.js`  | módulo core de negocio           |
| Pedidos de cliente + editor de detalle | `tests/orders-view.spec.js` | flujo comercial principal        |

- No incluye validaciones de formularios, responsive, accesibilidad ni casos negativos: eso es regresión (Stage 7).
- Añadir un journey al subset = añadir `@critical` al título del test; el config lo recoge sin listas duplicadas.

## 2. Entorno efímero (una sola vía)

| Pieza    | Implementación                                                                  |
| -------- | ------------------------------------------------------------------------------- |
| Backend  | `transfer-package` del Stage 3 → `docker load` + `docker tag` (**sin rebuild**) |
| Frontend | artifact `client-dist` servido con `scripts/ci/serve-static.mjs`                |
| DB       | service `postgres:16-alpine` + migraciones y seed determinista                  |
| S3       | service `floci/floci:1.5.31`                                                    |
| Destroy  | `docker rm -f e2e-critical-backend` en `if: always()`                           |

Se descartaron Vercel/Qovery (contexto AWS ECS Fargate) y el polling cross-workflow: `build` es reusable en el mismo
run y el artifact se descarga con `actions/download-artifact`.

**Dueño único del seed** (task 0.4b): [`scripts/ci/seed-ephemeral-db.mjs`](../../scripts/ci/seed-ephemeral-db.mjs)
es la única implementación. Aplica migraciones, `prisma/seed.ts` y concede al admin todos los permisos (BD desechable).
Lo comparten `e2e-critical` y `schemathesis-blackbox`; ninguno duplica pasos de seed.

## 3. Activación y skip

- `needs: [repo-discovery, build]`, `if: client == true || shared == true`: necesita `client-dist` y la imagen.
- Si no cambió el frontend ni `shared`, el job se salta y el agregador autoriza el skip (scope `client` en
  `stage-aggregator-verdict.mjs`, probado en `npm run test:scripts`).
- El job está en `needs` de `postbuild-tests-complete`.
- `if: false` del job `e2e` completo se mantiene intacto; su estado y ruta de activación están en
  [`docs/ci-cd/e2e-activation.md`](e2e-activation.md).

## 4. Trace y evidencia

- `trace: 'on-first-retry'`: traza solo cuando un test falla y se reintenta.
- Artifact `evidence-e2e-ephemeral-<run_id>` con `if: always()` y retención 30 días (≤400):
  `reports/junit-e2e-critical.xml` + `reports/test-results-critical/` (traces, screenshots, videos).
- Ver [`docs/quality/test-evidence-convention.md`](../quality/test-evidence-convention.md).

## 5. Presupuesto

- Objetivo: subset < 5 min. El job tiene `timeout-minutes: 15` para absorber instalación de navegador + seed; si el
  subset crece por encima de 5 min, se recorta el número de journeys, no se sube el presupuesto.
- 2 retries en CI (máximo permitido por la política de flaky) para absorber inestabilidad de infra; no se usa retry
  para tapar un fallo funcional.

## 6. Relación con Stage 7

- Stage 4 (`e2e-critical`): feedback rápido de happy paths sobre el artefacto que se va a promover.
- Stage 7: regresión E2E completa (casos negativos, validaciones, responsive, módulos secundarios) sobre el entorno
  desplegado. No hay duplicación: el subset es intencionadamente un subconjunto.

## 7. Verificación local

```bash
# Requiere el backend efímero en :3000 y apps/client/dist construido
npm --prefix e2e run test:critical -- --list     # enumera los journeys @critical
npm --prefix e2e run test:critical               # levanta el frontend estático y corre el subset
```
