variable "project_name" {
  description = "Prefijo de nombres de recursos."
  type        = string
}

variable "vpc_id" {
  description = "VPC donde viven los security groups."
  type        = string
}

variable "app_port" {
  description = "Puerto del contenedor del server."
  type        = number
  default     = 3000
}
