variable "project_name" {
  description = "Prefijo de nombres."
  type        = string
}

variable "environment" {
  description = "Entorno (staging/production)."
  type        = string
}

variable "aws_region" {
  description = "Region de AWS."
  type        = string
  default     = "us-east-1"
}

variable "vpc_id" {
  description = "VPC donde viven el ALB, las tasks y EFS."
  type        = string
}

variable "public_subnet_ids" {
  description = "Subredes publicas del ALB de la status page."
  type        = list(string)
}

variable "private_subnet_ids" {
  description = "Subredes privadas de las tasks y mount targets de EFS."
  type        = list(string)
}

variable "ecs_cluster_name" {
  description = "Cluster ECS existente para el servicio de la status page."
  type        = string
}

variable "image" {
  description = "Imagen de Uptime Kuma (fijar version; nunca :latest)."
  type        = string
  default     = "louislam/uptime-kuma:1.23.16"

  validation {
    condition     = !endswith(var.image, ":latest")
    error_message = "image debe fijar una version explicita (no :latest)."
  }
}

variable "port" {
  description = "Puerto de Uptime Kuma en el contenedor."
  type        = number
  default     = 3001
}

variable "health_check_path" {
  description = "Path de health check del ALB."
  type        = string
  default     = "/"
}

variable "certificate_arn" {
  description = "ACM certificate para HTTPS. null = solo HTTP (staging sin dominio)."
  type        = string
  default     = null
}

variable "waf_acl_arn" {
  description = "WAFv2 web ACL regional opcional para el ALB."
  type        = string
  default     = null
}

variable "access_logs_bucket" {
  description = "Bucket S3 para access logs del ALB. null = deshabilitado."
  type        = string
  default     = null
}

variable "enable_deletion_protection" {
  description = "Proteccion contra destroy del ALB."
  type        = bool
  default     = false
}

variable "log_retention_days" {
  description = "Retencion de logs de la status page en CloudWatch."
  type        = number
  default     = 30
}
