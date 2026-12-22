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
  description = "VPC donde viven Prometheus, Grafana y OTel collector."
  type        = string
}

variable "private_subnet_ids" {
  description = "Subredes privadas para las tasks y los mount targets de EFS."
  type        = list(string)
}

variable "ecs_cluster_name" {
  description = "Cluster ECS existente donde se registran los servicios de observabilidad."
  type        = string
}

variable "app_security_group_id" {
  description = "Security group de las tasks de la app (scrape de /metrics y envio OTLP)."
  type        = string
}

variable "app_port" {
  description = "Puerto de la app para el scrape de Prometheus."
  type        = number
  default     = 3000
}

variable "prometheus_image" {
  description = "Imagen de Prometheus (fijar version)."
  type        = string
  default     = "prom/prometheus:v2.55.1"
}

variable "grafana_image" {
  description = "Imagen de Grafana (fijar version)."
  type        = string
  default     = "grafana/grafana:11.3.0"
}

variable "otel_collector_image" {
  description = "Imagen de OpenTelemetry Collector (fijar version)."
  type        = string
  default     = "otel/opentelemetry-collector-contrib:0.111.0"
}

variable "prometheus_retention_time" {
  description = "Retencion temporal de Prometheus (debe cubrir la ventana SLO de 30d)."
  type        = string
  default     = "30d"

  validation {
    condition     = can(regex("^([3-9][0-9]|[1-9][0-9]{2,})d$", var.prometheus_retention_time))
    error_message = "prometheus_retention_time debe ser >= 30d (p. ej. 30d)."
  }
}

variable "prometheus_retention_size_percent" {
  description = "Porcentaje del disco reservado a TSDB como safety net (rango 80-85)."
  type        = number
  default     = 80

  validation {
    condition     = var.prometheus_retention_size_percent >= 80 && var.prometheus_retention_size_percent <= 85
    error_message = "prometheus_retention_size_percent debe estar entre 80 y 85."
  }
}

variable "tsdb_size_gb" {
  description = "Tamano asignado a TSDB en GB (base para retention.size)."
  type        = number
  default     = 20

  validation {
    condition     = var.tsdb_size_gb > 0
    error_message = "tsdb_size_gb debe ser > 0."
  }
}

variable "enable_retention_flags" {
  description = "Si es false, retira los flags de retencion (rollback a los defaults de Prometheus)."
  type        = bool
  default     = true
}

variable "log_retention_days" {
  description = "Retencion de logs de observabilidad en CloudWatch."
  type        = number
  default     = 30
}
