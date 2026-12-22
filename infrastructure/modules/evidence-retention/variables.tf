variable "project_name" {
  description = "Prefijo de nombres."
  type        = string
}

variable "environment" {
  description = "Entorno (staging/production)."
  type        = string
}

variable "class_b_bucket_name" {
  description = "Nombre del bucket S3 de archivo clase B (evidencia de release)."
  type        = string
}

variable "class_c_bucket_name" {
  description = "Nombre del bucket S3 Object Lock clase C (compliance/auditoria)."
  type        = string
}

variable "object_lock_mode" {
  description = "Modo de Object Lock para clase C (GOVERNANCE o COMPLIANCE; decision en config/evidence-retention.json)."
  type        = string
  default     = "GOVERNANCE"

  validation {
    condition     = contains(["GOVERNANCE", "COMPLIANCE"], var.object_lock_mode)
    error_message = "object_lock_mode debe ser GOVERNANCE o COMPLIANCE."
  }
}

variable "class_c_retention_days" {
  description = "Retencion por defecto de clase C en dias (2555 = 7 anos)."
  type        = number
  default     = 2555

  validation {
    condition     = var.class_c_retention_days >= 365
    error_message = "class_c_retention_days debe ser >= 365."
  }
}

variable "class_b_archive_retention_days" {
  description = "Retencion del archivo clase B en dias antes de lifecycle expire (365 = 1 ano)."
  type        = number
  default     = 365

  validation {
    condition     = var.class_b_archive_retention_days >= 90
    error_message = "class_b_archive_retention_days debe ser >= 90."
  }
}
