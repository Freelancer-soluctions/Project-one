variable "project_name" {
  description = "Prefijo de nombres."
  type        = string
}

variable "environment" {
  description = "Entorno (staging/production)."
  type        = string
}

variable "topic_name" {
  description = "Nombre del topic SNS de alertas de incident response (unico destino de CloudWatch, ADR-002)."
  type        = string
}

variable "oncall_protocol" {
  description = "Protocolo de la suscripcion on-call (email o https)."
  type        = string
  default     = "email"

  validation {
    condition     = contains(["email", "https"], var.oncall_protocol)
    error_message = "oncall_protocol debe ser email o https."
  }
}

variable "oncall_endpoint" {
  description = "Endpoint de la suscripcion on-call (email de JSM/PagerDuty o URL HTTPS). Vacio = topic sin suscripcion (pendiente de provisionar)."
  type        = string
  default     = ""
  sensitive   = true
}
