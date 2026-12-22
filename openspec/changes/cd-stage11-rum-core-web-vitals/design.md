# Design

## Context

See proposal.md — Why. Frontend-only, conditional on FRONTEND_ENABLED.

## Goals / Non-Goals

**Goals:** web-vitals → Grafana Faro (or own endpoint) with privacy defaults.

**Non-Goals:** Paid RUM beyond free tier; backend RUM.

## Decisions

- **ADR-001:** Grafana Faro (web-vitals lib) as default; own endpoint as fallback.
- **ADR-002:** Conditional skip via FRONTEND_ENABLED (Stage 8 pattern).

## Risks / Trade-offs

- [Quota unverified] → document and monitor.
- [Consent] → gate user meta behind explicit consent.

## Migration Plan

1. Integrate in client; verify in staging.
2. Promote to production.

## Open Questions

- Grafana Cloud RUM free-tier quotas (verify). Estado actual:
  `unverified-pending-confirmation` (50k sesiones/mes documentadas en
  `config/rum-core-web-vitals.json` y
  `docs/ci-cd/stage11-rum-core-web-vitals.md`); confirmar en la consola de
  Grafana Cloud antes de produccion.

## Implemented Decisions

- `web-vitals` (`6.2.3`) integrado en `apps/client/src/config/rum.js`;
  recoleccion de LCP, INP, CLS, FCP y TTFB.
- Endpoint Faro (`VITE_FARO_ENDPOINT`) por defecto con `/collect`; endpoint
  propio (`VITE_RUM_ENDPOINT`) como fallback; fail-closed si no hay endpoint o
  `VITE_FRONTEND_ENABLED` no es `true`.
- Sin PII ni cookies (`credentials: 'omit'`); user meta solo con
  `VITE_RUM_CONSENT=true` y claves permitidas.
- Job `cd-stage11-rum-core-web-vitals` con
  `if: success() && vars.FRONTEND_ENABLED == 'true'`; skip condicional
  `SKIPPED` cuando no hay frontend.

## Agregador

- Member of: `stage11-monitoring` (sub) / `stage11-complete` (root) via `ci-stage11-aggregator-topology`.
- Veredicto: ver proposal.md.
