## Why

La caja SECURITY del Stage 4 marca como GAP el secret scan de imagen (Trivy secret scanner sobre la imagen final, porque Stage 3 solo escanea capas propias) y el container hardening/CIS (Trivy --compliance docker-cis / Dockle). Ningún change los cubre y no hay implementación (Trivy usa `--scanners vuln` sin secrets; sin docker-cis/dockle).

## What Changes

- Añadir secret scan de imagen (Trivy secret scanner sobre la imagen final del Stage 3).
- Añadir container hardening/CIS (Trivy --compliance docker-cis-1.6.0 o Dockle).
- Cablear ambos al agregador `postbuild-tests-complete` con path-scope.

## Capabilities

### New Capabilities

- `ci-stage4-image-security`: secret scan de imagen + CIS hardening.

## Impact

- Nuevos jobs en Stage 4 (SECURITY).
- No afecta producción.
