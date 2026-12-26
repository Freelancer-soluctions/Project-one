output "alarm_arns" {
  description = "ARNs de las 10 alarmas provisionadas."
  value = [
    aws_cloudwatch_metric_alarm.alb_healthy_hosts.arn,
    aws_cloudwatch_metric_alarm.alb_unhealthy_hosts.arn,
    aws_cloudwatch_metric_alarm.alb_target_response_time.arn,
    aws_cloudwatch_metric_alarm.alb_5xx.arn,
    aws_cloudwatch_metric_alarm.alb_request_count.arn,
    aws_cloudwatch_metric_alarm.rds_cpu.arn,
    aws_cloudwatch_metric_alarm.rds_free_storage.arn,
    aws_cloudwatch_metric_alarm.rds_connections.arn,
    aws_cloudwatch_metric_alarm.rds_read_latency.arn,
    aws_cloudwatch_metric_alarm.rds_write_latency.arn,
  ]
}

output "alarm_count" {
  description = "Total de alarmas (debe ser <= 10 para free tier)."
  value       = 10
}