variable "project_name" {
  description = "Prefijo de nombres de recursos."
  type        = string
}

variable "cidr_block" {
  description = "CIDR de la VPC."
  type        = string
  default     = "10.0.0.0/16"
}

variable "az_count" {
  description = "Número de AZs (subredes por capa)."
  type        = number
  default     = 2

  validation {
    condition     = var.az_count >= 2 && var.az_count <= 4
    error_message = "az_count debe estar entre 2 y 4."
  }
}

variable "enable_nat_gateway" {
  description = "NAT Gateway por AZ para egreso de las subredes privadas de app."
  type        = bool
  default     = true
}

variable "enable_flow_logs" {
  description = "VPC Flow Logs a CloudWatch (visibilidad de red)."
  type        = bool
  default     = true
}

variable "flow_logs_retention_days" {
  description = "Retención de los flow logs."
  type        = number
  default     = 30
}
