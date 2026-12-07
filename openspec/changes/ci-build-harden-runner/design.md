# Design

## Context

Los jobs `image` y `attest` de `build.yml` (Stage 3) no tienen restricción de egress. Un step comprometido puede exfiltrar datos o descargar payloads sin visibilidad. Harden-Runner de StepSecurity proporciona audit (telemetría) y block (allowlist) a nivel de runner. GitHub también lanzó un firewall de egress nativo (jun 2026). Los jobs de `deploy.yml` (`ecr-push`, `deploy-staging`, `deploy-production`) ya tienen Harden-Runner en audit mode (archived change `2026-11-17-ci-security-hardening`).

Ver `proposal.md` para la motivación completa.

## Goals / Non-Goals

**Goals:**

- Añadir Harden-Runner en modo `audit` a los jobs `image` y `attest` de `build.yml` (Stage 3).
- Añadir Harden-Runner en modo `audit` al job de Stage 5 que verifica attestations, cuando exista (creado por `ci-build-transfer-package` o change futuro).
- Documentar el plan de graduación a `block` con allowlist (seed list derivada de telemetría).
- Evaluar el firewall de egress nativo de GitHub como alternativa (spike de disponibilidad/plan/paridad).
- Añadir `docs/CONTEXT-CICD.md` §30 con la policy de egress.

**Non-Goals:**

- No activar `block` mode desde día 1.
- No añadir zizmor ni permisos (change separado `ci-build-runner-hardening`).
- No modificar el escaneo ni el SBOM (changes existentes).
- No añadir Harden-Runner a los jobs de `deploy.yml` que ya lo tienen (archived change `2026-11-17-ci-security-hardening`).

## Decisions

### D1: Audit mode primero, block mode después

- **Decisión:** Activar `egress-policy: audit` en los jobs `image` y `attest` (y en Stage 5 cuando exista). Después de 2-4 semanas de telemetría, graduar a `block` con allowlist.
- **Rationale:** Block mode desde día 1 puede romper el pipeline si la allowlist está incompleta (falsos positivos). Audit mode solo añade visibilidad sin riesgo. Este patrón ya se probó en el archived change `2026-11-17-ci-security-hardening` (D11).
- **Alternativa considerada:** Activar block mode desde día 1. Rechazada: fricción excesiva.

### D2: Evaluar firewall de egress nativo de GitHub antes de adoptar Harden-Runner en block

- **Decisión:** Documentar ambos (Harden-Runner y firewall nativo) y elegir uno antes de graduar a block mode. Añadir un spike task para verificar disponibilidad, plan tier y paridad.
- **Rationale:** El firewall nativo (jun 2026) no requiere dependencia de terceros ni coste adicional. Si cubre los mismos casos, preferirlo. Pero no se asume disponible sin verificación.
- **Alternativa considerada:** Adoptar Harden-Runner directamente. Rechazada: evaluar primero la opción nativa.

### D3: Allowlist de dominios (seed list, no lista a priori)

- **Decisión:** Documentar una seed list de dominios permitidos, derivada de la telemetría de audit mode (no una lista a priori completa). La lista seed incluye:
  - GHCR: `ghcr.io`, `*.pkg.github.com`
  - GitHub API/transport: `github.com`, `api.github.com`, `objects.githubusercontent.com`, `codeload.github.com`, `release-assets.githubusercontent.com`, `*.actions.githubusercontent.com`
  - Sigstore: `rekor.sigstore.dev`, `fulcio.sigstore.dev`, `tuf-repo-cdn.sigstore.dev`, `token.actions.githubusercontent.com`
  - Docker Hub (base images): `registry-1.docker.io`, `auth.docker.io`, `index.docker.io`, `production.cloudflare.docker.com`
  - npm: `registry.npmjs.org`
  - StepSecurity: `*.stepsecurity.io` (verificar si se auto-permite en block mode)
- **Rationale:** La lista a priori no puede ser completa (faltan dominios que solo aparecen en telemetría). La graduación a block mode requiere un diff de telemetría vs allowlist durante 2-4 semanas.
- **Alternativa considerada:** Lista completa a priori. Rechazada: riesgo de bloquear tráfico legítimo no anticipado.

## Risks / Trade-offs

- [Audit mode no bloquea, solo telemetría] → Aceptable: es la fase de descubrimiento.
- [Block mode (futuro) puede bloquear tráfico legítimo si la allowlist está incompleta] → Mitigación: 2-4 semanas de audit + diff de telemetría vs allowlist antes de graduar.
- [Harden-Runner es una dependencia de terceros] → Mitigación: evaluar firewall nativo de GitHub como alternativa (spike).
- [El firewall nativo puede no estar disponible o no cubrir los mismos casos] → Mitigación: spike de disponibilidad/plan/paridad antes de graduar.

## Migration Plan

1. Añadir `step-security/harden-runner` en modo `audit` a los jobs `image` y `attest` de `build.yml` (SHA-pinned, matching `deploy.yml`).
2. Añadir `step-security/harden-runner` en modo `audit` al job de Stage 5 cuando exista (creado por `ci-build-transfer-package` o change futuro). Si no existe, documentar la dependencia.
3. Recopilar telemetría durante 2-4 semanas.
4. Spike: verificar disponibilidad/plan/paridad del firewall de egress nativo de GitHub.
5. Diff de telemetría vs allowlist (seed list).
6. Graduar a `block` con allowlist completa (o firewall nativo si se prefiere).

## Rollback

- Eliminar el step de harden-runner (no bloquea en audit mode, rollback trivial).
- En block mode (futuro): cambiar `egress-policy: audit` para desactivar el bloqueo.

## Open Questions

(none — todas las decisiones están resueltas)
