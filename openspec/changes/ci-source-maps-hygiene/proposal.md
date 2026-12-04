# Proposal

## Why

El frontend usa `sourcemap: 'hidden'` en Vite y nginx bloquea `.map` (404), verificado por `frontend-headers-smoke` en build.yml. Sin embargo, no hay un job de CI que verifique automáticamente que: (a) los `.map` files se generan correctamente, y (b) no hay referencias `sourceMappingURL` en los `.js` publicados. OWASP ZAP alerta 200009 clasifica source maps expuestos como Risk: Low (CWE-200) — es higiene, no hallazgo crítico. El doc describe el control en la caja QUALITY (build-time), pero **afirmaba que los mapas se "suben al sistema de errores"**, algo que aún no ocurre (no hay proveedor de error tracking): se corrigió durante la implementación.

## What Changes

- Añadir job `frontend-sourcemaps-hygiene` en ci.yml (Stage 2B, path-scoped `client`, `continue-on-error: true`, excluido del agregador).
- Verificar que al menos un `.map` existe en `dist/`.
- Verificar que ningún `.js` contiene `sourceMappingURL`.
- Subir reporte de verificación como artifact (retention 14d).
- Actualizar doc para reflejar la implementación y el carácter parcial (subida a error tracker pendiente).

## Capabilities

### New Capabilities

(none — este change implementa un job informativo sin cambio de comportamiento del sistema)

### Modified Capabilities

(none — no hay cambios de comportamiento; el job es informativo y no gate)

## Impact

- Affected workflows: `.github/workflows/ci.yml` (nuevo job `frontend-sourcemaps-hygiene`).
- Affected docs: `docs/ci-cd/ci-cd-pipeline-empresarial.md`.
- No cambios en código de aplicación ni en dependencias.

## Non-goals

- No subir source maps a Sentry (fase 2, requiere provider de error tracking).
- No añadir gate bloqueante (es higiene, ZAP Low).
- No modificar la config de Vite (ya tiene `sourcemap: 'hidden'`).

## Riesgos

- Bajo: el job es informativo, no bloquea PRs.
- Bajo: depende de que Vite genere `.map` files (ya configurado).

## Dependencias

- Depende de `ci-quality-build-time-box` (change de documentación).
- Independiente de otros changes CI/CD.
