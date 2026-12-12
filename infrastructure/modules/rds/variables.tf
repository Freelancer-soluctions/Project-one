variable "project_name" {
  description = "Prefijo de nombres."
  type        = string
}

variable "environment" {
  description = "Entorno (staging/production)."
  type        = string
}

variable "private_data_subnet_ids" {
  description = "Subredes privadas de datos."
  type        = list(string)
}

variable "security_group_id" {
  description = "Security group de RDS."
  type        = string
}

variable "engine_version" {
  description = "Versión de PostgreSQL."
  type        = string
  default     = "16.4"
}

variable "instance_class" {
  description = "Clase de instancia."
  type        = string
  default     = "db.t3.micro"
}

variable "allocated_storage" {
  description = "Almacenamiento inicial (GiB)."
  type        = number
  default     = 20
}

variable "max_allocated_storage" {
  description = "Tope de autoscaling de storage (GiB)."
  type        = number
  default     = 100
}

variable "db_name" {
  description = "Nombre de la base."
  type        = string
  default     = "project_one"
}

variable "db_username" {
  description = "Usuario maestro."
  type        = string
  default     = "project_one"
}

variable "multi_az" {
  description = "Multi-AZ (prod)."
  type        = bool
  default     = false
}

variable "backup_retention_period" {
  description = "Días de backups automáticos."
  type        = number
  default     = 7
}

variable "enable_enhanced_monitoring" {
  description = "Enhanced Monitoring de RDS a CloudWatch (intervalo 60 s)."
  type        = bool
  default     = true
}

variable "enable_performance_insights" {
  description = "Performance Insights (clave gestionada por AWS en staging)."
  type        = bool
  default     = true
}

variable "deletion_protection" {
  description = "Protección contra destroy."
  type        = bool
  default     = true
}

variable "skip_final_snapshot" {
  description = "Omitir snapshot final al destruir (solo entornos efímeros)."
  type        = bool
  default     = false
}
