# Proposal

## Why

Stage 7 necesita un DAST Active Scan auth-aware (OWASP ZAP Automation Framework) contra staging. El estándar
empresarial (OWASP DevSecOps, GitLab DAST) exige que el DAST se ejecute después del deploy a staging, nunca en
producción, con límites de duración, rate limit, y corte de emergencia si staging se degrada.

La caja SECURITY revisada define los parámetros obligatorios: maxScanDurationInMins, maxRuleDurationInMins,
threadPerHost, delayInMs (rate limit), Monitor Job Test como corte de emergencia, y auth via Automation Framework.

## What Changes

- Implementar job `security-dast-active-scan` en Stage 7 que ejecuta OWASP ZAP Automation Framework active scan
  contra staging con autenticación.
- Guard de whitelist de host: SOLO staging, NUNCA producción (fail-closed si el target no es staging).
- Límites obligatorios: maxScanDurationInMins, maxRuleDurationInMins, threadPerHost, delayInMs (rate limit).
- Reducir duración: declarar tecnologías del app, desactivar reglas innecesarias, bajar intensidad.
- Corte de emergencia: Monitor Job Test sobre stats.responseTime y stats.code (5xx).
- Auth: contexto del Automation Framework (form/JSON/script/browser-based).
- Resultado como artifact → Stage 9 (security gate) lo consume.
- QUITADO: Nuclei (sin auth documentada), Burp (Community no incluye scanner).

## Capabilities

### New Capabilities

- `ci-stage7-dast-active-scan`: DAST Active Scan auth-aware (OWASP ZAP Automation Framework) contra staging con
  límites, corte de emergencia, y auth.

### Modified Capabilities

- (none)

## Impact

- Affected workflows: `.github/workflows/deploy.yml` (Stage 7), nuevo job `security-dast-active-scan`.
- New spec: `openspec/specs/ci-stage7-dast-active-scan/spec.md`.
- Agregador: `stage7-security-complete` (strict, no skips) — este change es el anfitrión.
- Agregador global: `stage7-complete` (verificación cruzada).

## Non-goals

- No implementa synthetic monitoring (change separado `ci-stage7-synthetic-monitoring`).
- No implementa cloud posture scan (change separado `ci-stage7-cloud-posture-prowler`).
- No implementa BOLA/BFLA dinámico (change separado `ci-stage7-api-security-testing`).
- No activa en producción (SOLO staging).
- No duplica `ci-zap-baseline` (baseline pasivo de Stage 4, contenedor efímero; este es active scan en Stage 7).

## Riesgos

- ZAP active scan puede degradar staging. Mitigación: límites obligatorios + Monitor Job Test como corte.
- ZAP no tiene cifra de duración documentada. Mitigación: calibración con tope y timeout del job.
- Auth puede fallar. Mitigación: fail-closed (si no autentica, el scan no corre).

## Dependencias

- `ci-stage7-e2e-regression`: El DAST corre DESPUÉS de TESTING (E2E/UAT) para no mutar datos durante las pruebas.
  El agregador `stage7-testing-complete` debe pasar antes de `stage7-security-complete`.

## Consumidores

- Stage 9: Consume el artifact de resultados DAST para el security gate.

## Deltas consolidados (caja)

- Precondición AWS: EKS no permitido sin aprobación; confirmación escrita o Simulated Events ≥2 semanas.
- DAST activo solo después de TESTING; Network > Rate Limit.
- ZAP sin cifra de duración documentada: calibrar con tope y timeout.
