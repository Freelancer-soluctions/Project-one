variable "project_name" {
  description = "Prefijo de nombres."
  type        = string
}

variable "github_owner" {
  description = "Owner del repositorio (org o usuario)."
  type        = string
}

variable "github_repo" {
  description = "Nombre del repositorio."
  type        = string
}

variable "allowed_refs" {
  description = "Refs git autorizadas a asumir los roles (p. ej. refs/heads/main)."
  type        = list(string)
  default     = ["refs/heads/main"]
}

variable "environment_name" {
  description = "GitHub Environment adicional autorizado (staging/production). null = solo refs."
  type        = string
  default     = null
}

variable "ecr_repository_arn" {
  description = "ARN del repo ECR del server."
  type        = string
}

variable "ecs_cluster_arn" {
  description = "ARN del cluster ECS."
  type        = string
}

variable "ecs_service_arn" {
  description = "ARN del service ECS."
  type        = string
}

variable "task_role_arns" {
  description = "Roles de task/execution que el deploy puede pasar a ECS."
  type        = list(string)
}

variable "state_bucket" {
  description = "Bucket del state remoto."
  type        = string
}

variable "lock_table" {
  description = "Tabla DynamoDB de locks."
  type        = string
}

variable "terraform_apply_policy_arns" {
  description = "Políticas gestionadas acotadas que puede usar el rol de terraform apply."
  type        = list(string)
  default     = []
}
