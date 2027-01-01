# Spec Delta

## MODIFIED Requirements

### Requirement: Descarga por patrón de todos los artifacts de shard

El puente SHALL descargar **todos** los artifacts de cobertura de las shards del workspace con un patrón (`coverage-<ws>-shard-*`) y `merge-multiple: true` hacia `apps/<ws>/`, restaurando por completo el directorio de blobs del reporter `blob` **y** el directorio de coverage del workspace. La ruta de blobs SHALL ser **una única fuente de verdad consistente en los cuatro puntos** que la consumen: (1) escritura por los scripts `*:ci`, (2) `path` del `upload-artifact` de cada shard, (3) validación de entrada del merge y (4) directorio que lee `--merge-reports`. Bajo el Vitest instalado (5.1.2) la ruta efectiva SHALL ser el default del reporter blob, `.vitest/blob/`, **sin** fijar `outputFile.blob` a un filename: un filename fijo NO recibe sufijo de shard (verificado empíricamente — dos shards escribirían el mismo `blob.json` y `merge-multiple` los pisaría en silencio, produciendo una cobertura mergeada parcial que pasa el guard N=0). El default sí es shard-safe: `.vitest/blob/blob-<index>-<count>.json` con `--shard=k/N` y `.vitest/blob/blob.json` sin sharding (verificado bajo 5.1.2). El pin de `outputFile.blob` existente en el workspace server (`vitest-reports/blob.json`) SHALL eliminarse de config y scripts. Un test controlado SHALL verificar que la ruta que escribe un script `*:ci` coincide exactamente con la ruta que valida, sube y mergea el puente. Cada shard SHALL subir su artifact con `path` multilínea que cubra `apps/<ws>/.vitest/blob/` **y** su directorio de coverage (LCA = `apps/<ws>`, de modo que las rutas relativas se conserven en el artifact) con `include-hidden-files: true` (`.vitest/` es directorio oculto y `upload-artifact@v4+` lo excluiría por defecto). Los nombres de artifact de shard SHALL incluir el índice de shard para evitar la colisión de nombres que `upload-artifact@v4+` resuelve descartando duplicados. Los comentarios de config que citen la versión de Vitest SHALL referenciar la instalada (5.1.2), no 4.1.11.

#### Scenario: N=2 shards suben artifacts con índice

- **WHEN** `test-unit-client` corre con `matrix.shard: [1, 2]` y ambas suben `coverage-client-shard-1` y `coverage-client-shard-2` (cada uno con su coverage y `.vitest/blob/`)
- **THEN** el puente descarga ambos por patrón `coverage-client-shard-*` con `merge-multiple: true` hacia `apps/client/`, restaurando `.vitest/blob/` (con `blob-1-2.json` y `blob-2-2.json` sin pisarse) y el coverage sin colisión
- **Test:** Integration

#### Scenario: N=1 (estado actual, sin matriz)

- **WHEN** el job de tests es single-runner y sube un único artifact `coverage-client-shard-1`
- **THEN** el patrón `coverage-client-shard-*` lo captura, el blob escrito es `.vitest/blob/blob.json` y el puente opera idéntico a con N>1 (sin rama especial que pueda romperse al pasar a matriz)
- **Test:** Integration

#### Scenario: Ruta de blobs consistente entre escritura, upload, validación y merge

- **WHEN** se ejecuta un script `*:ci` del workspace con `CI=true` bajo Vitest 5.1.2
- **THEN** el blob se escribe en `.vitest/blob/` (default v5, sin pin), el `path` del artifact lo incluye, la validación N=0 lo encuentra en `.vitest/blob/` y `--merge-reports=.vitest/blob` lee el mismo directorio — las cuatro puntas apuntan a la misma ruta y un test controlado lo verifica
- **Test:** Integration

#### Scenario: Filename pineado NO se usa (riesgo de colisión descartado)

- **WHEN** se evalúa pinear `outputFile.blob` a un filename fijo para "mantener la ruta canónica"
- **THEN** la decisión lo rechaza: bajo `--shard=k/N` el filename fijo no recibe sufijo, ambas shards escriben el mismo path y `merge-multiple` pisa un blob por otro → cobertura parcial silenciosa; se elimina el pin existente del server en lugar de replicarlo
- **Test:** Integration

#### Scenario: Comentarios de config citan la versión instalada

- **WHEN** se leen `apps/server/vitest.config.ts` y `apps/client/vitest.config.js`
- **THEN** los comentarios referencian Vitest 5.1.2 (no 4.1.11) en lo que respecta a semántica de blobs y thresholds
- **Test:** Integration

### Requirement: Validación de presencia por shard antes de medir

Antes de ejecutar cualquier merge o evaluación, el puente SHALL verificar dos entradas distintas: (1) el directorio de blobs `.vitest/blob/` del workspace existe y no está vacío tras la descarga (**entrada del merge**), y (2) `coverage-summary.json` del directorio de coverage existe (**entrada del gate**). Cada ausencia SHALL fallar el job con un `::error::` explícito y un mensaje distinto según la entrada faltante; nunca se evalúa un 0% derivado de un merge parcial. El guard N=0 SHALL distinguir: upstream salteado → el puente **se salta** (propagación vía `if`, sin `::error::`); upstream corrió pero artifacts/blobs ausentes → `::error::` + `exit 1`. En ningún caso se mergeará vacío ni se emitirá verde con cobertura 0%.

#### Scenario: Artefacto de shard ausente

- **WHEN** la matriz declara N=2 pero sólo llega 1 artifact (o ninguno) tras la descarga
- **THEN** el paso de validación termina con `exit 1` y un `::error::` que indica "coverage artifact missing" sin llegar a `check-coverage.mjs`
- **Test:** Integration

#### Scenario: Upstream salteado — el puente se salta

- **WHEN** `test-unit-<ws>` termina con `result: 'skipped'` (matriz desactivada o condición que excluye el test job)
- **THEN** `<ws>-coverage` NO se ejecuta (el `if` hereda el skip por `needs.test-unit-<ws>.result != 'skipped'`) y no emite `::error::` alguno
- **Test:** Integration

#### Scenario: Upstream corrió pero faltan artifacts o blobs

- **WHEN** `test-unit-<ws>` corrió (`result` distinto de `skipped`) pero tras la descarga falta `coverage-summary.json` o `.vitest/blob/` está vacío
- **THEN** el puente termina con `exit 1` y un `::error::` de mensaje distinto según la entrada faltante, sin llegar nunca a mergear ni a evaluar cobertura vacía
- **Test:** Integration

### Requirement: Orden canónico shard → merge → check-coverage

El puente SHALL respetar el orden irrompible: (1) descargar artifacts, (2) mergear el formato nativo de las shards (`vitest --merge-reports --coverage`) regenerando el informe completo, (3) sólo entonces invocar `scripts/ci/check-coverage.mjs` sobre el summary mergeado. El paso de merge SHALL ejecutarse con `working-directory: apps/<ws>` y SHALL especificar **explícitamente** el directorio de blobs con `--merge-reports=.vitest/blob` (bajo Vitest 5.1.2 el default de `--merge-reports` es `.vitest/blob`; el flag explícito elimina la dependencia de que el default no cambie de nuevo). El merge SHALL invocarse **sin** `--reporter=blob` (el merge no ejecuta tests; el flag escribiría un blob espurio) y SHALL usar una **config de merge sin `coverage.thresholds`**: verificado bajo 5.1.2, `vitest --merge-reports --coverage` evalúa los thresholds de la config y falla con exit 1 ante cobertura parcial, lo que rompería D18 (el carril diff-scoped llegaría rojo al merge antes de que `check-coverage.mjs --advisory` pudiera reportar). Neutralizar thresholds en el paso de merge mantiene a `check-coverage.mjs` (que lee la config principal como SSOT) como **único evaluador** de thresholds, preservando D18 y el bloqueo en scope full. El merge requiere la misma instalación de dependencias que los tests (invoca Vitest). `autoUpdate` nunca habilitado en CI.

#### Scenario: Merge regenera cobertura completa sin evaluar thresholds

- **WHEN** llegan N artifacts con blobs en `.vitest/blob/` y directorios de coverage por shard
- **THEN** el paso de merge ejecuta `vitest --merge-reports=.vitest/blob --coverage --config <merge-config>` con `working-directory: apps/<ws>`, regenera `coverage-summary.json` completo correspondiente a la suite union de las shards y termina en éxito aunque los thresholds de la config principal no se cumplan (no evalúa)
- **Test:** Integration

#### Scenario: Carril diff-scoped no falla en el merge (D18 preservado)

- **WHEN** una corrida TIA `changed` mergea cobertura parcial (módulos intocados en 0%)
- **THEN** el paso de merge termina en éxito y `check-coverage.mjs --advisory` emite el `::notice::` de umbral diferido — el primer rojo por thresholds sólo puede venir de `check-coverage.mjs` en scope full
- **Test:** Integration

#### Scenario: check-coverage corre sólo post-merge y es el único evaluador

- **WHEN** el merge termina correctamente
- **THEN** se invoca `node scripts/ci/check-coverage.mjs <workspace> [reports-dir] [--type unit]` sobre el summary mergeado, no sobre la cobertura de una shard individual, y es el único paso del puente que evalúa thresholds
- **Test:** Integration

- **WHEN** el merge termina correctamente
- **THEN** se invoca `node scripts/ci/check-coverage.mjs <workspace> [reports-dir]` sobre el summary mergeado, no sobre la cobertura de una shard individual
- **Test:** Integration

#### Scenario: Merge regenera cobertura completa

- **WHEN** llegan N artifacts con blobs en `.vitest/blob/` y directorios de coverage por shard
- **THEN** el paso de merge ejecuta `vitest --merge-reports --coverage` con `working-directory: apps/<ws>` y regenera `coverage-summary.json` completo correspondiente a la suite union de las shards

#### Scenario: check-coverage corre sólo post-merge

- **WHEN** el merge termina correctamente
- **THEN** se invoca `node scripts/ci/check-coverage.mjs <workspace> [reports-dir]` sobre el summary mergeado, no sobre la cobertura de una shard individual

### Requirement: Blob reporter disponible sólo en CI

El reporter `blob` de Vitest SHALL estar habilitado únicamente cuando la corrida es de CI (`CI=true`), por flag `--reporter=blob` en los scripts `*:ci`. La escritura SHALL resolver al default del reporter bajo el Vitest instalado (`.vitest/blob/` en 5.1.2) sin pinear `outputFile.blob` a un filename fijo. El tier local (desarrollo, `npm run test:coverage`) no SHALL escribir blobs ni cambiar sus reporters actuales.

#### Scenario: Corrida local sin blobs

- **WHEN** un desarrollador ejecuta `npm run test:coverage` en un workspace con `CI` sin definir
- **THEN** los reporters son los actuales (`text`, `json-summary`, `html` en `coverage.reporter`) y no se genera ningún directorio `.vitest/blob/` con blobs
- **Test:** Integration

#### Scenario: Corrida CI escribe blobs por shard

- **WHEN** el job de tests corre en GitHub Actions (`CI=true`) con `--shard=k/N` bajo Vitest 5.1.2
- **THEN** cada shard escribe sus blobs en `.vitest/blob/blob-<index>-<count>.json` (default v5, sin pin) además del coverage, y el artefacto subido lo incluye (`include-hidden-files: true`, directorio oculto)
- **Test:** Integration

## ADDED Requirements

### Requirement: Cobertura cruda por shard como artifact individual

Cada shard SHALL mantener su cobertura cruda publicada como artifact individual con nombre indexado `coverage-<ws>-shard-<i>` (ya presente en el flujo) con `if: always()` y **retención ≥ 14 días** — paridad con el artifact mergeado — de modo que una sospecha sobre la cobertura de una shard concreta pueda inspeccionarse sin re-ejecutar la corrida, incluida una revisión que ocurra días después del merge. El artifact mergeado (`coverage-merged-<ws>`) sigue siendo la única entrada del gate; el crudo es solo evidencia de diagnóstico y nunca se evalúa contra thresholds.

#### Scenario: Diagnóstico de una shard sospechosa

- **WHEN** el merged report muestra un drop de cobertura atribuible a una shard y el revisor lo investiga hasta 14 días después
- **THEN** existe el artifact `coverage-<ws>-shard-<i>` con el coverage y los blobs de esa shard, descargable individualmente para inspección
- **Test:** Integration

#### Scenario: El crudo nunca alimenta el gate

- **WHEN** el puente evalúa thresholds
- **THEN** lee únicamente el `coverage-summary.json` resultante del merge; los artifacts crudos por shard no participan en `check-coverage.mjs`
- **Test:** Integration

### Requirement: Métricas de duración del merge

El puente SHALL publicar en su job step summary las métricas de tiempo del propio merge: duración de la descarga de artifacts, duración del paso de merge (`--merge-reports --coverage`), duración total del puente y número de shards fusionadas. El objetivo advisory es que el merge represente < 20% del wall-time del puente; una superación sostenida (3 corridas consecutivas) SHALL registrarse como follow-up de re-balanceo en los artefacts del change que active sharding.

#### Scenario: Step summary del puente

- **WHEN** `client-coverage` termina (éxito o fallo tras ejecutar sus pasos)
- **THEN** el step summary lista download-time, merge-time, total y shard-count con formato legible (s o min)
- **Test:** Integration

#### Scenario: Merge excesivo genera follow-up

- **WHEN** merge-time / total > 0.20 en tres corridas consecutivas
- **THEN** se registra un follow-up de optimización en los artefacts del change de sharding correspondiente (advisory, no bloquea el PR)
- **Test:** Integration

### Requirement: Evidencia flaky agregada por workspace

La evidencia flaky de **todas** las shards del workspace SHALL agregarse en un único patrón de artifact por workspace antes de su consumo: cada shard sube su evidencia con nombre indexado (`flaky-evidence-<ws>-shard-<i>`) y el puente la descarga con patrón + `merge-multiple: true` hacia un directorio fusionado, validando presencia (para N declarada > 1, faltantes → `::error::` + `exit 1`, mismo tratamiento que el guard N=0 de cobertura). Con N=1 el nombre indexado es capturado por el patrón y el flujo es idéntico, sin rama especial. Los nombres SHALL permanecer compatibles con los consumidores existentes que seleccionan por prefijo (`startswith("flaky-evidence-")`, p. ej. `flaky-weekly.yml`), de modo que la renombrado no rompa la métrica semanal.

#### Scenario: N=2 evidencia fusionada

- **WHEN** la matriz corre con N=2 y ambas shards suben su evidencia flaky indexada
- **THEN** el puente y `flaky-weekly.yml` la descargan por patrón con `merge-multiple: true` y producen un único directorio de evidencia por workspace consumible por el análisis semanal de flaky
- **Test:** Integration

#### Scenario: Evidencia de shard ausente

- **WHEN** la matriz declara N=2 pero sólo llega la evidencia de 1 shard tras la descarga
- **THEN** el puente termina con `::error::` + `exit 1` (nunca verde con evidencia parcial)
- **Test:** Integration

#### Scenario: Consumidor por prefijo sigue funcionando

- **WHEN** `flaky-weekly.yml` selecciona artifacts con `startswith("flaky-evidence-")`
- **THEN** los nombres indexados `flaky-evidence-<ws>-shard-<i>` siguen casando con el prefijo y la métrica semanal no se interrumpe
- **Test:** Integration
