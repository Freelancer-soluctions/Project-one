# Design: ci-build-runtime-verification

## Context

Este change centraliza las tareas de verificación runtime que están dispersas en 8 changes activos. No introduce código nuevo — solo organiza y trackea la verificación.

## Decisiones

- **D1**: Las tareas de verificación se copian tal cual de los changes originales, con referencia al change y número de tarea original para trazabilidad.
- **D2**: Las tareas de decisión futura (graduación audit→block, reevaluación firewall) se incluyen como notas, no como tareas bloqueantes.
- **D3**: Los changes originales se marcan con "deferred to ci-build-runtime-verification" en sus tareas de verificación.

## Estructura

Las tareas se organizan por área funcional:

1. Trivy (blocking scan, evidence, malware)
2. Security Aggregator (required check, gate real)
3. Runner Hardening (permisos, attest en push)
4. Harden-Runner (egress telemetry, graduación)
5. Dependabot (PRs, DCO, verify-signatures)
6. Transfer Package (artifact, digest gate, image-boot-smoke)
