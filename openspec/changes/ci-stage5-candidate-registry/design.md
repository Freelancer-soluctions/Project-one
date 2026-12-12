# Design: ci-stage5-candidate-registry

## Context

El transfer-package actual (tar + digest + SBOM + scan report) se transfiere como artifact de GitHub Actions con retención de 90 días (máximo). Dos problemas:

1. **Retención:** Si el gate no corre en 90 días, se pierde la trazabilidad.
2. **Storage:** El transfer-package multi-GB no cabe en el plan Free (500MB compartidos).

El candidate-registry resuelve ambos: Stage 3 publica a `candidate` (tag `sha-<short>`) y Stage 5 promueve por digest.

## Decisions

### D1: Candidate tag `sha-<short>`

- **Decisión:** Stage 3 publica a `ghcr.io/.../app:sha-<short>` (donde `<short>` es los primeros 7 caracteres del commit SHA). Este tag nunca cambia (inmutable por convención, no por enforcement).
- **Rationale:** El tag `sha-<short>` es determinista y trazable al commit. No requiere ruleset (el patrón `sha-*` no está protegido por el ruleset `v*.*.*`).
- **Riesgo:** El tag `sha-<short>` puede ser sobrescrito si alguien re-pushea. Mitigación: el gate digest-gate verifica que el digest del candidate == digest escaneado.

### D2: Promoción con `crane copy`

- **Decisión:** Stage 5 `publish` ejecuta `crane copy ghcr.io/.../app:sha-<short>@<digest> ghcr.io/.../app:sha-<short>` (promoción por digest a tag inmutable, cero reconstrucción). El tag `vX.Y.Z` lo crea UNICAMENTE el job `version` (Cambio 2, semantic-release) DESPUES de que SECURITY pase. `publish` NO crea tags de version.
- **Rationale:** `crane copy` preserva el digest exacto (no re-serializa). Es la herramienta canónica para promoción entre registries/tags.
- **Alternativa:** `docker buildx imagetools create -t`. Viable pero menos flexible para multi-registry.

### D3: Transfer-package como backup

- **Decisión:** Mantener el transfer-package (tar + digest + SBOM + scan report) como backup de auditoría, pero no como única vía de trazabilidad.
- **Rationale:** El candidate tag en GHCR es la fuente de verdad para la imagen. El transfer-package sigue siendo útil para auditoría offline (SBOM, scan report).
