# Design - ci-stage8-security-rate-limit-load

## Decisiones

- **Condicional**: solo si staging tiene rate-limit activo. Skip autorizado en aggregator (N/A si no hay rate-limit).
- **Dueño de "el rate-limit funciona"**: Stage 7 SECURITY (ráfaga mínima). Aquí NO se repite.
- **Contador propio**: 429 esperados vs inesperados, por identidad de prueba (usuario/token).
- **Endpoints con identidad (API)**: límite por identidad (cabecera/cookie) → k6 con varias identidades.
- **Endpoints sin identidad (login/OTP)**: límite por IP → tasa ofrecida < límite; el generador usa 1 IP.
- **Exención solo por cabecera secreta** en un scope-down de STAGING, registrada en el manifiesto; NUNCA por IP (runners no tienen IP estable) y NUNCA en producción.
- **Resultado**: parte del summary de load/spike → Stage 9.

## Alternativas consideradas

- Job aparte de rate-limit bajo carga: descartado (la caja dice "sin job aparte", dentro de load y spike).

## ADR/RFC

- ADR: Rate-limit bajo carga legítima (caja Stage 8 SECURITY re-verificación).

## Agregador

- Registrado en `stage8-performance`/`stage8-complete` como job condicional con authorized skip.

## Veredicto

- **Bloqueante, CONDICIONAL**.
  """
