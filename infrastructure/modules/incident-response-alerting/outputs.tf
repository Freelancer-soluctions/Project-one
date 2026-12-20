output "topic_arn" {
  description = "ARN del topic SNS de alertas (usar en alarm_actions de CloudWatch)."
  value       = aws_sns_topic.alerts.arn
}

output "topic_name" {
  description = "Nombre del topic SNS de alertas."
  value       = aws_sns_topic.alerts.name
}

output "alarm_actions" {
  description = "Lista lista para alarm_actions de las alarmas CloudWatch (ADR-002)."
  value       = [aws_sns_topic.alerts.arn]
}

output "subscription_arn" {
  description = "ARN de la suscripcion on-call (null si aun no hay endpoint configurado)."
  value       = try(aws_sns_topic_subscription.oncall[0].arn, null)
}
