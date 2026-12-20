variable "project_name" {
  description = "Prefijo de nombres."
  type        = string
}

variable "environment" {
  description = "Entorno (staging/production)."
  type        = string
}

variable "aws_region" {
  description = "Región de AWS (destino de los logs)."
  type        = string
}

variable "image" {
  description = "Imagen inicial del repo ECR (los deploys posteriores la sobrescriben)."
  type        = string
}

variable "cpu" {
  description = "CPU units de la task (256 = 0.25 vCPU)."
  type        = number
  default     = 512
}

variable "memory" {
  description = "Memoria MiB de la task."
  type        = number
  default     = 1024
}

variable "desired_count" {
  description = "Tasks deseadas (>=2 para que el reemplazo de ECS no pierda capacidad; change cd-stage11-auto-remediation-ecs)."
  type        = number
  default     = 2
}

variable "private_subnet_ids" {
  description = "Subredes privadas de app."
  type        = list(string)
}

variable "security_group_ids" {
  description = "Security groups de las tasks."
  type        = list(string)
}

variable "target_group_arn" {
  description = "Target group del ALB."
  type        = string
}

variable "app_port" {
  description = "Puerto del contenedor."
  type        = number
  default     = 3000
}

variable "container_environment" {
  description = "Variables de entorno NO secretas del contenedor."
  type        = map(string)
  default     = {}
}

variable "container_secrets" {
  description = "Mapa NOMBRE => ARN de Secrets Manager inyectado por el execution role."
  type        = map(string)
  default     = {}
}

variable "app_secret_arns" {
  description = "ARNs que la app lee en runtime con el task role."
  type        = list(string)
  default     = []
}

variable "log_retention_days" {
  description = "Retención de logs de la app."
  type        = number
  default     = 30
}

variable "enable_execute_command" {
  description = "Habilita ECS Exec (debug). En staging, off por defecto."
  type        = bool
  default     = false
}
