# Proposal

## Why

La compresión (gzip/brotli) se delega al CDN (CloudFront): `apps/server/nginx.conf` no declara gzip (gzip deshabilitado por defecto en la imagen base `nginx:alpine`), por lo que nginx sirve los assets sin `Content-Encoding`. No hay IaC de CloudFront en el repo ni verificación automatizada de que el CDN comprima. El job `frontend-headers-smoke` ya verifica Cache-Control headers pero no `Content-Encoding`. Sin verificación, una mala configuración del CDN (o un nginx que empezara a comprimir) pasaría desapercibida.

## What Changes

- Documentar en `docs/CONTEXT-CICD.md` que la compresión se delega al CDN (CloudFront) y que nginx no comprime.
- Añadir verificación de **ausencia** de `Content-Encoding` al job `frontend-headers-smoke` de `build.yml` (confirmar que nginx no comprime; la compresión del CDN se verifica con el checklist manual de task 1.3).
- Documentar la configuración requerida en CloudFront (gzip + brotli habilitados).

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

(none)

## Impact

- Affected code: `docs/CONTEXT-CICD.md`, `.github/workflows/build.yml` (job `frontend-headers-smoke`).
- No API, schema, ni código de aplicación afectado.

## Non-goals

- No se precomprime en el build (la regla del stage sigue vigente: compresión fuera del build).
- No se cambia nginx.conf (gzip sigue deshabilitado).

## Riesgos

- Bajo: el smoke test depende de que nginx sirva el asset sin compresión (para que el CDN lo comprima). Mitigación: verificar que el asset se sirve sin Content-Encoding en el smoke directo a nginx.

## Dependencias

- Ninguna. Change independiente. Requiere confirmación de que CloudFront tiene gzip/brotli habilitado.
