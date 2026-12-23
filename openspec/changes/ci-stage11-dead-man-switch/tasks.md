# Tasks - ci-stage11-dead-man-switch

## 1. Setup

- [x] 1.1 Select heartbeat tool (Healthchecks.io recommended) and document decision
- [ ] 1.2 Provision checks (one per scheduled workflow) — pendiente (sin cuenta/API key de Healthchecks.io en este entorno; `plan`/`provision` implementados en `scripts/ci/dead-man-switch.mjs` con dry-run, GET/POST API y guard de cap; hallazgo: 30 workflows > 20 checks hosted, requiere self-host o agrupar/limitar)
- [x] 1.3 Add ping step to each scheduled workflow — 29 workflows con job `dead-man-ping` (`if: always() && github.event_name == 'schedule'`, `needs` completos, secret `HEALTHCHECKS_PING_URL_<SUFFIX>`) + `synthetic-monitoring.yml` con el step del change pareado (30/30 workflows con `schedule:`)
- [ ] 1.4 Verify alert on missing ping — pendiente (la evaluación local `evaluate`/`verify` da `DOWN`/`alert=true` con el fixture; la alerta real en Healthchecks.io depende de 1.2)

## 2. Verificación

- [x] 2.1 Run openspec validate ci-stage11-dead-man-switch --strict
- [x] 2.2 Update docs/traceability/ci-stage11-dead-man-switch.md
- [ ] 2.3 Validate dead-man trigger in staging — pendiente (simulación local con fixture verde; trigger real en staging/Healthchecks.io sin cuenta/API key en este entorno)
