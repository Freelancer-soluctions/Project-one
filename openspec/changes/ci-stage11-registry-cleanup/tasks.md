# Tasks - ci-stage11-registry-cleanup

## 1. Setup

- [x] 1.1 Implement protected-digest guard (deployed, prev prod, release-linked)
- [x] 1.2 Implement dry-run mode with tope por corrida
- [ ] 1.3 Test on throwaway package — pendiente (sin credenciales GHCR ni paquete de prueba en este entorno; soporte `--package` + allowlist `REGISTRY_CLEANUP_PACKAGE` listo y dry-run local con fixture verificado)
- [ ] 1.4 Activate destructive mode (delete digest + attestation) — pendiente (depende de 1.3; ruta `--apply` implementada y probada con mock: borra attestation y luego digest)

## 2. Verificación

- [x] 2.1 Run openspec validate ci-stage11-registry-cleanup --strict
- [x] 2.2 Update docs/traceability/ci-stage11-registry-cleanup.md
- [ ] 2.3 Validate cleanup in staging (dry-run) — pendiente (requiere GHCR + AWS desplegado en este entorno)
