variable "aws_region" {
  description = "Región de AWS."
  type        = string
  default     = "us-east-1"
}

variable "project_name" {
  description = "Prefijo de nombres."
  type        = string
  default     = "project-one"
}

variable "environment" {
  description = "Entorno del stack."
  type        = string
  default     = "staging"

  validation {
    condition     = var.environment == "staging"
    error_message = "Este directorio solo despliega staging; producción es Stage 10."
  }
}

variable "vpc_cidr" {
  description = "CIDR de la VPC."
  type        = string
  default     = "10.0.0.0/16"
}

variable "az_count" {
  description = "AZs usadas."
  type        = number
  default     = 2
}

variable "app_port" {
  description = "Puerto del contenedor del server."
  type        = number
  default     = 3000
}

variable "ecs_desired_count" {
  description = "Tasks deseadas. 0 en el primer apply: el pipeline de deploy las levanta."
  type        = number
  default     = 0
}

variable "container_environment" {
  description = "Variables no secretas del contenedor (sin credenciales)."
  type        = map(string)
  default = {
    NODE_ENV = "staging"
    PORT     = "3000"
  }
}

variable "db_instance_class" {
  description = "Clase de la instancia RDS."
  type        = string
  default     = "db.t3.micro"
}

variable "db_multi_az" {
  description = "Multi-AZ (staging: false por coste)."
  type        = bool
  default     = false
}

variable "db_backup_retention_days" {
  description = "Días de backup de RDS."
  type        = number
  default     = 7
}

variable "enable_deletion_protection" {
  description = "Protección contra destroy de ALB/RDS. false solo en staging."
  type        = bool
  default     = true
}

variable "access_logs_bucket" {
  description = "Bucket S3 de access logs del ALB. null = deshabilitado."
  type        = string
  default     = null
}

variable "domain_name" {
  description = "Dominio del stack. null = sin ACM ni HTTPS (staging pre-DNS)."
  type        = string
  default     = null
}

variable "subject_alternative_names" {
  description = "SANs del certificado."
  type        = list(string)
  default     = []
}

variable "route53_zone_id" {
  description = "Hosted zone propia. null = DNS compartido (solo se emiten los registros de validación)."
  type        = string
  default     = null
}

variable "github_owner" {
  description = "Owner del repo de GitHub (para el trust OIDC)."
  type        = string
}

variable "github_repo" {
  description = "Nombre del repo de GitHub."
  type        = string
  default     = "Project-one"
}

variable "state_bucket" {
  description = "Bucket del state (debe coincidir con backend.tf)."
  type        = string
  default     = "project-one-terraform-state"
}

variable "lock_table" {
  description = "Tabla DynamoDB de locks (debe coincidir con backend.tf)."
  type        = string
  default     = "project-one-terraform-locks"
}

variable "terraform_apply_policy_arns" {
  description = "Políticas gestionadas acotadas que usa el rol de terraform apply."
  type        = list(string)
  default     = []
}
