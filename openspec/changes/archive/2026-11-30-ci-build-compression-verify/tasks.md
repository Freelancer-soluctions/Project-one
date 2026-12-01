# Tasks

## 1. Implementación

- [x] 1.1 Añadir verificación de ausencia de `Content-Encoding` en el job `frontend-headers-smoke` de `build.yml` (confirmar que nginx no comprime)
- [x] 1.2 Documentar en `docs/CONTEXT-CICD.md` que la compresión se delega a CloudFront y que nginx tiene gzip deshabilitado
- [x] 1.3 Añadir checklist de verificación manual del CDN (gzip + brotli habilitados) en `docs/CONTEXT-CICD.md`

## 2. Verificación

- [x] 2.1 Ejecutar el job `frontend-headers-smoke` en un PR de prueba y confirmar que pasa
- [x] 2.2 Ejecutar `openspec validate ci-build-compression-verify` y confirmar que pasa
