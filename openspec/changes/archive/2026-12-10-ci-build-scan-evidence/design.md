# Design

## Context

El job `trivy` de `build.yml` ya escanea la imagen por digest y genera SARIF. El SARIF se sube a GitHub Security tab pero no se adjunta como evidencia firmada a la attestation SLSA. NIST 800-204D (DEPLOY-REQ-4) pide exigir al desplegar evidencia de un escaneo reciente. Trivy tiene formato de salida `cosign-vuln` que encaja con las atestaciones.

Referencia: proposal.md — Why.

## Goals / Non-Goals

**Goals:**

- Generar evidencia de escaneo en formato `cosign-vuln` y adjuntarla a la attestation SLSA de la imagen.
- Fail-closed: si no se genera evidencia, el pipeline falla.
- Blocking desde día uno.

**Non-Goals:**

- No cambiar la herramienta de escaneo.
- No añadir un job nuevo.

## Decisions

**D1: Generar evidencia en el job `trivy` (no en `image`)**

- El job `trivy` ya pulla la imagen por digest y tiene auth (TRIVY_USERNAME/PASSWORD). Generar `cosign-vuln` ahí evita un segundo scan completo.
- El step se ejecuta después del scan blocking, antes del upload de SARIF.
- Alternativa: generar en el job `image` (como estaba en el diseño original). Rechazada porque duplica el scan (extra DB download + runtime) y el digest ya está disponible en `trivy`.

**D2: Attestar en el job `trivy` (solo en push/merge_group)**

- `cosign attest` se ejecuta con `if: github.event_name != 'pull_request'` (matching trivy/validate jobs).
- Requiere `id-token: write` en el job `trivy` (añadir a permissions).
- cosign se instala vía `sigstore/cosign-installer` pineado a SHA 40-char (patrón del repo, zizmor `unpinned-uses: hash-pin`).

**D3: Formato `cosign-vuln`**

- Trivy soporta `--format cosign-vuln` que genera un JSON compatible con cosign attest.
- Alternativa: usar SARIF directamente. Rechazada porque cosign-vuln es el formato que encaja con las atestaciones SLSA.

**D4: Fail-closed**

- Si Trivy no puede generar la evidencia → exit 1.
- Si cosign attest falla → exit 1.
- No hay `continue-on-error`.

**D5: Permisos y login de registro (el design original no los contemplaba)**

- `cosign attest` **escribe en GHCR**, así que el job necesita `packages: write` (el job tenía `packages: read`) y un `docker/login-action` previo (solo en `push`); `id-token: write` para keyless (Fulcio/Rekor) y `--yes` porque el runner no tiene TTY.
- No se añade `attestations: write`: esa permission es para la API de attestations de GitHub (`actions/attest-build-provenance`), no para publicar atestaciones en un registro con cosign. Mantener el mínimo (zizmor `excessive-permissions`).
- **Verificado**: `cosign attest`/`sign` v3 publican como referrer OCI 1.1; GHCR no implementa la Referrers API y cosign mantiene automáticamente el tag índice `sha256-<digest>` como fallback. No hay `.att` (eso era cosign v2).

**D6: Attestation solo en `push` (no en `merge_group`)**

- D2 decía `if: github.event_name != 'pull_request'`, que incluye `merge_group`. Se restringe a `push`: la atestación vincula el escaneo al commit que aterrizó en main, igual que `Attest build provenance` en el job `image`, y el commit sintético de la merge queue puede ser eyectado (atestaría imágenes que no sobreviven).
- La **evidencia** (`trivy-vuln.json`) se genera también en `merge_group`; lo que se omite ahí es publicarla.
- Consecuencia de `if` explícito: los steps llevan `&& success()` para no ejecutarse si un gate anterior falló (un `if` propio sustituye al `success()` implícito).

**D7: Formato real de `cosign-vuln` (verificado)**

- `trivy image --format cosign-vuln` emite **solo el predicate** in-toto: claves `invocation`, `scanner`, `metadata`, con el report de Trivy dentro de `scanner.result`. **No** es el JSON de `trivy image -f json` (no tiene `Results` en la raíz ni `predicateType`); el `predicateType` lo pone cosign con `--type vuln`.
- El step valida presencia y forma mínima (`test -s` + `scanner.result`) porque cosign acepta cualquier JSON como predicate: sin esa guarda, un fichero vacío produciría una atestación válida y vacía.

## Risks / Trade-offs

- [Riesgo] `cosign-vuln` puede no estar disponible en todas las versiones de Trivy. Mitigación: pinear versión de Trivy (el job ya corre `v0.70.0` vía `setup-trivy`, y el formato existe desde Trivy 0.23).
- [Trade-off] Añade ~10-15s al job `trivy` (un scan más, ya con la BD local, + instalación de cosign) y dos escrituras a GHCR en push.
- [Riesgo] La atestación solo es descubrible en imágenes publicadas en `push`; en `merge_group` no se publica (D6).
- [Riesgo] Si GHCR cambiara el tratamiento de referrers/tags índice, cosign v3 necesitaría un ajuste (`--registry-referrers-mode`); hoy el fallback del tag `sha256-<digest>` está soportado por cosign.

## Migration Plan

1. Añadir `id-token: write` + cambiar `packages: read` → `packages: write` en el job `trivy` (D5).
2. Añadir step "Generate scan evidence (cosign-vuln)" con guarda `test -s` + `scanner.result` (D7).
3. Instalar cosign vía `sigstore/cosign-installer` pineado a SHA (`881c63b…`, v4.1.4) con `cosign-release: v3.1.6`.
4. Añadir `Login to GHCR (attestation)` + step "Attest scan evidence" (`cosign attest --yes --type vuln`), ambos con `if: github.event_name == 'push' && success()` (D5/D6).
5. Ejecutar `actionlint` sobre `build.yml`.
6. Actualizar `docs/CONTEXT-CICD.md` §29.1 y §29.4 (evidencia implementada + cómo verificarla).

## Rollback

Revertir el commit. Sin efectos secundarios.
