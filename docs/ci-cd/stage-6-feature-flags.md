# Stage 6 — Feature flags con todo apagado por defecto

> Change: `openspec/changes/cd-stage6-feature-flags-init/`.
> Implementación: `apps/server/src/config/feature-flags.ts`,
> `apps/client/src/config/feature-flags.js`,
> `config/feature-flags.registry.json` y `scripts/ci/feature-flag-registry.mjs`.
> Wiring: `apps/server/src/bin/index.ts`, `apps/client/src/main.jsx`,
> job `feature-flags-guard` de `.github/workflows/ci.yml`.

## 1. Alcance

Stage 6 deja el terreno preparado para **desplegar código apagado** y activarlo
después sin un nuevo deploy. En este stage se resuelve el contrato (flags OFF
por defecto, inicialización fail-closed, evaluación por entorno, registro con
owner y caducidad) y el punto de enchufe del proveedor.

Fuera de alcance (documentado en el proposal): rollout progresivo/canary por
flag y kill-switch en runbooks (Stage 10), flags-as-code en Git y hosting de
Unleash OSS (condicional a `cd-stage6-iac-terraform`).

## 2. Decisión de proveedor

No hay proveedor contratado todavía, así que el código no depende de ninguno:
`initFeatureFlags` acepta un `FlagProvider` (`loadSnapshot(): Promise<unknown>`)
y, mientras no exista, resuelve el snapshot desde la variable de entorno del
entorno. Cambiar de proveedor es escribir un adaptador y pasarlo como
`provider`; los call-sites (`isEnabled(name)`) no cambian.

| Criterio               | LaunchDarkly Developer | Unleash OSS                 |
| ---------------------- | ---------------------- | --------------------------- |
| Coste                  | Gratis                 | Gratis (self-hosted)        |
| Entornos               | 3 (dev/staging/prod)   | 2 (dev/staging, sin prod)   |
| Conexiones de servicio | 5/mes                  | N/A (self-hosted)           |
| MAU cliente            | 1 000                  | Ilimitado (self-hosted)     |
| Flags                  | Ilimitados             | 5 000/instancia             |
| Residencia de datos    | SaaS                   | On-prem                     |
| Licencia AGPL          | No                     | Sí                          |
| Carga de hosting       | Ninguna                | ECS/Docker (→ C5 Terraform) |

**Recomendación:** LaunchDarkly Developer si el SaaS es aceptable (cubre los
tres entornos sin hosting ni AGPL). Unleash OSS solo si se exige on-prem: acepta
el límite de 2 entornos o paga PAYG, y el hosting entra por
`cd-stage6-iac-terraform` (tarea condicional del change).

> Desviación consciente de la tarea 3.1: no se instala ningún SDK todavía. Un
> SDK sin proyecto ni claves añade dependencia y superficie de red al arranque
> sin aportar nada verificable. El adaptador externo se añadirá junto con la
> cuenta del proveedor; el contrato (interface + fail-closed + timeout) ya está
> implementado y probado.

## 3. Contrato fail-closed

Reglas idénticas en server y cliente:

1. **Todo flag nace OFF.** `isEnabled(name)` devuelve `true` solo si el snapshot
   trae `true` explícito. Un nombre desconocido (o un flag que ya no existe en
   el proveedor) es OFF.
2. **Sin coerción.** `"true"`, `1`, `null` y similares se descartan; solo los
   booleanos cuentan.
3. **La inicialización nunca rompe el arranque.** Variable ausente, JSON roto,
   respuesta no-objeto o proveedor que lanza/excede el timeout (2 s por
   defecto) => snapshot vacío (todo OFF) y la app sigue.
4. **Evaluación por entorno.** Cada entorno inyecta su propio snapshot; el
   repositorio no guarda valores. Dev/staging/prod se configuran por separado.

| App    | Variable             | Quién la inyecta                     | Secreto |
| ------ | -------------------- | ------------------------------------ | ------- |
| server | `FEATURE_FLAGS`      | task definition / GitHub Environment | No      |
| client | `VITE_FEATURE_FLAGS` | build de Vite (público en el bundle) | No      |

Formato: JSON plano `{ "FEATURE_<NAME>": true }`. Vacío o ausente = todo OFF.

La SDK key del servidor (cuando exista adaptador LaunchDarkly/Unleash) **sí es
secreto**: va como GitHub Environment secret y llega al contenedor por Secrets
Manager, nunca en `VITE_*` ni en el bundle del cliente. El identificador de
entorno del cliente es público.

## 4. Registro y naming

`config/feature-flags.registry.json` es la SSOT: un flag que no está ahí no
existe. Cada entrada:

```json
{
  "name": "FEATURE_<NAME>",
  "type": "release",
  "owner": "@team-o-persona",
  "description": "Qué cambia cuando se enciende",
  "createdAt": "YYYY-MM-DD",
  "expiresAt": null
}
```

- **Naming:** `FEATURE_` + `SCREAMING_SNAKE_CASE`, mayúsculas, dígitos y `_`.
  El nombre es el mismo en el registro, el snapshot y el `isEnabled`.
- **Tipos:**
  - `release`: envuelve funcionalidad nueva; nace OFF y muere al activarla
    del todo. **Expira.**
  - `experiment`: variante medible (A/B); se retira al concluir. **Expira.**
  - `ops`: interruptor operativo/kill-switch de larga vida.
  - `permission`: habilita capacidades por rol/plan; permanente.
- `owner` es obligatorio: sin dueño, nadie limpia el flag.
- `expiresAt` es opcional (`null`): fecha objetivo de retirada, nunca anterior a
  `createdAt`.

### Añadir un flag (checklist)

1. Añade la entrada al registro con owner, tipo y `createdAt`.
2. Envuelve la funcionalidad: `if (featureFlags.isEnabled('FEATURE_X'))` (el
   cliente importa `featureFlags` de `src/config/feature-flags`; el server lee
   `app.get('featureFlags')`).
3. Inyecta `true` en el snapshot del entorno donde quieras verlo encendido.
   Sin entrada, el comportamiento actual se mantiene (OFF).
4. Al activarlo del todo, abre un PR que elimine el flag y su rama muerta.

## 5. Ciclo de vida y expiración

```text
create → activate → measure → cleanup
```

El job `feature-flags-guard` valida el registro en cada PR (sin `npm ci`, solo
Node). Contrato:

- Estructura: `flags` array, nombres válidos y sin duplicados, `type`, `owner`,
  `description`, fechas ISO coherentes y no futuras.
- **Antigüedad:** `release`/`experiment` con más de **30 días** emiten
  `::warning::`; con más de **60 días** fallan el job. `ops`/`permission` no
  expiran.
- Los umbrales se ajustan por CLI (`--warn-days`, `--fail-days`) y `--now`
  permite reproducir un veredicto en tests.

Local:

```bash
node scripts/ci/feature-flag-registry.mjs
node scripts/ci/feature-flag-registry.mjs --now 2026-12-11
npx vitest run --config config/vitest/vitest.scripts.config.js \
  scripts/ci/feature-flag-registry.test.mjs
```

## 6. Verificación pendiente (runtime)

Estas tareas necesitan cuenta del proveedor, entornos de GitHub y AWS; no se
pueden cerrar en el repo:

1. Crear el proyecto y los entornos dev/staging/prod con todos los flags OFF.
2. Guardar la SDK key del servidor como GitHub Environment secret y el env ID
   del cliente como variable pública.
3. En staging: comprobar todo OFF con proveedor alcanzable (`FEATURE_FLAGS`
   ausente o sin `true`) y con proveedor inalcanzable/timeout (fail-closed; el
   health check sigue respondiendo).
4. Confirmar el arranque del server con `FEATURE_FLAGS` ausente y el render del
   cliente sin `VITE_FEATURE_FLAGS` (cubierto por tests unitarios; el smoke de
   staging lo cierra de extremo a extremo).
