# Design - cd-stage9-evidence-archive

## Decisiones

- **Copia duradera**: antes de vencer el artifact (90 d), copiar evidencia Stage 7 + manifiesto + resúmenes Stage 8.
- **Verificación**: SHA-256 de cada archivo vs manifiesto (tamper-evident, no inmutable — firma diferida a Stage 5/10).
- **Fuente del manifiesto**: ci-stage7-release-readiness-report (producer).

## ADR/RFC

- ADR: Compliance evidence archive (caja Stage 9 item 3).

## Threat model

- Evidencia de compliance (SOC2/ISO); integridad verificada por hash.

## Veredicto

- **Bloqueante** (compliance).
