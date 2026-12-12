variable "project_name" {
  description = "Prefijo de nombres."
  type        = string
}

variable "environment" {
  description = "Entorno (staging/production)."
  type        = string
}

variable "vpc_id" {
  description = "VPC del target group."
  type        = string
}

variable "public_subnet_ids" {
  description = "Subredes públicas del ALB."
  type        = list(string)
}

variable "security_group_id" {
  description = "Security group del ALB."
  type        = string
}

variable "app_port" {
  description = "Puerto del contenedor."
  type        = number
  default     = 3000
}

variable "health_check_path" {
  description = "Path del health check."
  type        = string
  default     = "/health"
}

variable "idle_timeout" {
  description = "Idle timeout del ALB en segundos (>=65 por Socket.IO)."
  type        = number
  default     = 65

  validation {
    condition     = var.idle_timeout >= 65
    error_message = "idle_timeout debe ser >= 65 (keepAliveTimeout del server = 60 s)."
  }
}

variable "certificate_arn" {
  description = "ACM certificate para el listener 443. null = solo HTTP."
  type        = string
  default     = null
}

variable "waf_acl_arn" {
  description = "WAFv2 web ACL regional a asociar. null = sin WAF."
  type        = string
  default     = null
}

variable "access_logs_bucket" {
  description = "Bucket S3 para access logs. null = deshabilitado."
  type        = string
  default     = null
}

variable "enable_deletion_protection" {
  description = "Protección contra destroy del ALB."
  type        = bool
  default     = false
}
