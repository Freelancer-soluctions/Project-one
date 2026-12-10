import request from 'supertest';
import { describe, it, expect } from 'vitest';
import app from '../../src/app.js';

/**
 * Por qué vive en `tests/smoke` y no como `*.unit.test`: la suite unit corre con
 * `--coverage` y un piso global que sube por ratchet (`coverage:ratchet`). Importar
 * `src/app.ts` carga el árbol completo de rutas y módulos, así que el denominador
 * de cobertura salta de ~144 a todos los ficheros alcanzables y las métricas caen
 * de ~61% a ~41% de líneas: el test pasaba y el gate de cobertura fallaba por un
 * artefacto de medición, no por una regresión. Aquí se mide el comportamiento del
 * app real sin arrastrar ese denominador. `createRequest()` no se usa a propósito:
 * en modo remoto (`BASE_URL` absoluto) apuntaría a otro build, y la aserción es
 * sobre el wiring de ESTE `app.ts`.
 */

/**
 * Regresión de cabeceras de seguridad (change `server-restore-helmet-middleware`).
 *
 * La Fase 2 de la migración TS (`bf3cf1f2`) perdió el `app.use(helmetConfig)`
 * al convertir `app.js` → `app.ts`: el server servía sin CSP, sin ocultar
 * `X-Powered-By` y con las cabeceras OWASP A05 ausentes. Estos tests lo
 * capturan: comentar el `app.use(helmetConfig)` los pone en rojo.
 *
 * Ruta usada: POST /api/v1/security/csp-report (204 No Content, sin DB ni auth) — el 404 de una
 * ruta inexistente NO es válido para estas aserciones: `finalhandler` de Express
 * SOBREESCRIBE el CSP con su default `default-src 'none'` en respuestas de error.
 */
describe('Security headers (helmet restaurado)', () => {
  it('responde 204 al reporte CSP (ruta exenta de CSRF)', async () => {
    // B2: sin la exención en `csrfExcludedRoutes` (verifyCsrf.ts) el middleware
    // CSRF devolvía 403 a este POST y `cspReportHandler` nunca corría — las
    // aserciones de cabeceras pasaban igual porque helmet corre ANTES del CSRF.
    // El handler SIEMPRE responde 204 No Content (csp-report-handle.ts), también
    // con un body de reporte válido.
    const res = await request(app)
      .post('/api/v1/security/csp-report')
      .type('json')
      .send({ 'csp-report': { 'document-uri': 'https://x.test/' } });
    expect(res.status).toBe(204);
  });

  it('no expone X-Powered-By', async () => {
    const res = await request(app)
      .post('/api/v1/security/csp-report')
      .type('json')
      .send({ 'csp-report': { 'document-uri': 'https://x.test/' } });
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('emite Content-Security-Policy con default-src self y frame-ancestors none', async () => {
    const res = await request(app)
      .post('/api/v1/security/csp-report')
      .type('json')
      .send({ 'csp-report': { 'document-uri': 'https://x.test/' } });
    const csp = res.headers['content-security-policy'];
    expect(csp).toBeDefined();
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it('emite X-Content-Type-Options: nosniff', async () => {
    const res = await request(app)
      .post('/api/v1/security/csp-report')
      .type('json')
      .send({ 'csp-report': { 'document-uri': 'https://x.test/' } });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('emite X-Frame-Options: DENY', async () => {
    const res = await request(app)
      .post('/api/v1/security/csp-report')
      .type('json')
      .send({ 'csp-report': { 'document-uri': 'https://x.test/' } });
    expect(res.headers['x-frame-options']).toBe('DENY');
  });

  it('emite Referrer-Policy: strict-origin-when-cross-origin', async () => {
    const res = await request(app)
      .post('/api/v1/security/csp-report')
      .type('json')
      .send({ 'csp-report': { 'document-uri': 'https://x.test/' } });
    expect(res.headers['referrer-policy']).toBe(
      'strict-origin-when-cross-origin'
    );
  });

  // Hallazgos ZAP del gate `ci-zap-baseline`: el 404 explícito conserva las
  // cabeceras de helmet, añade Permissions-Policy y no es cacheable.
  it('el 404 conserva cabeceras de seguridad y no es cacheable', async () => {
    const res = await request(app).get('/ruta-que-no-existe');
    expect(res.status).toBe(404);
    expect(res.headers['permissions-policy']).toContain('camera=()');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['content-security-policy']).toContain(
      "default-src 'self'"
    );
    expect(res.headers['content-security-policy']).not.toBe(
      "default-src 'none'"
    );
  });
});
