output "endpoint" {
  description = "Host:puerto de conexión."
  value       = aws_db_instance.this.endpoint
}

output "address" {
  description = "Host de la instancia."
  value       = aws_db_instance.this.address
}

output "port" {
  description = "Puerto PostgreSQL."
  value       = aws_db_instance.this.port
}

output "db_name" {
  description = "Nombre de la base."
  value       = aws_db_instance.this.db_name
}

output "master_user_secret_arn" {
  description = "ARN del secreto gestionado por RDS (usuario/password)."
  value       = aws_db_instance.this.master_user_secret[0].secret_arn
}

output "instance_id" {
  description = "ID de la instancia RDS (dimension DBInstanceIdentifier en CloudWatch)."
  value       = aws_db_instance.this.id
}
