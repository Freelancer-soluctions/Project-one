output "prometheus_service_name" {
  description = "Nombre del servicio ECS de Prometheus."
  value       = aws_ecs_service.prometheus.name
}

output "grafana_service_name" {
  description = "Nombre del servicio ECS de Grafana."
  value       = aws_ecs_service.grafana.name
}

output "otel_collector_service_name" {
  description = "Nombre del servicio ECS del OTel collector."
  value       = aws_ecs_service.otel_collector.name
}

output "efs_file_system_id" {
  description = "EFS de la TSDB de Prometheus."
  value       = aws_efs_file_system.tsdb.id
}

output "security_group_id" {
  description = "Security group de observabilidad."
  value       = aws_security_group.observability.id
}

output "prometheus_retention_time" {
  description = "Retencion temporal efectiva de Prometheus."
  value       = var.prometheus_retention_time
}

output "prometheus_retention_size_bytes" {
  description = "retention.size en bytes (porcentaje del disco asignado a TSDB)."
  value       = local.prometheus_retention_size_bytes
}
