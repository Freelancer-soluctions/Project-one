# Stage 10 — Immutable Release

Change `cd-stage10-immutable-release`. **Bloqueante** (publica solo tras smoke
PASS). Implementa el item 2 de la caja GOVERNANCE Stage 10 (§14.11 y diagrama
§23.3): publicar el release **despues** del smoke PASS de produccion, con
assets inmutables.

## 1. Reglas

- **Gate de smoke** (D1): el job solo corre si
  `needs.testing-production-smoke.result == 'success'`. El gate es el resultado
  del smoke, no el deployment event record. Si el smoke falla, el borrador de
  Stage 5 queda como evidencia de rechazo y no se publica.
- **Flujo** (D2): `gh release create --draft` (tag del commit) → adjuntar
  assets (notas de version, SBOM, manifiesto) → publicar
  (`gh release edit TAG --draft=false`).
- **Precondicion Stage 5** (D3): `release.config.mjs` configura
  `@semantic-release/github` con `draftRelease: true`; semantic-release crea
  el release en borrador y Stage 10 lo publica.
- **Verify tras publicar** (D4): `gh release verify TAG` y
  `gh release verify-asset TAG ARCHIVO`. El resultado (`verified` /
  `not-verified`) va al record (`release-verify-record.json`) y al artifact
  `evidence-stage10-immutable-release-<run_id>`; el deployment event record ya
  esta escrito y no se reabre.
- **Assets inmutables** (D5): un asset publicado no se corrige; si cambia el
  contenido se rechaza y se exige una version nueva. Titulo y notas si pueden
  editarse.
- **Tag quemado** (D6): un tag usado y borrado no se reutiliza. Se rechaza via
  `--burned-tags` / `STAGE10_BURNED_TAGS`.

## 2. Script gate

`scripts/ci/stage10-immutable-release.mjs`:

- Entradas: `--repo` (`GITHUB_REPOSITORY`), `--tag`
  (`STAGE10_RELEASE_TAG`), `--commit`, `--smoke-result`
  (`STAGE10_SMOKE_RESULT`), `--notes`, `--sbom`, `--manifest`, `--title`,
  `--burned-tags` (`STAGE10_BURNED_TAGS`), `--dry-run`, `--now`, `--out`
  (default `stage10-reports/immutable-release.json`), `--record-out`
  (default `stage10-reports/release-verify-record.json`).
- Assets obligatorios: `release-notes`, `sbom`, `manifest`; vacios o ausentes →
  FAIL (fail-closed). El reporte incluye `sha256` y `size` de cada asset.
- Salida: reporte `kind: stage10-immutable-release` con `verdict`
  (`PASS|FAIL`), `publish` (`draftCreated`, `assetsAttached`, `published`),
  `verify`, `verifyAsset`, `steps`, `record` (`kind:
stage10-release-verify-record`) y `errors`.
- Exit: 0 PASS, 1 FAIL (gate de smoke, tag quemado, assets, publicacion o
  verify), 2 error de escritura.
- Funciones puras exportadas: `evaluateSmokeGate`, `validateTag`,
  `validateAssetSpecs`, `evaluateAssetMutation`, `isEditableField`,
  `evaluateMetadataEdit`, `evaluateVerifyResults`, `runRelease`, builders de
  comandos `gh`.

## 3. Job en `deploy.yml`

- `cd-stage10-immutable-release` (Stage 10 GOVERNANCE),
  `needs: [testing-production-smoke]`,
  `if: needs.testing-production-smoke.result == 'success'`,
  `permissions: { contents: write }`, `timeout-minutes: 15`.
  - La tarea 1.1 cita `cd-stage10-production-smoke`; el job real de ese change
    en la topologia es `testing-production-smoke`.
- Descarga `evidence-release-readiness-<run_id>`, prepara los assets
  (`release-notes.md`, `sbom.cdx.json` y `evidence-manifest.json`; si faltan
  manifiesto o SBOM falla cerrado), ejecuta el script y sube
  `evidence-stage10-immutable-release-<run_id>` (`if: always()`, 90 dias).
- Agregador: membership declarada en `stage10-deploy-governance`
  (dueño `cd-stage10-deploy-aggregator-topology`). Sin enganche directo a
  `deploy-production.needs`.

## 4. Pruebas

`scripts/ci/stage10-immutable-release.test.mjs`: gate de smoke (PASS, failure,
cancelled, skipped, vacio); assets obligatorios y duplicados; tag `vX.Y.Z` y
tag quemado; edicion de titulo/notas vs asset; mutacion de asset publicado
(hash distinto rechazado, identico no-op, borrador permitido); comandos `gh`;
`evaluateVerifyResults` (verify feliz y fallo, verify-asset feliz y fallo);
`runRelease` (smoke PASS publica con assets, smoke FAIL no publica, fallo de
verify/verify-asset no marca verificado, fallo de publish no verifica, dry-run
planifica sin ejecutar, tag quemado no ejecuta); CLI dry-run, smoke failure,
asset ausente, hash de assets; `release.config.mjs` con `draftRelease: true`;
wiring del job y membership en `stage10-deploy-governance`.
