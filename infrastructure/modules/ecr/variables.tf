variable "project_name" {
  description = "Prefijo del repo."
  type        = string
}

variable "max_image_count" {
  description = "Imágenes retenidas por el lifecycle policy."
  type        = number
  default     = 30
}
