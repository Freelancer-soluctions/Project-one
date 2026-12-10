# Pact Broker — `can-i-deploy` y `record-deployment` (diferido, carril paralelo)

> Change: `ci-contract-pact-broker`, delegado por `ci-contract-pact`.
> **Estado: placeholder diferido.** No hay job, secreto ni broker en uso. Este documento fija la
> precondición y el diseño de activación de un **carril paralelo e independiente de Stage 4**: no entra en
> la caja de tests post-build ni en `postbuild-tests-complete`. La verificación del proveedor sigue siendo
> responsabilidad exclusiva de `ci-contract-pact`.

## 1. Por qué está diferido

`ci-contract-pact` implementa Pact **intra-workspace**: un consumidor interno (`apps/client`) y un
proveedor (`apps/server`), con los pacts versionados en `contracts/pacts/` y verificados en el PR. Sin
Broker, `can-i-deploy` no tiene fuente de verdad y `record-deployment` no tiene a quién registrar el
deploy. §23.3 lo condiciona a “solo si hay consumidor separado”.

**Precondición (las tres a la vez):**

1. **Consumidor externo real** (otro repo/equipo) que publique sus pacts; el cliente interno no cuenta.
2. **Pact Broker accesible** desde GitHub Actions (URL + credenciales en secrets), con retención y backup.
3. **Publicación de pacts** del proveedor/consumidores al Broker como parte del pipeline (hoy solo se suben
   como artifact `pact-contracts-<run_id>`).

Hasta que se cumplan, este change **no añade jobs, no crea environments y no exige secretos**. El pipeline
actual sigue verde sin broker.

## 2. Reparto de responsabilidades

| Pieza                            | Dueño                    | Momento                                       |
| -------------------------------- | ------------------------ | --------------------------------------------- |
| Consumer tests + provider verify | `ci-contract-pact`       | Stage 4 (PR), blocking                        |
| Publicación de pacts al Broker   | Este change (al activar) | Carril paralelo, tras consumer/provider tests |
| `can-i-deploy` en PR (rama main) | Este change              | Carril paralelo (PR), gate de merge a `main`  |
| `can-i-deploy` por entorno       | Este change              | Antes de Stage 6 (staging) y Stage 10 (prod)  |
| `record-deployment`              | Este change              | POST-deploy de cada entorno                   |

`can-i-deploy` **no sustituye** la verificación del proveedor: aquella comprueba compatibilidad
consumer↔provider registrada en el Broker; esta ejecuta el verifier contra la imagen real. Ambas son
necesarias cuando hay consumidor externo.

## 3. Activación de `can-i-deploy`

**Independencia de Stage 4.** Al activarse, `can-i-deploy` corre como gate propio del carril de contrato:
no es miembro de `postbuild-tests-complete`, no entra en la caja Stage 4 de §23.3 y no cambia los `needs`
del agregador. Puede vivir en `ci.yml` como job standalone (con su propio path-scope) o en un workflow
separado; lo relevante es que su resultado gatea el merge/deploy por sí mismo y no se mezcla con el
veredicto de los tests post-build.

**En PR (rama main).** Job `contract-can-i-deploy`, con path-scope `client / server / shared`; depende solo
de la publicación de pacts, no de la verificación del proveedor ni del agregador de Stage 4. Solo corre si
el Broker está configurado; si faltan secrets, falla de forma explícita (no skip silencioso) una vez
activado.

```bash
npx pact-broker can-i-deploy \
  --pacticipant project-one-server \
  --version "$GITHUB_SHA" \
  --to-branch main \
  --broker-base-url "$PACT_BROKER_BASE_URL" \
  --broker-token "$PACT_BROKER_TOKEN"
```

**Por entorno (antes de Stage 6/10).** Mismo comando con `--to-environment staging` / `production`, como
paso previo al deploy en `deploy.yml` (no en `ci.yml`). El gate es blocking: si `can-i-deploy` devuelve
incompatible, el deploy no arranca.

Reglas:

- `--version` = SHA del commit desplegado (misma versión que la imagen promovida, no un rebuild).
- `--to-branch main` en el PR; `--to-environment` en el gate pre-deploy por entorno.
- Reintentos solo para errores de red/5xx del Broker; un “no compatible” nunca se reintenta.
- Evidencia: salida del CLI + log en artifact `evidence-contract-can-i-deploy-<run_id>` con `if: always()`,
  bajo la misma convención de evidencia del repo pero sin pasar por el agregador de Stage 4.

## 4. Activación de `record-deployment`

Acción **POST-deploy**, fuera del stage y solo tras un deploy exitoso (health/readiness verde):

```bash
npx pact-broker record-deployment \
  --pacticipant project-one-server \
  --version "$GITHUB_SHA" \
  --environment staging \
  --broker-base-url "$PACT_BROKER_BASE_URL" \
  --broker-token "$PACT_BROKER_TOKEN"
```

- Un registro por entorno y por deploy; no se registra un deploy fallido ni uno revertido.
- Si `record-deployment` falla, se alerta pero **no** se revierte el deploy ya sano: se reintenta y se
  registra el incidente (la fuente de verdad del Broker queda desactualizada, no la app).
- El mismo patrón aplica a `production` en Stage 10.

## 5. Publicación de pacts (requisito previo)

Al activar, añadir un paso que publique los contratos generados/versionados:

```bash
npx pact-broker publish contracts/pacts \
  --consumer-app-version "$GITHUB_SHA" \
  --branch main \
  --broker-base-url "$PACT_BROKER_BASE_URL" \
  --broker-token "$PACT_BROKER_TOKEN"
```

La verificación del proveedor puede seguir contra los pacts versionados del repo (no cambia
`ci-contract-pact`); publicar solo alimenta el Broker para `can-i-deploy`.

## 6. Secrets y entornos

| Variable                                        | Uso                                                  |
| ----------------------------------------------- | ---------------------------------------------------- |
| `PACT_BROKER_BASE_URL`                          | URL del Broker                                       |
| `PACT_BROKER_TOKEN`                             | Auth por token (preferida)                           |
| `PACT_BROKER_USERNAME` / `PACT_BROKER_PASSWORD` | Alternativa basic auth si el Broker no soporta token |

- Names de pacticipants: `project-one-server` y el/los consumidores externos; deben coincidir con los
  `consumer`/`provider` de los pacts.
- Environments de GitHub (`staging`, `production`) con required reviewers si el deploy los usa; el Broker
  no reemplaza esa protección.
- Nunca commitear credenciales; los jobs fallan explícitamente si faltan al estar activados.

## 7. Rollback

- Revertir el commit que añade los jobs/pasos: el pipeline vuelve al modo intra-workspace sin Broker.
- No hay que borrar pacts ni deployments del Broker para hacer rollback del código; el historial del
  Broker se conserva como evidencia.

## 8. Verificación de este change (documental)

- Sin jobs nuevos en `ci.yml`/`deploy.yml`; `contract-pact` sigue siendo el dueño de la verificación y
  `postbuild-tests-complete` no gana `needs`.
- `openspec validate ci-contract-pact-broker --strict` pasa.
- `docs/ci-cd/contract-pact.md` apunta a este documento como sucesor.
