# ZAP baseline — light DAST (Stage 4)

Change: `ci-zap-baseline` (Stage 4 POST-BUILD, caja SECURITY §23.3).

## Qué cubre

Scan **pasivo** (spider + passive scan) de OWASP ZAP contra el contenedor efímero
levantado desde el artefacto promovido. Complementa a SAST/SCA (estático) y a
`security-functional` (lógica de autorización): ZAP detecta cabeceras ausentes,
cookies mal configuradas, divulgación de información y mixes de contenido.

- `zaproxy/action-baseline@v0.15.0` (pinneado por SHA).
- Imagen ZAP pinneada: `ghcr.io/zaproxy/zaproxy:2.17.1`.
- Sin active scan ni reglas alpha: solo passive, presupuesto < 5 min.

## Contenedor efímero

Mismo patrón que `image-boot-smoke`:

1. `transfer-package` → `docker load` (sin rebuild).
2. PostgreSQL 16 y Floci como service containers.
3. `docker run --network host` con `PORT=3000` y los mismos env del boot smoke.
4. Health check acepta `200` o `503` (el objetivo es el HTTP del artefacto).
5. Cleanup del contenedor con `if: always()`.

## Activación y supresiones

**Blocking desde el día 1**: `fail_action: true`, sin `continue-on-error` ni
cuarentena (los gates de seguridad no se cuarentenan, §23.3).

`.zap/rules.tsv` nace **completo** (67 reglas de ZAP 2.17.1): todas en `FAIL`
salvo `10049` (cacheabilidad, informativa) en `IGNORE` con la excepción
`EXC-2026-001` en `security/exceptions.yml`. Una regla solo puede pasar a
`IGNORE` si existe esa entrada (`tool: zap`, `finding: <rule-id>`, expiración
≤ 90 días) y la línea la referencia. Sin excepción versionada no se acepta la
supresión.

## Hallazgos cerrados en la app

- `10063` (falta `Permissions-Policy`): se emite la cabecera explícitamente en
  `app.ts` (helmet v8 no la soporta).
- `10049`/`10055` en rutas inexistentes: el 404 pasó a ser un handler explícito;
  antes `finalhandler` sobreescribía el CSP con `default-src 'none'` y descartaba
  las cabeceras de helmet. Responde `Cache-Control: no-store`.
- Regresión cubierta en `tests/smoke/security-headers.smoke.test.ts`.

## Evidencia

Convención `ci-test-evidence`: artifact `evidence-zap-baseline-<run_id>` con el
HTML, Markdown y JSON del scan, subido con `if: always()` y retención de 30 días
(≤ 400). El action además publica su propio `zap-baseline-report`.

Si el scan falla, los logs del contenedor se vuelcan antes del cleanup para
triar el fallo junto al informe.

## Wiring

- `needs` de `postbuild-security-complete` (gate blocking del merge).
- `SCOPED_SECURITY_JOBS` en `scripts/ci/stage-aggregator-verdict.mjs` como
  scope `server`, con tests en `npm run test:scripts`.
- Path-scope `repo-discovery.outputs.server|shared`.
