# Stage 6 — Observabilidad con Sentry (error tracking + deploy markers)

> Change: `openspec/changes/cd-observability-sentry/`.
> Código: `apps/server/src/config/sentry.ts` (+ `app.ts`/`bin/index.ts`),
> `apps/client/src/config/sentry.js` (+ `main.jsx`) y los steps de release en
> `.github/workflows/deploy.yml`.

## 1. Contrato de inicialización

| App    | Variable                                 | Cuándo                                 | Sin variable        |
| ------ | ---------------------------------------- | -------------------------------------- | ------------------- |
| server | `SENTRY_DSN` (Secrets Manager ARN → env) | bootstrap, antes de escuchar           | no-op, sin red      |
| server | `SENTRY_RELEASE`                         | inyectado por el deploy (`github.sha`) | release desconocido |
| server | `SENTRY_TRACES_SAMPLE_RATE`              | opcional                               | `0.1`               |
| client | `VITE_SENTRY_DSN` (público, build-time)  | antes de `createRoot().render()`       | no-op, sin red      |
| client | `VITE_SENTRY_RELEASE`                    | build (SHA)                            | release desconocido |
| client | `VITE_SENTRY_TRACES_SAMPLE_RATE`         | opcional                               | `0.1`               |

Reglas:

1. **Fail-closed**: sin DSN no se inicializa nada y la app arranca/renderiza
   igual. Un `init` que lanza se loguea como warning y el boot continúa.
2. **Tests sin red**: la suite corre sin DSN; el SDK nunca se inicializa.
3. **Sampling** acotado a `[0,1]`; valores inválidos caen a `0.1`.
4. El DSN del servidor es un secreto (ARN en la task definition); el del
   cliente es público por diseño (Sentry lo documenta). El **auth token** es el
   único secreto de CI.

## 2. Captura de errores

- **Server**: `@sentry/node` instala sus integraciones por defecto
  (`uncaughtException`, `unhandledRejection`) al inicializar. Además,
  `app.ts` registra `sentry.errorMiddleware` **antes** del `errorHandler`
  existente: captura el error con tags `http_method`, `http_path` y
  `http_status`, y delega con `next(error)` para que el handler de siempre
  responda igual (capture-first, sin cambiar contratos).
- **Client**: `@sentry/react` captura errores no controlados del render. El
  `ErrorBoundary` propio sigue siendo el fallback visual; no se sustituye.

## 3. PII

`beforeSend` (`scrubEvent`) reduce el request a **método + path + status**:

- elimina `headers` (Authorization, Cookie), `cookies`, `query_string`, `data`
  (body) y `user` (id/email/IP);
- el path se calcula sin query string (`requestPath`).

La política se testea en ambos workspaces (`sentry.unit.test.ts` /
`sentry.unit.test.js`). No se envían cuerpos de request ni identificadores de
usuario.

## 4. Release y deploy markers

- **Release name = `github.sha`** desplegado; `environment` = `staging` /
  `production`. El step `getsentry/action-release` corre al final del job de
  deploy, después de la verificación de digest y del smoke.
- **Sin `SENTRY_AUTH_TOKEN`** el step se salta con notice y el pipeline sigue
  verde (la cuenta Sentry es un prerequisito externo). Con token, un fallo del
  release **sí** falla el job: el release es parte del criterio de aceptación.
- **Milestone comment** (auditoría en GitHub): `actions/github-script` publica
  un commit comment idempotente (`<!-- deploy-marker:<env>:<sha> -->`), con
  `continue-on-error: true`. Requiere `contents: write` en los jobs de deploy;
  trade-off: el token del job puede escribir commit comments, pero no código
  (no hay push). Se acepta por la trazabilidad visible; si se elimina el
  marker, revertir el permiso a `contents: read`.
- **Correlación del cliente**: se inyecta `VITE_SENTRY_RELEASE` en build
  (Vercel/CI del cliente) con el SHA. Si el build no la define, el cliente
  reporta sin release; no se inventa un fallback en runtime.

## 5. Source maps

**Decisión: Non-Goal explícito en este change.** El server compila con
`sourceMap: true`, pero subirlos exige `SENTRY_AUTH_TOKEN` en el build de la
imagen y `sourcemaps.delete: true` para no publicarlos; el cliente se construye
en Vercel (fuera de este change). Consecuencia aceptada: los stack traces de
producción pueden mostrar frames compilados/minificados. Follow-up: change de
source maps cuando el build de cliente esté en CI.

## 6. Wiring de secretos y task definitions

- Staging: el template renderiza sin `SENTRY_DSN`; el workflow lo añade con
  `jq` **solo si** `STAGING_SENTRY_DSN_SECRET_ARN` no está vacío.
  `SENTRY_RELEASE` va en `environment` (`${GIT_SHA}`).
- Producción (inline hasta Stage 10): el fragmento `SENTRY_DSN` se añade solo
  si `PROD_SENTRY_DSN_SECRET_ARN` existe; `SENTRY_RELEASE` = `GITHUB_SHA`.
- **Sentry nunca bloquea un deploy**: sin ARN se registra el notice y la task
  arranca sin error tracking (un `valueFrom` vacío rompería el task).
- Secrets de CI: `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` a nivel de
  repositorio (el release aplica a ambos entornos). Patrón ARN-only:
  [`secrets-management.md`](secrets-management.md).

## 7. Verificación

```bash
cd apps/server && npx vitest run src/config/sentry.unit.test.ts
cd apps/client && npx vitest run src/config/sentry.unit.test.js
mise exec -- actionlint -config-file .github/actionlint.yaml .github/workflows/deploy.yml
npx openspec validate cd-observability-sentry --strict
```

Pendiente de cuenta Sentry (no verificable en el repo): crear org/proyecto,
configurar los tres secrets, comprobar el release en staging y que los eventos
llegan con `release` = SHA. `sentry-cli` dry-run requiere token real.
