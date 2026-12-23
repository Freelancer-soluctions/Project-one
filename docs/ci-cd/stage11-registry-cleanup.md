# Stage 11 — Container Registry Cleanup (GHCR)

Change `ci-stage11-registry-cleanup`. **BLOCKING**, desplegado con dry-run +
guard de digests protegidos (excluido de los agregadores `stage11-monitoring` /
`stage11-complete`; workflow programado separado).

## 1. Regla

Limpia digests antiguos y no referenciados del registro de contenedores (GHCR,
paquete `ghcr.io/<owner>/<repo>`):

- **Nunca borra "untagged" a ciegas**: un version untagged solo es candidato si
  es un índice completo (`manifest.list` / `image.index`). Los manifests por
  plataforma (`vnd.docker.reference.type: child`) y los bundles de
  attestation/firma (tag `.att`/`.sbom`/`.sig`, mediaType attestation,
  `vnd.docker.reference.type: attestation-manifest`) no se borran por separado.
- **Solo digests completos fuera de retención** (`RETENTION_DAYS`, default 90)
  **+ su attestation**: el attestation se borra primero y, si falla, el digest
  no se borra.
- **Digests protegidos** (nunca se borran):
  - desplegados en staging y producción (ECS `project-one-staging/api`,
    `project-one-prod/api`);
  - digest previo de producción (revisión anterior de la task definition,
    rollback gate);
  - digests ligados a releases dentro de la retención (tags de git `vX.Y.Z` con
    fecha del commit dentro de la ventana).
- **Dry-run primero**: el borrado real exige `apply=true` en
  `workflow_dispatch` Y que `vars.REGISTRY_CLEANUP_PACKAGE` sea igual al paquete
  objetivo (allowlist explícita). Así se prueba en un paquete de prueba antes
  de activar el real.
- **Tope por corrida**: `max_delete` (default 5, los más antiguos primero).
- **Rate limit**: borrados en lotes (`--batch-size`, default 10) con pausa
  (`--batch-delay-ms`, default 1000 ms).
- **Restauración posible 30 días** en GHCR tras el borrado.
- **Fail-closed**: sin `vars.AWS_ROLE_ARN`, sin `vars.AWS_ACCOUNT_ID`, sin
  revisión previa de producción, sin versiones del paquete o con refs no
  fijadas por digest, el job falla.

## 2. Workflow

`.github/workflows/registry-cleanup.yml`, job `registry-cleanup`:

- `schedule` semanal (`0 5 * * 0`, domingo 05:00 UTC) + `workflow_dispatch`
  (`apply`, `package`, `max_delete`). ~5 min/run ≈ 25 min/mes.
- `harden-runner`, `checkout` (`fetch-depth: 0`, sin credenciales persistidas),
  OIDC (`id-token: write`) con `vars.AWS_ROLE_ARN`.
- Resuelve digests protegidos: ECS staging + prod y revisión previa de prod;
  cada ref se valida con `scripts/ci/digest-rescan.mjs --check-ref`.
- Lista las versiones del paquete con la API de GitHub
  (`orgs/<owner>/packages/container/<pkg>/versions`, paginado) y construye
  `protected.json` (`deployed`, `previousProd`, `releases` dentro de retención).
- Ejecuta `scripts/ci/registry-cleanup.mjs` en dry-run (default) o `--apply`
  solo si `apply=true` y la allowlist coincide.
- Sube `evidence-registry-cleanup-<run_id>` (`if: always()`, 90 días) con
  `cleanup-report.json` y `protected.json`.

## 3. Script

`scripts/ci/registry-cleanup.mjs`:

- `parseDigestRef` / `normalizeDigestList`: exigen digest completo
  `sha256:<64 hex>` (acepta `repo@sha256:...`); rechazan tags.
- `isAttestationVersion` / `isPlatformManifest` / `isCompleteDigest` /
  `attestationSubjectDigest`: clasificación de versiones.
- `collectProtectedDigests({ deployed, previousProd, releases, now, retentionDays })`:
  conjunto de digests protegidos.
- `planCleanup({ versions, protectedDigests, retentionDays, maxDelete, now })`:
  candidatos ordenados por antigüedad, tope por corrida (`toDelete`,
  `overflow`, `capped`) y motivos de omisión (`protected`, `within-retention`,
  `attestation`, `platform-manifest`, `untagged-not-complete`, `unknown-age`,
  `duplicate-digest`). Adjunta las attestations de cada digest.
- `assertApplyAllowed({ apply, packageName, allowedPackage })`: guard del modo
  destructivo.
- `executeCleanup({ plan, deleteVersion, apply, batchSize, delayMs, sleep })`:
  dry-run sin llamadas; apply borra attestation y luego digest, en lotes.
- `createVersionDeleter` / `packageVersionUrl`: cliente `DELETE` de la API de
  GitHub Packages.
- CLI: `--versions <file> [--protected <file>] --package <owner/name>
[--retention-days 90] [--max-delete 5] [--owner-type org|user] [--apply]
[--now ISO]`. Reporte JSON en stdout; exit 1 si algún borrado falla.

## 4. Pruebas

`scripts/ci/registry-cleanup.test.mjs`: parsing de digests (rechaza tags),
clasificación (attestation, platform manifest, untagged no completo, índice),
subject digest, guard de protegidos (deployed, prev prod, release dentro de
retención; fail-closed), plan (exclusiones, tope por corrida, más antiguos
primero, edad desconocida, duplicados), guard destructivo (dry-run por
defecto, allowlist), ejecución (orden attestation→digest, fallo de attestation
no borra el digest, pausa entre lotes, dry-run sin borrados), cliente API
(URLs, headers, 204/403, fail-closed sin token/id) y wiring del workflow
(cron semanal, dry-run por defecto, ECS staging+prod+rev previa, releases en
retención, tope, allowlist, permisos mínimos, actions fijadas por SHA,
artifact 90 días).

## 5. Activación (pendiente)

1. Dry-run semanal activo por defecto.
2. Probar con `package=<owner/paquete-de-prueba>` y
   `vars.REGISTRY_CLEANUP_PACKAGE=<owner/paquete-de-prueba>` + `apply=true`.
3. Activar el paquete real: `vars.REGISTRY_CLEANUP_PACKAGE=<owner>/<repo>`.
