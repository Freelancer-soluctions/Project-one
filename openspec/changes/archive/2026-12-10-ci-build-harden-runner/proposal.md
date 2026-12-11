# Proposal

## Why

Los jobs de build y firma de `build.yml` tienen acceso a la red sin restricción. Un job comprometido (dependencia maliciosa, step injection) puede exfiltrar secretos o descargar payloads. Harden-Runner de StepSecurity proporciona monitoreo de egress (audit mode) y bloqueo (block mode con allowlist) a nivel de runner. GitHub también lanzó un firewall de egress nativo (jun 2026). Sin ninguno de los dos, no hay visibilidad ni control sobre el tráfico saliente del pipeline de supply chain.

## What Changes

- Añadir `step-security/harden-runner` en modo `egress-policy: audit` a los jobs `image` y `attest` de `build.yml` (Stage 3). Estos jobs ya existen y son los que construyen y firman la imagen.
- Añadir `step-security/harden-runner` en modo `audit` al job de Stage 5 que verifica attestations (`gh attestation verify` + `cosign verify`) cuando ese job exista (creado por `ci-build-transfer-package` o por un change futuro de deploy). Si no existe, documentar la dependencia.
- Documentar el plan de graduación: audit → block con allowlist (dominios de GHCR, GitHub API, Sigstore, npm registry, Docker Hub, GitHub transport, Sigstore TUF).
- Evaluar el firewall de egress nativo de GitHub (jun 2026) como alternativa antes de adoptar un bloqueador de terceros (spike de disponibilidad/plan/paridad).
- Añadir `docs/CONTEXT-CICD.md` §30 (nueva sección) con la policy de egress y la lista de dominios permitidos (seed list derivada de telemetría, no lista a priori).

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

(none)

## Impact

- Affected code: `.github/workflows/build.yml` (jobs `image`, `attest`), `docs/CONTEXT-CICD.md` §30.
- No API, schema ni código de aplicación. Cambio de CI/CD puramente.

## Non-goals

- No se activa block mode desde día 1 (solo audit, para no romper el pipeline por falsos positivos).
- No se añade zizmor ni permisos (change separado `ci-build-runner-hardening`).
- No se modifica el escaneo ni el SBOM (changes existentes).
- No se añade Harden-Runner a los jobs de `deploy.yml` que ya lo tienen (archived change `2026-11-17-ci-security-hardening` ya cubrió `ecr-push`, `deploy-staging`, `deploy-production`).

## Riesgos

- Bajo: audit mode solo añade telemetría, no bloquea. Sin riesgo de romper el pipeline.
- Medio: block mode (fase posterior) puede bloquear tráfico legítimo si la allowlist está incompleta. Mitigación: 2-4 semanas de audit + diff de telemetría vs allowlist antes de graduar.
- Medio: el firewall de egress nativo de GitHub puede no estar disponible o no cubrir los mismos casos. Mitigación: spike de disponibilidad/plan/paridad antes de graduar.

## Dependencias

- Independiente (puede ejecutarse en paralelo con `ci-build-runner-hardening`).
- Recomendado ejecutar después de `ci-build-runner-hardening` para que los permisos ya estén restringidos (no bloqueante).
