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
  description = "Tasks deseadas (>=2 en staging: el reemplazo de ECS mantiene capacidad; el pipeline de deploy usa --desired-count 2)."
  type        = number
  default     = 2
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

variable "evidence_class_b_bucket_name" {
  description = "Bucket S3 de archivo clase B (evidencia de release; lifecycle expire 365 d)."
  type        = string
  default     = "project-one-staging-evidence-class-b"
}

variable "evidence_class_c_bucket_name" {
  description = "Bucket S3 Object Lock clase C (compliance/auditoria; change cd-stage11-evidence-retention)."
  type        = string
  default     = "project-one-staging-evidence-class-c"
}

variable "evidence_object_lock_mode" {
  description = "Modo Object Lock clase C (GOVERNANCE por defecto; COMPLIANCE si auditor/cliente lo exige)."
  type        = string
  default     = "GOVERNANCE"

  validation {
    condition     = contains(["GOVERNANCE", "COMPLIANCE"], var.evidence_object_lock_mode)
    error_message = "evidence_object_lock_mode debe ser GOVERNANCE o COMPLIANCE."
  }
}

variable "evidence_class_c_retention_days" {
  description = "Retencion clase C en dias (2555 = 7 anos)."
  type        = number
  default     = 2555
}

variable "evidence_class_b_archive_retention_days" {
  description = "Retencion del archivo clase B en dias antes de expire (365 = 1 ano)."
  type        = number
  default     = 365
}

variable "incident_response_topic_name" {
  description = "Topic SNS de alertas de incident response (ADR-002; change cd-stage11-incident-response-alerting)."
  type        = string
  default     = "project-one-staging-alerts"
}

variable "incident_response_oncall_protocol" {
  description = "Protocolo de la suscripcion on-call (email o https)."
  type        = string
  default     = "email"

  validation {
    condition     = contains(["email", "https"], var.incident_response_oncall_protocol)
    error_message = "incident_response_oncall_protocol debe ser email o https."
  }
}

variable "incident_response_oncall_endpoint" {
  description = "Endpoint de la suscripcion on-call (email JSM/PagerDuty o URL HTTPS). Vacio = sin suscripcion hasta provisionar; se pasa via TF_VAR_incident_response_oncall_endpoint."
  type        = string
  default     = ""
  sensitive   = true
}

variable "observability_prometheus_retention_time" {
  description = "Retencion temporal de Prometheus (>= 30d, ventana SLO; change cd-stage11-observability-stack)."
  type        = string
  default     = "30d"
}

variable "observability_prometheus_retention_size_percent" {
  description = "Porcentaje del disco de TSDB reservado como safety net (rango 80-85)."
  type        = number
  default     = 80

  validation {
    condition     = var.observability_prometheus_retention_size_percent >= 80 && var.observability_prometheus_retention_size_percent <= 85
    error_message = "observability_prometheus_retention_size_percent debe estar entre 80 y 85."
  }
}

variable "observability_tsdb_size_gb" {
  description = "Tamano asignado a la TSDB de Prometheus en GB."
  type        = number
  default     = 20
}

variable "observability_enable_retention_flags" {
  description = "Si es false, retira los flags de retencion (rollback a defaults de Prometheus)."
  type        = bool
  default     = true
}

variable "status_page_image" {
  description = "Imagen de Uptime Kuma para la status page self-host (change cd-stage11-status-page; fijar version, nunca :latest)."
  type        = string
  default     = "louislam/uptime-kuma:1.23.16"
}

variable "status_page_certificate_arn" {
  description = "ACM certificate para HTTPS de la status page. null = solo HTTP (staging sin dominio)."
  type        = string
  default     = null
}

variable "terraform_apply_policy_arns" {
  description = "Políticas gestionadas acotadas que usa el rol de terraform apply."
  type        = list(string)
  default     = []
}

variable "rds_free_storage_threshold_bytes" {
  description = "Umbral de FreeStorageSpace en bytes para la alarma RDS (20% del almacenamiento)."
  type        = number
  default     = 10737418240 # 10 GB = 20% de 50 GB
}

variable "rds_max_connections" {
  description = "Maximo de conexiones de la instancia RDS (umbral al 80%)."
  type        = number
  default     = 200
}
