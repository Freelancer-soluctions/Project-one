# Stage 9 — Compliance Evidence Archive

Change `cd-stage9-evidence-archive`. Copia duradera (antes del vencimiento de
90 d del artifact) de evidencia Stage 7 + manifiesto + resúmenes Stage 8, con
verificación SHA-256 contra el manifiesto. **Bloqueante** (compliance).
Tamper-evident (SHA-256), no inmutable: la firma se difiere a Stage 5/10 y el
export a almacén de 7 años (SOC2/ISO 27001) es responsabilidad de
Stage 11/infraestructura (fuera de este change).

## 1. Script

`scripts/ci/stage9-evidence-archive.mjs`:

```bash
node scripts/ci/stage9-evidence-archive.mjs \
  --manifest evidence-manifest.json \
  --input archive-input/readiness \
  --input archive-input/acceptance \
  --input archive-input/stage8 \
  --out stage9-archive
```

- Valida el manifiesto (`kind: stage7-evidence-manifest`, `files[]` con
  `path` + `sha256`; fuente: `ci-stage7-release-readiness-report`).
- Recalcula SHA-256 de cada archivo del manifiesto. Archivo ausente, hash
  distinto, ruta insegura (`..`/absoluta), manifiesto ausente/inválido o
  duplicado con hash distinto entre directorios → FAIL (fail-closed).
- En PASS copia al `--out`: cada archivo verificado conservando su ruta
  relativa, `evidence-manifest.json`, y los archivos adicionales (resúmenes
  Stage 8, acceptance record) con su hash en el archivo de archivo.
- Recalca el SHA-256 del archivo copiado. Escribe
  `archive-manifest.json` (`kind: stage9-evidence-archive`) con `verdict`,
  `commitSha`, `imageDigest`, `runId`, `sourceManifest` (archivo + sha256),
  `verifiedFiles`, `additionalFiles`, `errors`, `signatureDeferredTo` y
  `retentionPolicy` (`minimumMonths: 12`, base PCI DSS 11.4.1; retención del
  informe de pentest ≥ 12 meses; export durable de 7 años en
  Stage 11/infraestructura).
- En FAIL no copia archivos; escribe `archive-manifest.json` con el veredicto
  y los errores (evidencia del fallo). Exit 0 PASS, 1 FAIL, 2 error de uso.

## 2. Workflow

Job `cd-stage9-evidence-archive` en `.github/workflows/deploy.yml`:

- `needs: [governance-acceptance-record, governance-release-readiness-report, stage8-complete]`,
  `if: always()`, `timeout-minutes: 15`, `permissions: { contents: read, actions: read }`.
- Descarga `acceptance-record-<run_id>`, `evidence-release-readiness-<run_id>`
  y los resúmenes Stage 8 con `pattern: evidence-performance-*-<run_id>`
  (`continue-on-error: true`; si falta el manifiesto el script falla cerrado).
- Ejecuta `scripts/ci/stage9-evidence-archive.mjs` y sube
  `evidence-stage9-compliance-archive-<run_id>` con `retention-days: 90` e
  `if: always()`.
- Registrado en `stage9-governance.needs`. `cd-stage9-acceptance-verification`
  lo necesita por orden de change (la copia es para auditoría, no es fallback
  del gate ni desbloquea un artifact vencido).

## 3. Pruebas

`scripts/ci/stage9-evidence-archive.test.mjs`: copia + verificación de hashes,
hash distinto → FAIL sin copia, archivo ausente, manifiesto ausente/kind
inválido, path traversal, duplicado conflictivo, CLI PASS/FAIL (exit 0/1),
wiring del job y del agregador `stage9-governance`.
