## Contexto

Stage 4 tiene cajas TESTING, SECURITY y QUALITY. Hasta ahora solo existían agregadores de testing y
análisis post-build; los gates de seguridad post-build se contabilizaban en `postbuild-tests-complete`.
Eso hace que el check “Postbuild Tests Complete” sea un cajón mixto y que no haya un veredicto de
seguridad identificable.

## Decisiones

### D1 — Agregador propio `postbuild-security-complete`

Agrupa los gates de seguridad de Stage 4 (cinco tras `ci-zap-baseline`):

| Job                     | Tipo                                             |
| ----------------------- | ------------------------------------------------ |
| `security-functional`   | autorización funcional (source-level)            |
| `schemathesis-blackbox` | contrato OpenAPI black-box sobre la imagen       |
| `zap-baseline`          | DAST pasivo sobre la imagen                      |
| `image-secret-scan`     | secretos en la imagen completa                   |
| `container-hardening`   | CIS Docker 1.6.0 (HIGH+CRITICAL) sobre la imagen |

No incluye `contract-pact` (contract testing) ni `image-boot-smoke` (smoke del artefacto).

### D2 — Mismo contrato estricto que los demás agregadores

`if: always()`, `needs` directos, veredicto en `stage-aggregator-verdict.mjs` (no jq inline), `skipped`
solo autorizado si el path-scope `server/shared` lo justifica. Fail-closed si falta `repo-discovery`.

### D3 — `ci-complete` pasa a depender del nuevo agregador

`ci-complete` necesita `postbuild-security-complete` directamente. Sin esto el veredicto sería
cosmético y un rojo de seguridad no bloquearía el merge.

### D4 — `postbuild-tests-complete` deja de agregar seguridad

Se retiran los cuatro jobs de sus `needs`; el agregador de tests conserva únicamente testing
(integración, smoke, contract, e2e, a11y, visual…). El nombre del check no cambia.

## Threat model (N/A — wiring-only)

- El threat model vive en los 4 changes de los gates de seguridad (`ci-security-functional`, `ci-schemathesis-blackbox`, `ci-zap-baseline`, `ci-stage4-image-security`), que son los que tocan auth, datos y escaneo de imagen. Este change solo mueve wiring y no introduce superficie de ataque.

## Migración / Rollback:

- Sin migraciones de datos. Rollback = revertir el commit: los jobs vuelven a `postbuild-tests-complete`.
- Los jobs de seguridad no cambian de comportamiento; solo de agregador.
