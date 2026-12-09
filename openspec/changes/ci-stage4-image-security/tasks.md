## 1. CI

- [ ] 1.1 Añadir job `image-secret-scan` (Trivy secret scanner sobre la imagen final).
- [ ] 1.2 Añadir job `container-hardening` (Trivy --compliance docker-cis-1.6.0 o Dockle).

## 2. Wiring

- [ ] 2.1 Añadir ambos jobs a `postbuild-tests-complete.needs` + path-scope.

## 3. Verificación

- [ ] 3.1 `openspec validate ci-stage4-image-security --strict`.
