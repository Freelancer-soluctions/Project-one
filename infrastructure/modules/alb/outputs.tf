output "alb_arn" {
  value = aws_lb.this.arn
}

output "dns_name" {
  value = aws_lb.this.dns_name
}

output "zone_id" {
  value = aws_lb.this.zone_id
}

output "target_group_arn" {
  value = aws_lb_target_group.api.arn
}

output "load_balancer_name" {
  description = "Nombre del ALB (dimension LoadBalancer en CloudWatch)."
  value       = aws_lb.this.name
}

output "target_group_name" {
  description = "Nombre del target group (dimension TargetGroup en CloudWatch)."
  value       = aws_lb_target_group.api.name
}
