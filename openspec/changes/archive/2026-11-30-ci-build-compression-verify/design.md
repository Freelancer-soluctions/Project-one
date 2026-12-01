# Design

## Context

El job `frontend-headers-smoke` levanta nginx con la config del repo y sirve `apps/client/dist`. Verifica Cache-Control headers y 404 de `.map`. No verifica compresión porque nginx tiene gzip comentado (delegado a CDN).

## Goals / Non-Goals

**Goals:**

- Documentar la delegación de compresión al CDN.
- Añadir verificación de Content-Encoding en el smoke test (cuando se sirve vía CDN) o documentar que se verifica manualmente.

**Non-Goals:**

- No precomprimir en el build.
- No cambiar nginx.conf.

## Decisions

**D1: Verificar en el smoke test directo a nginx que NO hay Content-Encoding (confirmar que nginx no comprime)**

- Alternativa considerada: levantar un proxy CDN en CI. Rechazada por complejidad.
- Rationale: verificar que nginx sirve sin compresión confirma que la compresión es responsabilidad del CDN; la verificación del CDN se documenta como manual/periódica.

## Risks / Trade-offs

- [Riesgo] La verificación real del CDN requiere entorno con CloudFront. → Mitigación: documentar como checklist manual hasta tener IaC de CloudFront.

## Migration Plan

1. Añadir verificación de ausencia de `Content-Encoding` en el smoke test a nginx.
2. Documentar en `docs/CONTEXT-CICD.md` la configuración requerida en CloudFront.
3. Añadir checklist de verificación manual del CDN.

## Rollback

Revertir el commit. Sin efectos secundarios.
