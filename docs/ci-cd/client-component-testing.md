# Component tests de cliente — colocación real y desviación

> Change: `client-component-testing-update`. Documenta dónde corren realmente los component tests
> (Vitest + Testing Library) y la desviación frente a §23.3 del pipeline empresarial.

## 1. Colocación real: Stage 2

| Elemento  | Implementación                                                                       |
| --------- | ------------------------------------------------------------------------------------ |
| Job       | `test-unit-client` (`Prebuild Tests: Unit - Client`) en `ci.yml`.                    |
| Stage     | **Stage 2 (pre-build)**, dentro de `prebuild-tests-complete.needs`.                  |
| Runner    | 1 runner, `maxWorkers: 1` en CI; `environment: jsdom`, `pool: forks`.                |
| Scope     | `repo-discovery`: `client == true` o `shared == true`.                               |
| Selección | TIA diff-scoped (`test:changed:ci`) con guard D7 → suite completa si 0 tests.        |
| Gate      | **Blocking**: sin `continue-on-error`; un rojo propaga al agregador.                 |
| Cobertura | `client-coverage` consume el artifact `coverage-client-shard-1` y aplica thresholds. |

Los component tests (`*.ui.test.js` / `*.test.jsx`) se ejecutan en el mismo comando que el resto de la
suite de cliente (`npm run test:coverage:ci --workspace=apps/client`); no hay job ni stage separado.

## 2. Desviación respecto a §23.3

§23.3 (`docs/ci-cd/ci-cd-pipeline-empresarial.md`) pinta “Component Tests (Testing Library/Vitest) ·
Sharding/paralelización target < 5 min” dentro de Stage 4 (post-build). La implementación real los
ejecuta en Stage 2.

| Aspecto     | §23.3 (Stage 4)         | Real (Stage 2)                   |
| ----------- | ----------------------- | -------------------------------- |
| Stage       | Post-build (artifact)   | Pre-build (source-level)         |
| Job         | Caja de component tests | `test-unit-client`               |
| Dependencia | `build` / `client-dist` | Ninguna (solo checkout + setup)  |
| Feedback    | Después del build       | Inmediato, antes de gastar build |
| Regresión   | Stage 4                 | Stage 2 + Stage 7 para E2E       |

**Justificación**

- Los component tests son _source-level_: no necesitan el artefacto compilado ni infraestructura, así que
  Stage 2 es su sitio natural (Fowler/AWS; §23.3 ya admite el subconjunto rápido source-level en Stage 2).
- Ejecutarlos en Stage 4 duplicaría el mismo riesgo más tarde y retrasaría el feedback; el build solo debe
  empezar cuando la suite rápida está verde.
- §23.3 mezcla en una caja dos cosas distintas: los component tests (Stage 2) y el target de sharding
  (capacidad dormida, ver §3). Este change separa ambas.

La migración a Stage 4 queda como decisión futura y **no** forma parte de este change.

## 3. Sharding: dormido por diseño, seguridad ya presente

Medición real documentada en [`docs/learning/test-sharding.md`](../learning/test-sharding.md) §4.1:
suite de `test-unit-client` **145-166 s**, job completo **259-282 s** (4 corridas de CI). Ambos quedan por
debajo del umbral de activación de 5 min, por lo que la matriz N=2 está **N/A/dormida**: shardear
añadiría ~36 % de minutos facturados sin reducir el wall-time de forma útil.

Lo que **sí** está implementado y verificado:

| Pieza                          | Estado                                                                                          |
| ------------------------------ | ----------------------------------------------------------------------------------------------- |
| Merge gate preparado para N>1  | `client-coverage` descarga `coverage-client-shard-*`, mergea blobs y evalúa thresholds una vez. |
| Nombre inmutable por shard     | Artifact actual `coverage-client-shard-1`; al activar N=2 pasa a `shard-${{ matrix.shard }}`.   |
| Guard N=0 / artifacts ausentes | `Validate shard artifacts` falla si faltan blobs o `coverage-summary.json`.                     |
| Propagación de fallo de shard  | `Propagate shard failure` si `needs.test-unit-client.result` es failure.                        |
| `forbidOnly` / `allowOnly`     | Vitest: `allowOnly: CI !== 'true'`; Playwright: `forbidOnly: !!CI`.                             |
| Reproducción local de shard    | `npx vitest run --shard=2/4` documentado en `docs/learning/test-sharding.md` §2.                |

**Conclusión de la verificación (task 2.1):** la suite completa sigue < 5 min, no hay matriz activa y los
safety gates (`test-sharding-safety-gates`) están en su sitio; no se activa sharding en este change.

## 4. Cuándo reconsiderar

Activar la matriz solo si `test-unit-client` supera **≥ 300 s de job** o **≥ 240 s de suite** en 3
corridas consecutivas (gate G2 de `docs/learning/test-sharding.md`). En ese momento: pasar el artifact a
`shard-${{ matrix.shard }}`, añadir `strategy.matrix.shard` y ejecutar `vitest --shard=${{ matrix.shard }}/N`,
manteniendo el merge gate y la propagación de fallo ya existentes.

## 5. Verificación de esta documentación

- `test-unit-client` sigue en `prebuild-tests-complete.needs` y sin `continue-on-error`.
- No existe `matrix:` de sharding en `ci.yml`; el artifact sigue en `coverage-client-shard-1`.
- `allowOnly`/`forbidOnly` presentes en los configs de Vitest y Playwright.
- `openspec validate client-component-testing-update --strict` pasa.
