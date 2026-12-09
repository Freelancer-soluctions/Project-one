## Contexto

Actualización de component tests + sharding para Stage 4.

## Decisiones

- Sharding <5 min; safety gates (test-sharding-safety-gates) ya implementados.
- Job en `postbuild-tests-complete.needs`.

## Migración / Rollback

- Solo specs/docs.
