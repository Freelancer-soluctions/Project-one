import client from 'prom-client';

// ============================================================
// business-kpi-metrics.ts — ERP process-health KPI counters
// (Stage 11, change `ci-stage11-business-kpi-monitoring`)
// ============================================================
// Counters only, minimal labels to avoid cardinality explosion.
// No PII: labels are limited to module/type/role (never user id, email, etc.).
// Smoke-marked traffic excluded via traffic_marker label + PromQL filter.
// ============================================================

// Counter: orders created in the ERP
export const erpOrdersCreatedTotal = new client.Counter({
  name: 'erp_orders_created_total',
  help: 'Total de pedidos creados en el ERP',
  labelNames: ['module', 'traffic_marker'],
});

// Counter: inventory movements (entries/exits/adjustments)
export const erpInventoryMovementsTotal = new client.Counter({
  name: 'erp_inventory_movements_total',
  help: 'Total de movimientos de inventario en el ERP',
  labelNames: ['type', 'traffic_marker'],
});

// Gauge: active users by role (sampled, not cumulative)
export const erpUsersActiveTotal = new client.Gauge({
  name: 'erp_users_active_total',
  help: 'Usuarios activos por rol en el ERP',
  labelNames: ['role', 'traffic_marker'],
});

// Counter: application errors by module
export const erpErrorsTotal = new client.Counter({
  name: 'erp_errors_total',
  help: 'Total de errores de aplicacion en el ERP',
  labelNames: ['module', 'traffic_marker'],
});

// Registrar en el registry por defecto
export const register = client.register;
