# Proposal: ci-build-runtime-verification

## Why

El pipeline CI de Project One tiene 8 changes activos (`ci-build-trivy-hardening`, `ci-build-scan-evidence`, `ci-build-malware-scan`, `ci-build-security-aggregator`, `ci-build-runner-hardening`, `ci-build-harden-runner`, `ci-build-dependabot-policy`, `ci-build-transfer-package`) cuyas **tareas de implementación ya están completas** pero cuyas **tareas de verificación runtime** (requieren push + run real en GitHub Actions) siguen pendientes. Esto genera ruido: 8 changes abiertos con tareas `[ ]` que no se pueden marcar desde local, lo que dificulta el seguimiento y el ritmo de trabajo.

Centralizar estas tareas en un único change permite:

- Archivar los changes originales (implementación completa).
- Tener un único punto de seguimiento para toda la verificación runtime pendiente.
- Reducir la carga cognitiva de mantener 8 changes abiertos.

## What

Crear un change `ci-build-runtime-verification` que contenga **todas las tareas de verificación runtime pendientes** de los 8 changes listados, organizadas por área (Trivy, Security Aggregator, Runner Hardening, Harden-Runner, Dependabot, Transfer Package). Cada tarea referencia el change original y la tarea original para trazabilidad.

## Non-goals

- No reimplementar código ni workflows — solo verificación de lo ya implementado.
- No incluir tareas de decisión futura a largo plazo (graduación audit→block, reevaluación firewall) salvo como notas.
- No modificar los changes originales más allá de marcar las tareas de verificación como "deferred".

## Riesgos

- Si un job falla en la verificación runtime, habrá que volver al change original para investigar.
- La verificación requiere push a main, que está bajo control del usuario.

## Dependencias

- Push a main autorizado por el usuario.
- Runs reales de GitHub Actions disponibles.
- Los changes originales deben tener implementación completa (verificado: todas las tasks de código están `[x]`).
