output "class_b_bucket_name" {
  description = "Bucket de archivo clase B."
  value       = aws_s3_bucket.class_b.bucket
}

output "class_b_bucket_arn" {
  description = "ARN del bucket de archivo clase B."
  value       = aws_s3_bucket.class_b.arn
}

output "class_c_bucket_name" {
  description = "Bucket S3 Object Lock clase C."
  value       = aws_s3_bucket.class_c.bucket
}

output "class_c_bucket_arn" {
  description = "ARN del bucket S3 Object Lock clase C."
  value       = aws_s3_bucket.class_c.arn
}

output "object_lock_mode" {
  description = "Modo de Object Lock configurado para clase C."
  value       = var.object_lock_mode
}

output "class_c_retention_days" {
  description = "Retencion por defecto de clase C en dias."
  value       = var.class_c_retention_days
}
