variable "domain_name" {
  description = "Dominio principal del certificado."
  type        = string
}

variable "subject_alternative_names" {
  description = "SANs adicionales (p. ej. www)."
  type        = list(string)
  default     = []
}

variable "route53_zone_id" {
  description = "Hosted zone propia del stack. null = DNS compartido (solo se emiten los registros)."
  type        = string
  default     = null
}
