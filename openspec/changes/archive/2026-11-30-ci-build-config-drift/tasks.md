# Tasks

## 1. Implementación

- [x] 1.1 Añadir al FINAL de `.github/CODEOWNERS` las entradas `apps/server/Dockerfile`, `apps/server/tsconfig.build.json` y `tsconfig.base.json` con owner `@Freelancer-soluctions/devops-team` (last-match-wins)
- [x] 1.2 Crear `.github/config-baseline.json` con los SHA256 de `git cat-file blob HEAD:<ruta> | sha256sum` para las tres rutas
- [x] 1.3 Añadir job `config-drift` en `.github/workflows/ci.yml` (sin `if` de paths, `timeout-minutes: 5`, `permissions: contents: read`, checkout SHA-pineado con `persist-credentials: false`) que compare los hashes actuales contra el baseline y falle si difieren o si falta una ruta
- [x] 1.4 Añadir `config-drift` a `prebuild-governance-complete.needs` en `ci.yml`
- [x] 1.5 Documentar en `docs/CONTEXT-CICD.md` (sección de drift de configuración) el baseline, el modelo de amenaza y el procedimiento de actualización (PR + review devops)

## 2. Verificación

- [x] 2.1 Ejecutar el job en un PR de prueba que modifique la config sin actualizar el baseline y confirmar que falla
- [x] 2.2 Confirmar en un PR no relacionado que `Prebuild Governance Complete` sigue en éxito con `config-drift` en éxito
- [x] 2.3 Ejecutar `openspec validate ci-build-config-drift` y confirmar que pasa
