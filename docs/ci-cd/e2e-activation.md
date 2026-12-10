# Job E2E completo — estado y ruta de activación

> Job `e2e` de `.github/workflows/ci.yml`, definido originalmente para Stage 4. Change: `ci-e2e-activation`.
> Este change es **documental**: el job permanece desactivado (`if: false`) y no se modifica su implementación.

## 1. Estado actual (desactivado por diseño)

| Elemento                   | Estado                                                                                        |
| -------------------------- | --------------------------------------------------------------------------------------------- |
| Job `e2e`                  | `if: false` (“Disabled for incremental CI”).                                                  |
| `postbuild-tests-complete` | Incluye `e2e` en `needs`; su skip está autorizado en `DISABLED_JOBS['postbuild-tests']`.      |
| Suite                      | `npx playwright test --project=chromium` (suite completa, no solo `@critical`).               |
| Evidencia                  | `evidence-e2e-<run_id>` ya cableada (`JUnit + test-results/`), inactiva mientras no corra.    |
| TIA                        | **No implementada** en el job: el comentario de `ci.yml` fija el patrón a heredar al activar. |

El skip es permanente y explícito: quitarlo del `needs` o dejarlo sin autorización rompería
`postbuild-tests-complete` (agregador estricto).

## 2. Precedencia: quién posee qué

| Capacidad                                                                         | Dueño                                            | Dónde   |
| --------------------------------------------------------------------------------- | ------------------------------------------------ | ------- |
| Happy paths críticos (`@critical`) en PR                                          | `ci-e2e-ephemeral-critical` (job `e2e-critical`) | Stage 4 |
| Regresión E2E completa (negativos, validaciones, responsive, módulos secundarios) | Pipeline Stage 7                                 | Stage 7 |

- `e2e-critical` es la **segunda línea de defensa** de Fowler: corre contra el artefacto del Stage 3
  (`transfer-package` + `client-dist`) y no duplica la regresión completa.
- El job `e2e` **no se activa** mientras `e2e-critical` cubra Stage 4. Activar ambos solaparía el mismo
  riesgo y multiplicaría el tiempo de PR.
- La suite completa no se “activa en Stage 4”: su destino es Stage 7. Ver
  [`docs/ci-cd/e2e-critical.md`](e2e-critical.md) §6.

## 3. Ruta de activación (solo si se decide explícitamente)

Prerrequisitos antes del flip:

1. **Decisión de alcance**: Stage 4 corre suite completa (no recomendado; contradice la separación de
   arriba) o el job se promueve como base de Stage 7. Sin decisión escrita, no se activa.
2. **Entorno reproducible**: mismo contrato que `e2e-critical` (PostgreSQL service, migraciones + seed
   determinista, backend y frontend desde artefactos, sin rebuild).
3. **Presupuesto**: medir la suite completa y fijar `timeout-minutes` con margen; no activar con retries
   como sustituto de estabilidad.
4. **Evidencia**: confirmar que `evidence-e2e-<run_id>` sube JUnit + traces/capturas con `if: always()`.

Cambios exactos al activar:

1. **Quitar el `if: false`** del job `e2e` en `ci.yml` y sustituirlo por el path-scope que corresponda
   (`repo-discovery.outputs.client|shared` si depende de `client-dist`; `server|shared` si además usa la
   imagen).
2. **Quitar `e2e` de `DISABLED_JOBS['postbuild-tests']`** en `scripts/ci/stage-aggregator-verdict.mjs`
   (hoy línea ~49). Si no se quita, el agregador seguirá autorizando un skip que ya no existe y ocultará
   un job que nunca corre.
3. **Añadir la cláusula TIA** descrita en el comentario del job: step `Resolve TIA scope`
   (diff-scoped vs full), `reports/tia-scope.txt`, rama `test:e2e:changed` con `--changed origin/main` y
   guard D7 (0 tests seleccionados → suite completa ruidosa, nunca verde vacío). El patrón es el de
   `test-integration` (change `tia-hardening`, tasks 6.1/6.2).
4. **Registrar el modo de activación** (blocking desde día 1) y confirmar que los E2E no se cuarentenan
   como excepción a la política de flaky: un rojo se corrige o se revierte.
5. **Actualizar `needs`/skip authorization** del agregador y cubrirlo con `npm run test:scripts`.

Rollback: revertir esos cambios devuelve el job a `if: false` y a su skip autorizado; no hay estado externo
que limpiar.

## 4. Verificación de esta documentación

- `e2e` sigue en `needs` de `postbuild-tests-complete` (sin job nuevo).
- `e2e` sigue autorizado como disabled en el agregador y cubierto por `npm run test:scripts`.
- `openspec validate ci-e2e-activation --strict` pasa.
