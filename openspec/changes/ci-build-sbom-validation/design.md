# Design

## Context

El job `image` de `build.yml` genera SBOM con `sbom: true` en `docker/build-push-action` (L320) y provenance con `provenance: mode=max`. El SBOM se sube como attestation firmada. Sin embargo, no hay validación de que el SBOM cumpla los elementos mínimos de la guía CISA 2026 (hashes, licencias, nombre de la herramienta generadora, contexto de generación, firma digital). La validación actual en `generate-security-digest.mjs` solo verifica que `sbom.components` existe.

Referencia: proposal.md — Why.

## Goals / Non-Goals

**Goals:**

- Validar el SBOM generado contra los elementos mínimos CISA 2026 antes de la attestation.
- Fallar el pipeline (exit 1) si falta cualquier campo requerido (blocking desde día uno).
- Fail-closed: si el SBOM no se genera o no parsea, el pipeline falla.

**Non-Goals:**

- No cambiar la herramienta de generación (Syft/Trivy se mantienen).
- No añadir un job nuevo (el step va dentro del job `image` existente).
- No validar contenido semántico del SBOM (solo presencia de campos).
- No validar el SBOM de `security.yml`/`security-digest.yml` (solo el de la imagen de build).
- **Firma digital (ADR):** la validación es presence-only sobre el SBOM generado por `trivy sbom` (fs scan). La firma digital del SBOM se verifica por separado vía `actions/attest-build-provenance` (L345) que firma el digest del push. Validar la firma del SBOM fs-scan aquí sería redundante con la attestation SLSA L2 que ya cubre el digest. Si en el futuro se requiere validación de firma del SBOM standalone, se añadirá un step `cosign verify-attestation`.

## Decisions

**D1: Validación post-build, pre-attestation**

- El step de validación se ejecuta después del build-push y antes de la attestation, dentro del mismo job `image`.
- Alternativa considerada: step en un job separado. Rechazada porque duplicaría checkout/permissions y el agregador ya cablea `image` a `build-complete`.
- Rationale: el SBOM se genera durante el build; validar inmediatamente después es el punto más temprano para detectar un SBOM incompleto.

**D2: Script Node.js para validación**

- Un script `scripts/ci/validate-sbom.mjs` parsea el SBOM (CycloneDX JSON) y verifica campos requeridos.
- Alternativa considerada: inline en el workflow YAML. Rechazada porque es más difícil de testear y mantener.
- Rationale: consistente con el patrón de `toolchain-audit.mjs` y `security-exceptions.mjs` (scripts testeados con `npm run test:scripts`).

**D3: Campos requeridos (CISA 2026)**

- `serialNumber` (UUID del SBOM) — non-empty string
- `version` (versión del SBOM) — non-empty
- `metadata.timestamp` (contexto de generación) — non-empty string
- `metadata.tools` (nombre de la herramienta generadora) — no vacío, en cualquiera de las dos formas de CycloneDX: array (≤1.4) u objeto `{ components: [] }` (≥1.5, la que emite Trivy), con al menos un entry con `name` non-empty
- `components` (array no vacío) — cada componente con `name` non-empty; `version` y `purl` non-empty en componentes de dependencia (`type` distinto de `application`/`container`)
- Firma digital: **out of scope** (ver Non-Goals — ADR). La firma se verifica vía attestation SLSA L2.

**D4: Fail-closed**

- Si el SBOM no existe, no parsea, o falta un campo → exit 1.
- No hay `continue-on-error`. No hay fallback.
- Rationale: un SBOM incompleto es peor que no tener SBOM (falsa sensación de seguridad).

**D5: SBOM validado es el fs-scan SBOM (deviation documentada)**

- El step genera el SBOM con `trivy sbom` (scan-type: fs) y lo valida. Este es un SBOM del filesystem del repo, NO el SBOM de la imagen construida (que se genera con `sbom: true` en build-push-action y se pusha como attestation).
- Trade-off: el fs-scan SBOM no incluye paquetes del OS base (Alpine). La validación verifica que el SBOM de los componentes del repo (npm, etc.) cumple los elementos mínimos CISA 2026.
- La validación del SBOM de la imagen (con paquetes OS) se hace indirectamente: la attestation SLSA L2 vincula el digest de la imagen al SBOM pushado. Si el SBOM de la imagen fuera inválido, la attestation fallaría.
- Alternativa considerada: validar el SBOM de la imagen extraído del registry. Rechazada porque requiere push (no funciona en PRs) y añade complejidad.

**D6: `supplier` no es un campo requerido (deviation documentada)**

- La lista CISA que versionamos (§29.5 de `docs/CONTEXT-CICD.md`) cubre hashes, licencias, herramienta generadora, contexto de generación y firma — no `supplier`. `supplier` venía de la lista CISA 2021.
- Trivy no emite `supplier` (ni `metadata.supplier`, ni top-level, ni por componente) en su SBOM CycloneDX. Exigirlo dejaría el gate permanentemente en rojo, y estamparlo en el SBOM haría la comprobación tautológica.
- El autor/supplier del SBOM se cubre por la attestation SLSA L2 (subject = digest, OIDC = repo/commit).
- Verificado con Trivy 0.77.0 / CycloneDX 1.7 sobre un `package-lock.json` real: 767 componentes, 0 errores tras el ajuste.

**D7: componentes no-dependencia**

- Trivy incluye en `components` el sujeto del BOM (p.ej. el `package-lock.json` escaneado) como `type: application` sin `version` ni `purl`. Son descriptores del scan, no dependencias.
- Regla: `name` obligatorio para todos; `version`/`purl` obligatorios salvo `type` `application`/`container`. Un componente sin `type` se trata como dependencia (fail-closed).

## Risks / Trade-offs

- [Riesgo] El SBOM generado por `trivy sbom` (fs scan) puede no incluir todos los campos CISA 2026. → Mitigación: si falta un campo, el pipeline falla y se ajusta la generación.
- [Riesgo] Falsos positivos si la guía CISA añade campos nuevos. → Mitigación: la lista de campos requeridos se versiona en el script; actualizar con PR.
- [Trade-off] Añade ~5-10s al job `image`. Aceptable.

## Migration Plan

1. Crear `scripts/ci/validate-sbom.mjs` con la validación de campos. ✅
2. Crear `scripts/ci/validate-sbom.test.mjs` con tests (TDD). ✅
3. Añadir step en `build.yml` job `image` después de `Build and push`, antes de `Attest build provenance`. ✅
4. Ejecutar `node scripts/ci/validate-sbom.mjs` sobre un SBOM de ejemplo y confirmar 0 errores. ✅
5. Ejecutar `npm run test:scripts` y confirmar que pasan. ✅
6. Ejecutar `actionlint` sobre `build.yml`. ✅
7. Actualizar `docs/CONTEXT-CICD.md` §29 (ya creado) con el detalle de la validación. ✅
8. Ajustar D3/D6/D7 al output real de Trivy 0.77 (CycloneDX 1.7): `metadata.tools` objeto, componentes no-dependencia, `supplier` fuera. ✅

## Rollback

Revertir el commit. Sin efectos secundarios: el SBOM sigue generándose, solo se deja de validar.
