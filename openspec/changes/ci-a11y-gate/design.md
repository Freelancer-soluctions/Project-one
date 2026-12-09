## Contexto

Gate de accesibilidad (WCAG 2.1 AA, axe-core) del frontend en Stage 4 (POST-BUILD), complementario a Lighthouse
(Stage 8) y al audit manual del Stage 7.

## Decisiones

### D1 — @axe-core/playwright con tags verificados

- Tags: `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` (Playwright accessibility-testing).

### D2 — WCAG 2.1 AA como gate

- 0 violaciones críticas. Moderadas < 5 (§36.7).

### D3 — WCAG 2.2 → Stage 7

- axe solo cubre `target-size` (2.5.8), deshabilitado por defecto. El resto manual.

### D4 — Artifact de violaciones en fallo

- Subir JSON de violaciones para triage.

## Migración / Rollback

- Sin cambios de app. Rollback = revertir el commit.
