# Proposal

## Why

Stage 3 construye la imagen y la escanea, pero no existe un **paquete de traspaso inmutable** que transporte la imagen (tar, amd64), el digest escaneado, el SBOM y el informe del scan hasta Stage 4 (que necesita la imagen para Testcontainers/E2E) y hasta Stage 5 (que la publica y firma). Sin este paquete, Stage 4 tendría que reconstruir la imagen (rompe trazabilidad) o no tendría acceso al digest escaneado para el gate de Stage 5. Además, no existe el **gate de Stage 5** que verifique que el digest publicado sea idéntico al digest escaneado en Stage 3 — sin él, un atacante podría sustituir la imagen entre stages (TOCTOU).

## What Changes

- Añadir step en el job `image` de `build.yml` que exporte la imagen construida a un tar en formato `docker save` (`outputs: type=docker`) y lo suba como artifact inmutable (`upload-artifact` v4) con retención ≥ SLA del pipeline (90 días mínimo, configurable).
- Añadir un "manifiesto de digest" (archivo JSON) al artifact que registre: digest del manifiesto de plataforma, digest del index (si hay attestations), SHA del commit, timestamp, y versión de Trivy/Syft usadas.
- Añadir step que suba el SBOM y el informe de scan (SARIF/JSON) como parte del mismo artifact (o artifacts vinculados con el mismo run ID).
- Añadir gate en Stage 5 (job de deploy/promoción) que descargue el artifact, compare el digest registrado con el digest reportado por el push al registry, y falle (exit 1) si no coinciden (fail-closed).
- Documentar en el gate que la comparación debe ser manifiesto-con-manifiesto (el digest del index publicado con attestations ≠ digest del manifiesto de plataforma del tar).
- Documentar las tres decisiones resueltas: multi-arch solo amd64; env vars nunca en el artifact (Stage 6 las inyecta en runtime); manifiesto de entradas eliminado como redundante (cubierto por version.json + etiquetas OCI + provenance mode=max; confirmar que mode=max no filtra build-args).
- Referenciar el change archivado `2026-12-04-ci-build-sbom-validation` para la validación CISA-2026 del SBOM (tolerante a supplier/producer vacío), ya implementada y archivada.
- Documentar la alternativa de registry de candidatos (`crane copy @digest`) para entornos donde la igualdad tar→push no se garantice.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

(none)

## Impact

- Affected code: `.github/workflows/build.yml` (job `image`: export tar + upload artifact + manifiesto de digest), workflow de Stage 5 (gate de digest), `docs/CONTEXT-CICD.md` §29.
- No API, schema ni código de aplicación. Cambio de CI/CD puramente.

## Non-goals

- No se cambia la herramienta de build ni el escaneo (Trivy/Syft se mantienen).
- No se migra a registry de candidatos (se documenta como alternativa, no se implementa).
- No se añade Harden-Runner (change separado `ci-build-harden-runner`).
- No se modifica el SBOM ni el scan (changes existentes).

## Riesgos

- Alto (diseño): la igualdad de digest tar→load→push NO está contractualmente garantizada (re-serialización del manifiesto, re-compresión de capas). El gate debe verificarse en runtime, no asumirse. Mitigación: fail-closed + documentar la alternativa de candidate registry.
- Medio: el artifact de tar puede ser grande (cientos de MB). Mitigación: retención configurable; usar `actions/upload-artifact` v4 con compresión.
- Bajo: el manifiesto de digest debe generarse en el mismo job que el build para evitar TOCTOU. Mitigación: generar en el job `image` con `steps.push.outputs.digest`.

## Dependencias

- Requiere `ci-build-runner-hardening` (el digest sale del build aislado).
- Desbloquea: `ci-build-harden-runner` (opcional, independiente).
