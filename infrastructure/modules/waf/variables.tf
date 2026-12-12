variable "project_name" {
  description = "Prefijo de nombres."
  type        = string
}

variable "environment" {
  description = "Entorno (staging/production)."
  type        = string
}

variable "rate_limit_per_5_minutes" {
  description = "Peticiones por IP permitidas en 5 minutos antes de bloquear."
  type        = number
  default     = 2000
}

variable "log_retention_days" {
  description = "Retención de los logs del WAF."
  type        = number
  default     = 365
}
