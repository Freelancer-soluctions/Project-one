# Tasks: ci-stage5-candidate-registry

## 1. Stage 3: publicar candidate

- [ ] 1.1 En `build.yml`, job `image`: añadir push a `ghcr.io/.../app:sha-<short>` (además del export de tar)
- [ ] 1.2 Verificar que el candidate tag se crea con el digest correcto
- [ ] 1.3 Añadir `sha-<short>` al digest-manifest.json (para trazabilidad)

## 2. Stage 5: promoción por digest

- [ ] 2.1 En job `publish`: cambiar `crane push` por `crane copy candidate@digest → vX.Y.Z`
- [ ] 2.2 Verificar que el digest se preserva (post-push check)
- [ ] 2.3 Añadir fallback: si candidate no existe, usar transfer-package (tar)

## 3. Transfer-package como backup

- [ ] 3.1 Mantener `transfer-package` artifact (retención 90d) como backup
- [ ] 3.2 Documentar que el candidate tag es la fuente de verdad
- [ ] 3.3 Reducir retención del transfer-package a 30d (suficiente para auditoría)

## 4. Tests

- [ ] 4.1 Positive: candidate existe → crane copy → digest preservado → tag vX.Y.Z creado
- [ ] 4.2 Negative: candidate no existe → fallback a transfer-package
- [ ] 4.3 Negative: digest mismatch → fail-closed

## 5. Documentación

- [ ] 5.1 Actualizar `docs/CONTEXT-CICD.md` §29 con candidate-registry
- [ ] 5.2 Actualizar `docs/ci-cd/ci-cd-pipeline-empresarial.md` Stage 5 con promoción
