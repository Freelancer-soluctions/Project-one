output "status_page_url" {
  description = "URL publica de la status page (HTTP o HTTPS segun certificado)."
  value       = "${local.url_scheme}://${aws_lb.this.dns_name}"
}

output "alb_dns_name" {
  description = "DNS del ALB de la status page."
  value       = aws_lb.this.dns_name
}

output "service_name" {
  description = "Nombre del servicio ECS de Uptime Kuma."
  value       = aws_ecs_service.status_page.name
}

output "efs_file_system_id" {
  description = "EFS de datos de Uptime Kuma."
  value       = aws_efs_file_system.data.id
}

output "security_group_id" {
  description = "Security group de las tasks de la status page."
  value       = aws_security_group.tasks.id
}

output "target_group_arn" {
  description = "Target group del ALB hacia Uptime Kuma."
  value       = aws_lb_target_group.status_page.arn
}
