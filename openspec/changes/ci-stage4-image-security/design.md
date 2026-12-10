## Contexto

GAPs de la caja SECURITY del Stage 4: secret scan de imagen y CIS hardening. Decisión archivada: Dockle NO se añade (solape Trivy+Hadolint); se usa Trivy CIS únicamente.

## Decisiones

- Secret scan: Trivy secret scanner sobre la imagen final (cierra hueco residual de Stage 3, base omitida).
- CIS: Trivy --compliance docker-cis-1.6.0 (Dockle fuera, decisión archivada).
- Consumo de imagen: `transfer-package` → `docker load` (digest igual, no rebuild), patrón `image-boot-smoke`.
- Modo de activación: blocking desde día 1 (secret scan fail-closed; CIS con umbral de severidad).
- Credenciales/OIDC: no requeridas (Trivy local).

## Migración / Rollback

- Nuevos jobs; rollback = revertir.
