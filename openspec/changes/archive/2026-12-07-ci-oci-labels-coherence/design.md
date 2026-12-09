# Design

## Context

`version.json` (horneado en la imagen por `scripts/write-version.mjs`, con `GITHUB_SHA` + `SOURCE_DATE_EPOCH`) y las
etiquetas OCI (`docker/metadata-action`: `revision`, `created`, `source`, `version`) describen el mismo build. La
especificación OCI define las claves pero no exige comprobar coherencia: esto es una aserción de diseño propio para
trazabilidad (NIST SSDF PS.3.1).

El pipeline tenía ambos artefactos y ninguna verificación de que coincidieran con el commit.

## Goals / Non-Goals

**Goals:**

- Verificar que `version.json` corresponde al commit que construyó la imagen.
- Verificar que las etiquetas OCI coinciden con el commit, con `version.json` y, en releases, con el tag.
- Gate bloqueante cableado al agregador `build-quality-complete`.

**Non-Goals:**

- No generar etiquetas ni `version.json` (ya se hace en el build).
- No SLSA provenance (ya existe: §19).
- No verificar etiquetas en PRs: la imagen no se publica (ver D2).

## Decisions

### D1: La verificación es un script testeable, no un bloque de shell

`scripts/ci/verify-image-metadata.mjs` con la lógica pura (`verifyImageMetadata`, `normalizeTimestamp`,
`normalizeRevision`) y un CLI fino. Se testea en `npm run test:scripts` sin Docker ni Actions. El YAML solo pasa
rutas y valores esperados.

**Corrección frente al change original:** el design solo describía pasos de shell (`docker inspect`, `docker cp`), sin
nada que se pudiera testear fuera de un run.

### D2: De dónde salen los datos en cada evento (corrige la premisa central del change)

El design original afirmaba que el job consume "el tar artifact del job `image` (exportado con
`outputs: type=docker,dest=image.tar`)". **Eso no existe**: `image` usa `docker/build-push-action` con `push:` y
`provenance: mode=max` + `sbom: true`, así que no puede exportar un tar; el tar lo produce `artifact-content-validation`
con `outputs: type=docker` y no se comparte entre jobs.

Consecuencia real: en un PR la imagen **no se publica** y en el tar del job de CST **no hay etiquetas OCI** (ese
rebuild no pasa `labels:`), de modo que las labels no se pueden verificar en PRs sin convertir la comprobación en una
tautología (fijarlas nosotros y comprobarlas nosotros). Por eso:

- **Todos los eventos**: `artifact-content-validation` extrae `dist/version.json` del tar (streaming sobre las capas,
  sin descomprimir a disco) y lo publica como artifact `image-version-json` (1 día). Este job lo descarga y lo coteja
  con el commit y la fecha del commit.
- **push / merge_queue** (imagen publicada): `docker pull` de
  `needs.image.outputs.image@digest` + `docker inspect --format '{{json .Config.Labels}}'` y se validan las cuatro
  labels contra el commit, `version.json` y —en tags— el tag.

El job **no se skipea** en PRs: corre y valida la mitad que sí es verificable. Así el agregador puede seguir siendo
estricto sin skips event-scoped.

### D3: Sin `docker create` ni `docker cp`

`version.json` se lee del tar con `tar -xOf <tar> <capa> | tar -xOf - app/apps/server/dist/version.json`. No hay
contenedores temporales, así que la guarda de existencia y el `trap` de cleanup que pedía el design original sobran: si
no se encuentra el archivo, el step falla con `::error`.

### D4: Normalización de fechas (única fuente de falsos positivos)

- `version.json.created` → `Date.toISOString()`: `2026-12-03T18:00:00.000Z`.
- label `created` → `date -u -d @epoch +%Y-%m-%dT%H:%M:%SZ`: `2026-12-03T18:00:00Z`.
- `git log --format=%cI` trae offset (`-03:00`).

Todo se normaliza a `YYYY-MM-DDTHH:MM:SSZ` antes de comparar; un valor no parseable cuenta como fallo (fail-closed).

### D5: La comprobación de `version` en releases compara con el TAG

Comparar la label `version` con `package.json` es tautológico: `docker/metadata-action` la inyecta desde
`steps.version.outputs.version`, que sale de `package.json`. Lo que aporta señal es que **el tag** (`v1.4.2`) coincida
con la label (`1.4.2`): detecta publicar una release desde un `package.json` desactualizado.

### D6: Enterprise details

`name: 'Build: OCI Labels & Version Coherence'`, `needs: [image, artifact-content-validation]`, `timeout-minutes: 10`,
`permissions: { contents: read, packages: read }`, checkout SHA-pinned con `persist-credentials: false` y
`fetch-depth: 0`, `download-artifact`/`login-action` SHA-pinned. `created` se deriva de la fecha **del commit**
(`git log -1 --format=%ct`), nunca del reloj del runner.

### D7: Agregación

`build-quality-complete.needs` pasa a `[image, artifact-content-validation, oci-labels-version-coherence]`. El modo
`build-quality` no necesita skips autorizados: si `artifact-content-validation` falla, este job se skipea y el
agregador se pone rojo (fail-closed).

## Verification evidence (2026-12-03, local)

- `scripts/ci/verify-image-metadata.test.mjs`: **21 tests** (normalización ms/offset, revision/created fuera de
  commit, `version.json` no-objeto, valores esperados inválidos, label faltante, `source` distinta, tag distinto,
  incoherencia labels↔`version.json`, CLI con argumentos incompletos, archivo inexistente y flag desconocido,
  incluido el caso `Config.Labels = null` → fail-closed).
- Suite completa de scripts: **506 tests en 31 archivos**, todos en verde.
- CLI contra ficheros reales de una imagen sintética: caso coherente → **exit 0** con las 8 comprobaciones en ✅;
  con `--version 1.4.2` frente a label `1.0.0` → **exit 1** (`1 fallo(s)`).
- Extracción de `version.json` desde el tar (imagen sintética en formato `docker save`): encontrado en la imagen sana
  (`found=1`) y no encontrado en la mutada (`found=0`, camino de error).
- `actionlint` 0 · `yamllint` 0 · markdownlint 0 · vale 0 · `prettier --check` limpio · diagrama ASCII con las 88
  columnas intactas · `openspec validate --strict` → _valid_.

## Deviations

- **V1 — no se consume un tar del job `image`** (D2 del design original): ese tar no existe. Se comparte solo
  `version.json` desde `artifact-content-validation` (unos cientos de bytes) en lugar de 600 MB de imagen.
- **V2 — se elimina `docker create` + `docker cp` + trap de cleanup**: `version.json` se lee del tar en streaming; no
  hay contenedores que limpiar (C4/H4 del design original quedan sin objeto).
- **V3 — PRs sin verificación de labels**: en PRs la imagen no se publica y el rebuild del job de CST no lleva
  etiquetas. El job corre en PRs validando `version.json`; las labels se validan en push/merge queue contra la imagen
  publicada por digest. El "PR gating sin event-scoping" del design original se cumple solo para la mitad verificable,
  y se documenta.
- **V4 — `version` contra el TAG, no contra `package.json`**: comparar con `package.json` sería tautológico.
- **V5 — el agregador no requiere skips autorizados** (el design original temía necesitarlos): el job nunca se skipea
  por evento; solo lo hace si falla un job anterior, y eso ya debe teñir el agregador.

## Risks / Trade-offs

- [Riesgo] `docker pull` por digest añade ~1-2 min en push/merge queue. → Aceptado: es el único modo de leer las
  etiquetas reales del artefacto que se despliega.
- [Riesgo] GHCR privado sin `packages: read` rompería el pull. → El permiso está declarado en el job.
- [Riesgo] Una label `created` generada con otra zona horaria fallaría. → Es exactamente lo que se quiere detectar; la
  normalización evita el falso positivo por formato.

## Migration Plan

1. Script + tests (hecho).
2. Extracción de `version.json` y artifact en `artifact-content-validation` (hecho).
3. Job `oci-labels-version-coherence` + cableado al agregador (hecho).
4. Documentación (hecho).
5. Binding del agregador al ruleset: **pendiente** (ver `ci-artifact-content-validation`, §29.7).

## Open Questions

- ¿Exportar el tar desde el job `image` en PRs para verificar también las labels antes del merge? Exigiría renunciar a
  `provenance`/`sbom` en esa invocación; queda como follow-up.
