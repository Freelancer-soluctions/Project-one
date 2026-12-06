# Design

## Context

Los jobs `image` y `attest` de `build.yml` (y el job de Stage 5 que publica/firma) no tienen restricción de egress. Un step comprometido puede exfiltrar datos o descargar payloads sin visibilidad. Harden-Runner de StepSecurity proporciona audit (telemetría) y block (allowlist) a nivel de runner. GitHub también lanzó un firewall de egress nativo (jun 2026).

Ver `proposal.md` para la motivación completa.

## Goals / Non-Goals

**Goals:**

- Añadir Harden-Runner en modo `audit` a los jobs de build, attest y Stage 5.
- Documentar el plan de graduación a `block` con allowlist.
- Evaluar el firewall de egress nativo de GitHub como alternativa.

**Non-Goals:**

- No activar `block` mode desde día 1.
- No añadir zizmor ni permisos (change `ci-build-runner-hardening`).
- No modificar el escaneo ni el SBOM (changes existentes).

## Decisions

### D1: Audit mode primero, block mode después

- **Decisión:** Activar `egress-policy: audit` en todos los jobs. Después de 2-4 semanas de telemetría, graduar a `block` con allowlist.
- **Rationale:** Block mode desde día 1 puede romper el pipeline si la allowlist está incompleta (falsos positivos). Audit mode solo añade visibilidad sin riesgo.
- **Alternativa considerada:** Activar block mode desde día 1. Rechazada: fricción excesiva.

### D2: Evaluar firewall de egress nativo de GitHub antes de adoptar Harden-Runner en block

- **Decisión:** Documentar ambos (Harden-Runner y firewall nativo) y elegir uno antes de graduar a block mode.
- **Rationale:** El firewall nativo (jun 2026) no requiere dependencia de terceros ni coste adicional. Si cubre los mismos casos, preferirlo.
- **Alternativa considerada:** Adoptar Harden-Runner directamente. Rechazada: evaluar primero la opción nativa.

### D3: Allowlist de dominios

- **Decisión:** Documentar la lista de dominios permitidos: `ghcr.io`, `github.com`, `api.github.com`, `token.actions.githubusercontent.com`, `rekor.sigstore.dev`, `fulcio.sigstore.dev`, `registry.npmjs.org`, `*.blob.core.windows.net` (cache).
- **Rationale:** Estos son los dominios que los jobs de build/attest/deploy necesitan contactar. Cualquier otro dominio es sospechoso.

## Risks / Trade-offs

- [Audit mode no bloquea, solo telemetría] → Aceptable: es la fase de descubrimiento.
- [Block mode (futuro) puede bloquear tráfico legítimo] → Mitigación: 2-4 semanas de audit + allowlist completa antes de graduar.
- [Harden-Runner es una dependencia de terceros] → Mitigación: evaluar firewall nativo de GitHub como alternativa.

## Migration Plan

1. Añadir `step-security/harden-runner` en modo `audit` a los jobs `image`, `attest` (build.yml) y al job de Stage 5.
2. Recopilar telemetría durante 2-4 semanas.
3. Evaluar firewall de egress nativo de GitHub.
4. Graduar a `block` con allowlist completa.

## Rollback

- Eliminar el step de harden-runner (no bloquea en audit mode, rollback trivial).
- En block mode (futuro): cambiar `egress-policy: audit` para desactivar el bloqueo.

## Open Questions

(none — todas las decisiones están resueltas)
