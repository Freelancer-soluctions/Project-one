import { helmetConfig } from './utils/helmet/helmet.config.js';
import cors from 'cors';
import express from 'express';
import corsOptions from './config/cors.js';
import routes from './routes/v1/index.js';
import cookieParser from 'cookie-parser';
import type { RequestHandler } from 'express';
import { errorHandler } from './middleware/index.js';
import { adminQueuesAuth } from './middleware/adminQueuesAuth.js';
import { sentry } from './config/sentry.js';
import { telemetry } from './config/telemetry.js';
import { csrfConditional } from './middleware/verifyCsrf.js';
import { register } from './metrics.js';
import { secretsClient } from './config/aws/secret-manager.client.js';
import { GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';
import { prisma } from './config/db.js';
import { readBuildVersion } from './utils/version/build-version.js';
import { createReadyHandler } from './utils/health/ready-handler.js';
const app = express();

// middleware (helmet PRIMERO: cabeceras de seguridad desde la primera respuesta)
app.use(helmetConfig);

// Permissions-Policy: helmet v8 no emite esta cabecera (la opción no existe en
// su API tipada ni en runtime). Se añade aquí para cerrar el hallazgo ZAP 10063
// (change `ci-zap-baseline`); política cerrada: ninguna feature sensible.
app.use((_req, res, next) => {
  res.setHeader(
    'Permissions-Policy',
    'camera=(), geolocation=(), microphone=()'
  );
  next();
});
app.use(
  express.urlencoded({ limit: '50mb', extended: true, parameterLimit: 50000 })
);

// Body parser para que el navegador pueda enviar reportes CSP
app.use(
  express.json({
    limit: '50mb',
    type: ['application/json', 'application/csp-report'],
  })
);

app.use(cookieParser());

app.use(cors(corsOptions));

// Telemetria HTTP/métricas/trazas (change `cd-stage11-observability-stack`):
// no-op sin `OTEL_EXPORTER_OTLP_ENDPOINT`; registra método/path/status/duración.
app.use(telemetry.middleware);

// Health check endpoint (para validación de preview/CI)
// Checks DB connectivity via Prisma; returns 200 if healthy, 503 if degraded
app.get('/health', async (req, res) => {
  const timeoutMs = 2000; // Allow cold DB connection (CI runner)

  let dbStatus = 'ok';

  try {
    // Race between Prisma query and timeout
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) =>
        setTimeout(
          () => reject(new Error('DB connectivity timeout')),
          timeoutMs
        )
      ),
    ]);
  } catch (error) {
    console.warn(
      'Health check: DB connectivity failed',
      error instanceof Error ? error.message : String(error)
    );
    dbStatus = 'degraded';
  }

  const statusCode = dbStatus === 'ok' ? 200 : 503;
  res.status(statusCode).json({
    status: dbStatus,
    timestamp: new Date().toISOString(),
  });
});

// Readiness (change `cd-stage6-deployment-smoke`): 200 solo si la DB responde
// y NO hay migraciones pendientes en `_prisma_migrations`; 503 en cualquier
// otro caso (DB caída, timeout de 1 s, tabla ausente). El body no expone
// detalles de DB. El healthCheck de ECS sigue en `/health` (liveness), para no
// reiniciar tasks durante un `migrate deploy`.
app.get(
  '/ready',
  createReadyHandler(
    () =>
      prisma.$queryRaw<
        Array<{ pending: number | bigint | string }>
      >`SELECT COUNT(*)::int AS pending FROM "_prisma_migrations" WHERE "finished_at" IS NULL AND "rolled_back_at" IS NULL`
  )
);

// Metadatos del build (change `ci-write-version-metadatos`): soporte identifica
// el commit desplegado sin acceso al registro. El archivo lo escribe
// scripts/write-version.mjs en el build; en dev (sin build) responde 404.
// Fuera de /api/v1 a propósito: sin auth ni CSRF, igual que /health.
app.get('/version', async (req, res) => {
  const version = await readBuildVersion();
  if (!version) {
    res.status(404).json({
      error: 'version.json no encontrado: build sin metadatos de versión',
    });
    return;
  }
  res.status(200).json(version);
});

// Test-only smoke route: exercises the app's secretsClient path (Secrets Manager)
// Only available when NODE_ENV=test or ENABLE_SMOKE_ROUTE=true (for preview CI)
if (
  process.env['NODE_ENV'] === 'test' ||
  process.env['ENABLE_SMOKE_ROUTE'] === 'true'
) {
  app.get('/_smoke/secrets', async (req, res) => {
    try {
      const secretName = (req.query['name'] as string) || 'preview-smoke-test';
      const command = new GetSecretValueCommand({ SecretId: secretName });
      const response = await secretsClient.send(command);
      res.status(200).json({
        success: true,
        secretName,
        value: response.SecretString,
      });
    } catch (error) {
      console.error(
        'Smoke secrets route error:',
        error instanceof Error ? error.message : String(error)
      );
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  });
  console.log('🔧 Test-only /_smoke/secrets route enabled');
}

// Endpoint para que Prometheus recolecte métricas del WebSocket
app.get('/metrics', async (req, res) => {
  try {
    res.set('Content-Type', register.contentType);
    res.end(await register.metrics());
  } catch {
    res.status(500).json({ error: 'Error al generar métricas' });
  }
});

// Bull Board (`/admin/queues`): el router se inyecta desde el bootstrap al
// inicializar el scheduler, pero DEBE quedar montado ANTES del 404/error
// handlers registrados en este archivo. Un `app.use('/admin/queues', ...)` en
// bin/index.ts se añadía después del catch-all y nunca se alcanzaba.
let adminQueuesRouter: RequestHandler | null = null;

export const setAdminQueuesRouter = (router: RequestHandler | null): void => {
  adminQueuesRouter = router;
};

app.use('/admin/queues', (req, res, next) => {
  if (!adminQueuesRouter) return next();
  return adminQueuesAuth(req, res, (error?: unknown) => {
    if (error) return next(error);
    return adminQueuesRouter!(req, res, next);
  });
});

app.use('/api', (req, res, next) => {
  if (req.path.startsWith('/v1/auth')) return next();
  next();
});

// Aplicar CSRF condicional a todas las rutas
// Routes
app.use('/api/v1', csrfConditional, routes);

// 404 explícito: sin este handler, `finalhandler` de Express responde con su
// CSP por defecto (`default-src 'none'`) y descarta las cabeceras de helmet,
// lo que dispara los hallazgos ZAP 10049/10055/10063 en rutas inexistentes.
// `Cache-Control: no-store` evita cachear respuestas de error (10049).
// 405 para métodos no declarados: si el path existe pero el método no, se
// devuelve 405 (Method Not Allowed) en lugar de 404, para que Schemathasis
// no reporte ST204 (Wrong response to undeclared method).
app.use((req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  // Verificar si el path existe con otro método (405 vs 404)
  const router = (
    app as {
      _router?: {
        stack?: Array<{
          route?: { path: string; methods: Record<string, boolean> };
        }>;
      };
    }
  )._router;
  const pathExists = router?.stack?.some((layer) => {
    if (layer.route) {
      const path = layer.route.path;
      const methods = Object.keys(layer.route.methods);
      return path === req.path && !methods.includes(req.method.toLowerCase());
    }
    return false;
  });
  if (pathExists) {
    res.status(405).json({
      success: false,
      statusCode: 405,
      code: 'METHOD_NOT_ALLOWED',
      message: 'Method Not Allowed',
    });
  } else {
    res.status(404).json({
      success: false,
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Not Found',
    });
  }
});

// Error tracking (change `cd-observability-sentry`): captura ANTES del handler
// existente. El middleware solo reporta cuando Sentry está inicializado (sin
// DSN es un pass-through) y delega con `next(error)`, así el handler de siempre
// sigue respondiendo igual.
app.use(sentry.errorMiddleware);

// Error handler
app.use(errorHandler);

export default app;
