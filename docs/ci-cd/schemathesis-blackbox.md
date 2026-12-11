# Schemathesis — capa negra OpenAPI (Stage 4)

> Job `schemathesis-blackbox` del Stage 4 (POST-BUILD INTEGRATE), definido por el change
> `ci-schemathesis-blackbox`. Complementa el lint estático de `api-contract-linting` (Spectral): aquí se **ejecuta** el
> contrato contra la imagen construida en el Stage 3.

## 1. Qué hace

1. Descarga `transfer-package` del Stage 3 y hace `docker load` + `docker tag` (**sin rebuild**; el digest es el mismo
   que promueve el Stage 5).
2. Levanta Postgres + Floci, ejecuta `prisma migrate deploy` y el **seed determinista** (`scripts/ci/seed-ephemeral-db.mjs`: migrate + seed + grants).
3. Arranca el contenedor de la imagen transferida y espera `/health` 200.
4. Hace login real contra `/api/v1/auth/signin` con el admin sembrado y exporta `SCHEMATHESIS_TOKEN` (Bearer) y
   `SCHEMATHESIS_CSRF` (cookie + header, exigido por `csrfConditional`).
5. Ejecuta `schemathesis run` con `schemathesis.toml` y la Action oficial (SHA-pinned), que publica el schema
   coverage summary como comentario de PR.

## 2. Fail-closed

| Exit | Significado                           | Resultado |
| ---- | ------------------------------------- | --------- |
| 0    | Checks y warnings OK                  | Job verde |
| 1    | Check falló / warning de `fail-on`    | Job rojo  |
| 2    | No pudo ejecutar nada (config/schema) | Job rojo  |

No hay `continue-on-error` ni baseline: cualquier diff o error bloquea. La Action ejecuta `schemathesis` bajo
`set -euo pipefail`, así que el exit se propaga tal cual.

## 3. Reproducibilidad

- `seed = 424242` en `schemathesis.toml` (secuencia de casos idéntica entre corridas).
- `max-examples = 5` y `max-time = 180` acotan el tiempo; la Action además fuerza
  `--generation-database=:memory:` para no arrastrar ejemplos entre runs.
- `version: '4.35.3'` fija la versión de Schemathesis (la Action instala exactamente esa).

## 4. `fail-on` warnings

`[warnings] fail-on` incluye:

- `missing_auth` — todo responde 401/403 (auth mal configurada).
- `rate_limited` — mayoría de 429.
- `missing_test_data` — mayoría de 404 (IDs inexistentes).
- `validation_mismatch` — la API rechaza la mayoría del dato generado.

Estos warnings indican que el run no está ejercitando la lógica de negocio: fallar es preferible a un verde vacío.
Si un 429 aparece por rate limiting real, se ajusta el entorno de test (no se silencia el warning).

## 5. Datos deterministas y auth

- El seed crea el admin `admin@gmail.com` y los recursos base; los path params `{id}` del contrato están sobreescritos
  a `1` (`[parameters] "path.id" = 1`) para no generar 404 masivos.
- El contrato **no** documenta `/auth`; por eso el token y el CSRF se obtienen fuera de Schemathesis (login real) y se
  inyectan vía `${SCHEMATHESIS_TOKEN}` / `${SCHEMATHESIS_CSRF}` en `headers`.
- Si el login no devuelve token/CSRF, el job falla antes de Schemathesis: un run sin auth sería un falso verde.

## 6. Demarcación con `ci-security-functional`

- **Schemathesis (este job)**: contrato y shape. Valida que códigos, esquemas, content-types y parámetros coincidan
  con `openapi.yaml`; 401/403 son respuestas posibles del contrato.
- **`ci-security-functional`**: lógica de autorización (p. ej. 403 con sesión válida pero sin permiso, IDOR, escalada).
- No se solapan: un cambio de permisos no se detecta aquí, y un cambio de shape no se detecta allí.

## 7. Evidencia

- Artifact `evidence-schemathesis-<run_id>` (`if: always()`, retención 30 días ≤400) con
  `schemathesis-report/junit.xml` y `schema-coverage.html`.
- El JUnit cuenta como **evidencia de seguridad NIST SSDF PW.8.2** (además de evidencia de testing) y como insumo del
  Compliance evidence archive del Stage 9 (ver [`docs/quality/test-evidence-convention.md`](../quality/test-evidence-convention.md)).
- La Action sube además su propio artifact de cobertura (`schema-coverage-report`).

## 8. Ejecución local / depuración

```bash
# Contra un servidor local ya sembrado:
export SCHEMATHESIS_TOKEN=<jwt>
export SCHEMATHESIS_CSRF=<csrf>
schemathesis run apps/server/openapi.yaml \
  --config-file schemathesis.toml \
  --url http://localhost:3000 --max-examples 5
```

- El job tiene `timeout-minutes: 25`; si el contrato crece, subir `max-examples` solo con presupuesto medido.
- Un fallo por `missing_test_data` suele significar seed incompleto o IDs nuevos sin datos, no un bug de contrato.
