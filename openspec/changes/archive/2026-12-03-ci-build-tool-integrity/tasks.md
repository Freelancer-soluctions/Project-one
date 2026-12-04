# Tasks

## 1. Implementación

- [x] 1.1 Escribir tests fallando en `scripts/ci/toolchain-audit.test.mjs` para: `npm install` y `npm i` en `run:` (violación), `mise install` sin `--locked` (violación), `mise install --locked` y `npm ci` (aceptados), y el mensaje `echo` de `lockfile-audit` (`ci.yml:2012`, aceptado)
- [x] 1.2 Implementar las reglas `npm-install` y `mise-install-unlocked` en `scripts/ci/toolchain-audit.mjs` por posición de comando; ejecutar `npm run test:scripts` y confirmar que pasan
- [x] 1.3 Ejecutar `node scripts/ci/toolchain-audit.mjs` sobre los workflows actuales y confirmar 0 violaciones
- [x] 1.4 Documentar en `docs/CONTEXT-CICD.md` (nueva sección) la política de instalación en CI, el inventario de gates de integridad existentes (`toolchain-verify`, zizmor hash-pin, `permissions: {}`) y `npm ci` con sha512 para los jobs que instalan dependencias
- [x] 1.5 Añadir fila para `toolchain-verify` en la tabla §3.3 de `docs/CONTEXT-CICD.md`
- [x] 1.6 Añadir puntero breve a la sección de CONTEXT-CICD en `docs/ci-cd/ci-cd-pipeline-empresarial.md`

## 2. Verificación

- [x] 2.1 Ejecutar un PR de prueba que introduzca `npm install` en un `run:` y confirmar que `toolchain-verify` falla
- [x] 2.2 Confirmar en un PR no relacionado que `Prebuild Governance Complete` sigue en éxito
- [x] 2.3 Ejecutar `openspec validate ci-build-tool-integrity` y confirmar que pasa
