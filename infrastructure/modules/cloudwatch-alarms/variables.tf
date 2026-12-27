variable "project_name" {
  description = "Nombre del proyecto (prefijo de recursos)."
  type        = string
}

variable "environment" {
  description = "Nombre del entorno (staging/production)."
  type        = string
}

variable "alarm_actions" {
  description = "Lista de ARNs SNS para alarm_actions (ADR-002)."
  type        = list(string)
}

variable "alb_load_balancer" {
  description = "Nombre del ALB (dimension LoadBalancer: app/<name>/<id>)."
  type        = string
}

variable "alb_target_group" {
  description = "Nombre del target group (dimension TargetGroup)."
  type        = string
}

variable "rds_instance_id" {
  description = "ID de la instancia RDS (dimension DBInstanceIdentifier)."
  type        = string
}

variable "rds_free_storage_threshold_bytes" {
  description = "Umbral de FreeStorageSpace en bytes (20% del almacenamiento asignado)."
  type        = number
}

variable "rds_max_connections" {
  description = "Maximo de conexiones de la instancia RDS (80% se usa como umbral)."
  type        = number
}