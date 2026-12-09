## Contexto

GAPs de la caja SECURITY del Stage 4: secret scan de imagen y CIS hardening.

## Decisiones

- Trivy secret scanner sobre la imagen final cierra el hueco residual de Stage 3 (base omitida).
- Trivy --compliance docker-cis-1.6.0 o Dockle complementa Hadolint.

## Migración / Rollback

- Nuevos jobs; rollback = revertir.
