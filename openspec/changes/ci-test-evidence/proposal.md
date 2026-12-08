## Why

La guía §23.3 Stage 4 (POST-BUILD INTEGRATE) y §23.4 listan "Evidencia: JUnit + trazas/capturas como artifact (insumo
de Stage 9)" y §37.3 exige evidencia automatizada para compliance (SOC2/ISO 27001). Hoy cada job sube artifacts de forma
inconsistente (o no sube nada); no hay un estándar de naming/retención para la evidencia de tests que alimente el
Compliance evidence archive del Stage 9.

**Decisión de retención (rework tras review):** GitHub Actions tiene tope de 400 días para artifacts. La retención de 7
años (2555 días, SOC2) exige exportar a un almacén inmutable externo (S3 Object Lock / OCI registry). Este change define
la convención y el **export externo**; la retención corta (≤400 días) queda en artifacts de GitHub.

## What Changes

- **Convención doc-only primero**: publicar la convención de naming/retención/contenido mínimo como documentación antes
  de que los jobs de Fase 1/2 implementen sus artifacts (evitar rework).
- **Estándar de evidencia en Stage 4**: todos los jobs de test (integración, E2E efímero, Schemathesis, visual regression,
  a11y, seguridad funcional) suben JUnit + traces/capturas como artifact con `if: always()`, naming consistente y
  retención definida.
- **Retención diferenciada**: debugging ≤400 días en artifacts de GitHub; compliance 7 años vía export a almacén inmutable
  externo (S3 Object Lock / OCI registry).
- **Contenido mínimo por tipo de job**: definir el mínimo (JUnit para tests, PNGs para visual, JSON de violaciones para
  a11y, JUnit para Schemathesis).
- **Alineación con `ci-build-scan-evidence`**: compartir la misma convención para no crear dos estándares.
- **Consumo en Stage 9 (condicionado)**: el Compliance evidence archive (Stage 9) consume estos artifacts; bloqueado hasta
  que Stage 9 exista (o se define un contrato/interface documentado).
- **BREAKING**: No aplica.

## Capabilities

### New Capabilities

- `ci-test-evidence`: Convención y estándar de producción de evidencia (JUnit + traces/capturas) como artifact en todos
  los jobs de Stage 4, con naming/retención consistentes (≤400 días en GH + export externo para 7 años), contenido mínimo
  por tipo de job, alineado con `ci-build-scan-evidence`, como insumo del Stage 9.

### Modified Capabilities

- Ninguna: cada change de test adopta la convención; este change la estandariza.

## Impact

- **Docs**: convención publicada primero (doc-only, Fase 0).
- **`ci.yml`**: convención de `upload-artifact` aplicada a todos los jobs de Stage 4.
- **Stage 9**: consume los artifacts como insumo del Compliance evidence archive (condicionado a su existencia).
- **No afecta**: producción, staging, ni flujos de la aplicación.

## Non-goals

- No implementa el Compliance evidence archive completo (eso es Stage 9).
- No toca las cajas SECURITY/QUALITY del Stage 4.
- No gestiona el almacén externo (S3 Object Lock) — solo define la convención de export.

## Riesgos

- **Drift de naming**: si cada job usa naming distinto, el Stage 9 no puede consumirlos. Mitigación: convención documentada.
- **Costo de almacenamiento**: artifacts con traces pueden ser grandes; retención corta para debugging.
- **Retención 7 años**: requiere infraestructura externa (S3 Object Lock / OCI registry) que hoy no existe.

## Dependencias

- Depende de que existan los jobs de test (changes 1–5 de Fase 1/2) para aplicar la convención.
- La convención (doc-only) se publica primero (Fase 0) para que los jobs la adopten.
- No depende de otros changes abiertos.
