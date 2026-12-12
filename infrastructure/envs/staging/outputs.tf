output "alb_dns_name" {
  description = "DNS del ALB (o CNAME objetivo del dominio)."
  value       = module.alb.dns_name
}

output "alb_zone_id" {
  value = module.alb.zone_id
}

output "ecr_repository_url" {
  description = "URL del repo ECR que consume el pipeline."
  value       = module.ecr.repository_url
}

output "ecs_cluster_name" {
  value = module.ecs.cluster_name
}

output "ecs_service_name" {
  value = module.ecs.service_name
}

output "rds_endpoint" {
  description = "Endpoint de RDS (host:puerto), sin credenciales."
  value       = module.rds.endpoint
}

output "rds_master_secret_arn" {
  description = "Secreto gestionado por RDS; la DATABASE_URL de C7 se deriva de aquí."
  value       = module.rds.master_user_secret_arn
}

output "waf_web_acl_arn" {
  value = module.waf.web_acl_arn
}

output "certificate_arn" {
  value = local.create_certificate ? module.acm[0].certificate_arn : null
}

output "ecr_push_role_arn" {
  value = module.iam_oidc.ecr_push_role_arn
}

output "deploy_role_arn" {
  value = module.iam_oidc.deploy_role_arn
}

output "terraform_apply_role_arn" {
  value = module.iam_oidc.terraform_apply_role_arn
}
