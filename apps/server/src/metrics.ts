import client from 'prom-client';

// ============================================================
// metrics.ts — Métricas Prometheus (HTTP + SSE)
// ============================================================
// Usamos prom-client para exponer métricas en formato Prometheus.
// Grafana puede consumir estas métricas desde el endpoint /metrics.
// ============================================================

// Recolectar métricas por defecto del runtime (CPU, memoria, GC, etc.)
client.collectDefaultMetrics();

// --- Métricas SSE (notificaciones server → client) ---

// Gauge: conexiones SSE activas
export const sseActiveConnections = new client.Gauge({
  name: 'sse_active_connections',
  help: 'Número de conexiones SSE activas',
});

// Counter: total de conexiones SSE establecidas
export const sseConnectionsTotal = new client.Counter({
  name: 'sse_connections_total',
  help: 'Total de conexiones SSE establecidas',
});

// Counter: conexiones SSE abiertas (alias delta spec)
export const sseConnectionsOpenedTotal = new client.Counter({
  name: 'sse_connections_opened_total',
  help: 'Total de conexiones SSE abiertas exitosamente',
});

// Counter: conexiones SSE cerradas por motivo
export const sseConnectionsClosedTotal = new client.Counter({
  name: 'sse_connections_closed_total',
  help: 'Total de conexiones SSE cerradas',
  labelNames: ['close_reason'],
});

// Gauge: conexiones SSE activas por usuario
export const sseConnectionsPerUser = new client.Gauge({
  name: 'sse_connections_per_user',
  help: 'Conexiones SSE activas por usuario',
  labelNames: ['userId'],
});

// Counter: mensajes Redis publicados
export const sseRedisPublishedTotal = new client.Counter({
  name: 'sse_redis_published_total',
  help: 'Total de mensajes publicados a Redis Pub/Sub',
  labelNames: ['event_type'],
});

// Counter: mensajes Redis recibidos
export const sseRedisReceivedTotal = new client.Counter({
  name: 'sse_redis_received_total',
  help: 'Total de mensajes recibidos de Redis Pub/Sub',
  labelNames: ['event_type'],
});

// Counter: total de eventos SSE entregados
export const sseEventsDeliveredTotal = new client.Counter({
  name: 'sse_events_delivered_total',
  help: 'Total de eventos SSE entregados',
  labelNames: ['event_type'],
});

// Counter: errores SSE por tipo (auth, validation, server, overflow)
export const sseDeliveryErrorsTotal = new client.Counter({
  name: 'sse_delivery_errors_total',
  help: 'Total de errores SSE',
  labelNames: ['error_type'],
});

// Counter: reconexiones SSE de clientes
export const sseReconnectionsTotal = new client.Counter({
  name: 'sse_reconnections_total',
  help: 'Total de reconexiones SSE de clientes',
});

// Métricas HTTP para Prometheus/alertas (change `cd-stage11-observability-stack`).
// Labels acotados (method/status_code) para evitar alta cardinalidad.
export const httpRequestDurationMs = new client.Histogram({
  name: 'http_request_duration_ms',
  help: 'Duración de requests HTTP en milisegundos',
  labelNames: ['method', 'status_code', 'traffic_marker'],
  buckets: [5, 10, 25, 50, 100, 250, 500, 1000, 2500],
});

export const httpRequestsTotal = new client.Counter({
  name: 'http_requests_total',
  help: 'Total de requests HTTP procesados',
  labelNames: ['method', 'status_code', 'traffic_marker'],
});

// Registrar todas las métricas en el registry por defecto
export const register = client.register;
