## 1. Spec update

- [x] 1.1 Documentar la activación del job `e2e` (recorridos críticos) y su relación con `ci-e2e-ephemeral-critical`.

## 2. Wiring

- [x] 2.1 Verificar que el job está en `postbuild-tests-complete.needs` (ya listado, ci.yml:4564).

## 3. Verificación

- [x] 3.1 `openspec validate ci-e2e-activation --strict`.
