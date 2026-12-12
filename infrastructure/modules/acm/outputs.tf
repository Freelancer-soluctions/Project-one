output "certificate_arn" {
  description = "ARN del certificado (validado si el stack gestiona el DNS)."
  value       = try(aws_acm_certificate_validation.this[0].certificate_arn, aws_acm_certificate.this.arn)
}

output "domain_validation_options" {
  description = "Registros DNS de validación (para un stack DNS compartido)."
  value       = aws_acm_certificate.this.domain_validation_options
}
