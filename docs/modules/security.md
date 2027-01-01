# Módulo: Security (CSP Report) — Server-only

> Documentación técnica **actualizada** del módulo **Security**.
> arc42 / C4 / IEEE 1016 · Backend-only.
> Backend: `apps/server/src/modules/security/` (TypeScript). Client: **no existe** (`No aplica`).
> **Estado real**: endpoint operativo y mínimo. Última revisión: 2026-12-28.

---

## 1. Metadatos

| Campo            | Valor                                                                         |
| ---------------- | ----------------------------------------------------------------------------- |
| **Módulo**       | `security`                                                                    |
| **Estado real**  | Operativo (endpoint único de recepción de reportes CSP)                       |
| **Path Server**  | `apps/server/src/modules/security/` (`.ts`, solo `routes.ts` + `types.ts`)    |
| **Path Client**  | No aplica (módulo server-only)                                                |
| **Base URL API** | `/api/v1/security`                                                            |
| **Mounted at**   | `apps/server/src/routes/v1/index.ts:63` → `router.use('/security', security)` |

---

## 2. Introducción y Objetivos

Recibir **reportes automáticos de violaciones de Content-Security-Policy** enviados por los navegadores (`POST /security/csp-report`) y registrarlos en el logger estructurado para observabilidad de seguridad.

**Funcionalidades previstas:** ingestar reportes CSP (formatos Firefox/Safari `csp-report`, Chrome `cspReport` o body plano).
**Funcionalidades operativas hoy:** el endpoint único, vía `cspReportHandler(logger)`.

---

## 3. Contexto y Alcance

```
[Navegador] ──POST /api/v1/security/csp-report──▶ security ──▶ logger (Winston)
                                                      └──▶ Sentry (si aplica middleware global)
```

**In-Scope**: recepción y log de reportes CSP.
**Out-of-Scope**: autenticación (los navegadores no envían JWT en CSP reports), persistencia en BD, panel de visualización, bloqueo activo.

---

## 4. Restricciones

| ID   | Restricción                                                      |
| ---- | ---------------------------------------------------------------- |
| C-01 | Express 4 + TypeScript (migración completada 2026-11-13)         |
| C-02 | Endpoint público por diseño (el navegador no envía credenciales) |
| C-03 | Sin BD: no usa Prisma                                            |
| C-04 | Loguea vía Winston (`logger`)                                    |

---

## 5. Stack Tecnológico

Express (Router), middleware `cspReportHandler`, logger Winston, TypeScript.

---

## 6. Arquitectura del Módulo

```
apps/server/src/modules/security/
├── routes.ts   # router.post('/csp-report', cspReportHandler(logger))
└── types.ts    # CspViolationReport, CspReportBody (tipos wire)
```

No tiene `controller`, `service`, `dao`, `schemas` ni tests propios.

---

## 7. Building Blocks — Server

### Router (routes.ts)

| Método | Ruta          | Middlewares                | Handler                  |
| ------ | ------------- | -------------------------- | ------------------------ |
| POST   | `/csp-report` | `cspReportHandler(logger)` | (handler del middleware) |

Sin `verifyToken`, sin RBAC, sin Joi.

### Middleware (`middleware/cspReportHandler`)

Recibe el body del reporte CSP, lo normaliza y lo registra con `logger` (Winston) usando los tipos `CspViolationReport` / `CspReportBody` de `types.ts`.

### Tipos (types.ts)

- `CspViolationReport`: `violated-directive?`, `blocked-uri?`, `original-policy?`, `source-file?`, `line-number?`, `column-number?`, índice abierto.
- `CspReportBody`: envuelve `csp-report?` (Firefox/Safari), `cspReport?` (Chrome/proxies) o body plano.

---

## 8. Building Blocks — Client

**No aplica** (módulo server-only). Los reportes los emite el navegador por directiva CSP configurada por Helmet/headers.

---

## 9. Modelo de Datos

**No aplica** — sin modelos Prisma ni persistencia.

---

## 10. Contratos de API

### `POST /security/csp-report`

Body JSON o `application/csp-report` con el formato del navegador (`csp-report`, `cspReport` o documento plano). Sin auth ni CSRF.
`200`/`204` (aceptado) · `400` si el body no es reporte válido (según middleware) · errores inesperados → `errorHandler`.

---

## 11. Validación

**No aplica** validación Joi/Zod de negocio. El middleware tolera las variantes de envoltura del navegador (`types.ts`); no hay schema estricto de rechazo.

---

## 12. Seguridad

**Limpio (verificado):**

- Endpoint público sin acceso a datos ni mutaciones de negocio.
- Solo escribe logs estructurados.
- Helmet y Permissions-Policy se aplican globalmente antes de las rutas.

**Hallazgos:**

- **[LOW] A09** — Logging de contenido no confiable enviado por el cliente (body libre) sin límite de tamaño específico del endpoint; el `express.json({ limit: '50mb' })` global aplica. Fix: limitar tamaño y sanear campos loggeados.
- **[LOW] A04** — Endpoint público sin rate limit (vector de amplificación de logs). Fix: rate limiter específico.
- **[NIT] A05** — `report-to`/`report-uri` debe declararse en la cabecera CSP para que lleguen reportes reales.

---

## 13. Bugs y Deuda Técnica (estado real)

### CRITICAL / HIGH

Ninguno identificado.

### MEDIUM

Ninguno identificado.

### LOW / NIT

- **LOW** — Sin rate limit ni límite de tamaño específico para `POST /csp-report`.
- **LOW** — `types.ts` declara formas conocidas pero el handler no valida activamente el shape; acepta cualquier body.
- **NIT** — El middleware `cspReportHandler` vive fuera del módulo (`middleware/`), lo que dificulta ver el contrato completo desde `modules/security/`.
- **NIT** — Sin tests unitarios ni de integración del endpoint.

### Reglas de negocio (invariantes)

| #   | Regla                                                               | Cumple?                  |
| --- | ------------------------------------------------------------------- | ------------------------ |
| R1  | El endpoint no exige JWT (tráfico de navegador)                     | ✅                       |
| R2  | El reporte se registra en logs                                      | ✅ `logger`              |
| R3  | No expone datos de BD ni los modifica                               | ✅ sin DAO               |
| R4  | El endpoint debería ser tolerante a formas `csp-report`/`cspReport` | ✅ tipos + handler       |
| R5  | El endpoint debe defenderse de flooding                             | ❌ sin rate limit propio |

---

## 14. Cobertura y Tests

- **Server**: sin tests específicos en `apps/server/src/modules/security/` ni en `tests/`. Cobertura indirecta por tests globales de app/health si existen.
- **Client / E2E**: no aplica.

---

## 15. Seguridad y Permisos (detalle)

Sin RBAC: el endpoint es público por diseño (CSP reports del navegador). No tiene permisos en el catálogo `permissions`. La superficie de riesgo es entrada de texto no confiable hacia el logger y disponibilidad (sin rate limit).

---

## 16. Glosario

| Término                    | Definición                                                      |
| -------------------------- | --------------------------------------------------------------- |
| **CSP**                    | Content-Security-Policy: directiva del navegador contra XSS     |
| **CSP report**             | JSON enviado por el navegador ante una violación de la política |
| **cspReportHandler**       | Middleware que loggea el reporte CSP                            |
| **report-uri / report-to** | Directivas CSP que apuntan al endpoint de reportes              |

---

## 17. Apéndices

### Archivos (LOC)

```
SERVER: routes.ts (12), types.ts (28)
CLIENT: no aplica
```

### Middleware Stack (global, app.ts)

`helmet` → `permissions-policy` → `express.urlencoded` → `express.json({limit:'50mb'})` → `cookieParser` → `cors` → `telemetry` → `csrfConditional` en `/api/v1` → rutas → 404 → `sentry` → `errorHandler`. `POST /security/csp-report` queda bajo `/api/v1/security`; `verifyToken` no se aplica.

### Referencias

- `apps/server/src/middleware/cspReportHandler.ts` (implementación del handler)
- `apps/server/src/routes/v1/index.ts:63`
- `docs/security/SECURITY.md`
