# Proposal

## Why

El job `image` de `build.yml` construye la imagen con `provenance: mode=max` y `sbom: true`, pero el job de build **no está aislado** del job de firma: no hay separación de permisos (`id-token: write`, `packages: write` viven o no viven en el mismo job) y no existe una política explícita de runner efímero con permisos mínimos verificada por zizmor. Sin aislamiento, un build job comprometido puede solicitar attestations arbitrarias (SLSA L3 no se cumple) y no hay garantía de que el runner sea efímero ni que `persist-credentials: false` esté aplicado en todos los checkouts. Esto cierra el hueco de supply chain en el punto de entrada de la cadena.

## What Changes

- Añadir policy de runner: documentar y enforzar que todos los jobs de build usen runners efímeros (GitHub-hosted por defecto; self-hosted solo con `--ephemeral`), con `permissions:` mínimos por job y `persist-credentials: false` en todo checkout.
- Verificar que los workflows de build/firma (`build.yml`) pasan el gate zizmor existente (`zizmor-advisory`, bloqueante desde 2026-11-10, policy en `.github/zizmor.yml`) — no se añade un job nuevo de zizmor.
- Restructurar `build.yml`: el job `image` (build + push a GHCR) conserva solo `contents: read` + `packages: write`; se crea un job separado `attest` con `needs: [image]` que consume `steps.push.outputs.digest` y posee `id-token: write` + `attestations: write` para firmar y generar provenance (trusted-builder pattern, evita TOCTOU). Nota: la firma y provenance ocurren en Stage 3 (build.yml), no en Stage 5. El box menciona "Stage 5" refiriéndose al punto de verificación (Stage 5 verifica con `gh attestation verify` + `cosign verify`), no al punto de firma. El job de verificación en Stage 5 se crea en un change futuro o se añade al workflow de deploy.
- Documentar que el digest de la imagen sale de la salida del build-push (`steps.push.outputs.digest`), nunca se re-deriva en el job de firma.
- Actualizar `docs/CONTEXT-CICD.md` §29 con la política de permisos y aislamiento.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

(none)

## Impact

- Affected code: `.github/workflows/build.yml` (job `image`: permisos; nuevo job `attest`), `docs/CONTEXT-CICD.md` §29.
- No API, schema ni código de aplicación. Cambio de CI/CD puramente.
- Gate: el aislamiento es prerequisito para reclamar SLSA L3; sin él el proyecto se queda en L2.

## Non-goals

- No se cambia la herramienta de build (BuildKit/buildx se mantiene).
- No se añade Harden-Runner (change separado `ci-build-harden-runner`).
- No se migra la herramienta de provenance (futuro change, no creado aún).
- Nota: zizmor ya existe y bloquea (job `zizmor-advisory` en `ci.yml`, policy en `.github/zizmor.yml`). Este change no añade un job nuevo de zizmor; solo verifica que los workflows de build/firma pasen el gate existente (persist-credentials, SHA-pinning, permisos mínimos).
- No se modifica el escaneo de imagen ni el SBOM (changes existentes).

## Riesgos

- Bajo: la restructuración puede introducir regresiones en zizmor (nuevos hallazgos por permisos o pinning). Mitigación: ejecutar el gate zizmor existente en el PR antes de mergear.
- Medio: restructurar permisos puede romper el push a GHCR si falta `packages: write`. Mitigación: verificar con un run en PR antes de mergear.

## Dependencias

- Ninguna. Change independiente. Requiere que `build.yml` ya publique imágenes en GHCR (ya implementado).
- Desbloquea: `ci-build-transfer-package` (el paquete de traspaso necesita el digest del build aislado).
