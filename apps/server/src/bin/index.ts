import { createServer } from 'http';
import app from '../app.js';
import { swaggerDocs as V1SwaggerDocs } from '../docs/swagger.js';
import dotenv from '../config/dotenv.js';
import { initFeatureFlagsFromEnv } from '../config/feature-flags.js';
import { sentry } from '../config/sentry.js';
import { initTelemetryFromEnv } from '../config/telemetry.js';
import { initializeSseBridges, shutdownSse } from '../sse/index.js';
import {
  createBullBoardRouter,
  initializeReminderScheduler,
  shutdownReminderScheduler,
} from '../scheduler/index.js';
import { verifyToken, checkRoleAuth } from '../middleware/index.js';
import { ROLESCODES } from '../utils/constants/enums.js';

async function bootstrap() {
  // Telemetria (change `cd-stage11-observability-stack`): sin
  // `OTEL_EXPORTER_OTLP_ENDPOINT` es no-op; nunca lanza ni bloquea el boot.
  initTelemetryFromEnv();

  // Error tracking (change `cd-observability-sentry`): no-op sin `SENTRY_DSN`
  // (tests y dev sin red); un init fallido se loguea y el boot continúa. El
  // `release` lo inyecta el deploy con el SHA (`SENTRY_RELEASE`).
  sentry.init({
    dsn: process.env['SENTRY_DSN'],
    environment: process.env['NODE_ENV'],
    release: process.env['SENTRY_RELEASE'],
    tracesSampleRate: process.env['SENTRY_TRACES_SAMPLE_RATE'],
  });

  const PORT = dotenv('PORT') || 3000;

  // Feature flags (changes `cd-stage6-feature-flags-init` y
  // `cd-stage11-feature-flag-kill-switch`): fail-closed y no bloqueante. Con
  // `FEATURE_FLAG_PROVIDER` usa proveedor live con polling (kill-switch sin
  // redeploy); sin esa variable usa el snapshot `FEATURE_FLAGS`. Ante caída o
  // timeout aplica fail-closed por defecto (o la política por flag declarada
  // para flags críticos). Nunca lanza. Ver docs/ci-cd/stage11-feature-flag-kill-switch.md.
  const featureFlags = await initFeatureFlagsFromEnv();
  app.set('featureFlags', featureFlags);

  // Crear el HTTP server para Express (SSE viaja sobre HTTP, sin upgrade WS)
  const httpServer = createServer(app);

  // Puente notificationBus → SSE (y Redis opcional si REDIS_URL está definido)
  await initializeSseBridges();

  // Scheduler de recordatorios (BullMQ; no-op si REDIS_URL no está definido)
  const reminderScheduler = await initializeReminderScheduler();
  if (reminderScheduler) {
    app.use(
      '/admin/queues',
      verifyToken,
      checkRoleAuth({ allowedRoles: [ROLESCODES.ADMIN] }),
      createBullBoardRouter(reminderScheduler.queue)
    );
  }

  // Iniciar HTTP server
  httpServer.listen(PORT, () => {
    console.log('listening on port ' + PORT);
    V1SwaggerDocs(app, PORT);
  });

  // Configuración de timeouts
  httpServer.keepAliveTimeout = 60 * 1000 + 1000;
  httpServer.headersTimeout = 60 * 1000 + 2000;

  // Graceful shutdown unificado
  const shutdown = async (b: string): Promise<void> => {
    console.log('🛑 Recibida señal ' + b + '. Cerrando...');
    await shutdownReminderScheduler();
    await shutdownSse();
    httpServer.close(() => {
      console.log('🛑 Servidor cerrado.');
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('Error during bootstrap:', err);
  process.exit(1);
});
