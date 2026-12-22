provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project     = var.project_name
      Environment = var.environment
      ManagedBy   = "terraform"
      Stack       = "staging"
    }
  }
}

locals {
  # Sin dominio todavía no hay ACM ni listener 443: el ALB sirve HTTP y el
  # listener HTTPS se crea solo cuando `domain_name` deja de ser null.
  create_certificate = var.domain_name != null
}

module "vpc" {
  source = "../../modules/vpc"

  project_name = var.project_name
  cidr_block   = var.vpc_cidr
  az_count     = var.az_count
}

module "security_groups" {
  source = "../../modules/security-groups"

  project_name = var.project_name
  vpc_id       = module.vpc.vpc_id
  app_port     = var.app_port
}

module "ecr" {
  source = "../../modules/ecr"

  project_name = var.project_name
}

module "waf" {
  source = "../../modules/waf"

  project_name = var.project_name
  environment  = var.environment
}

module "acm" {
  source = "../../modules/acm"
  count  = local.create_certificate ? 1 : 0

  domain_name               = var.domain_name
  subject_alternative_names = var.subject_alternative_names
  route53_zone_id           = var.route53_zone_id
}

module "alb" {
  source = "../../modules/alb"

  project_name               = var.project_name
  environment                = var.environment
  vpc_id                     = module.vpc.vpc_id
  public_subnet_ids          = module.vpc.public_subnet_ids
  security_group_id          = module.security_groups.alb_security_group_id
  app_port                   = var.app_port
  certificate_arn            = local.create_certificate ? module.acm[0].certificate_arn : null
  waf_acl_arn                = module.waf.web_acl_arn
  access_logs_bucket         = var.access_logs_bucket
  enable_deletion_protection = var.enable_deletion_protection
}

module "rds" {
  source = "../../modules/rds"

  project_name            = var.project_name
  environment             = var.environment
  private_data_subnet_ids = module.vpc.private_data_subnet_ids
  security_group_id       = module.security_groups.rds_security_group_id
  instance_class          = var.db_instance_class
  multi_az                = var.db_multi_az
  backup_retention_period = var.db_backup_retention_days
  deletion_protection     = var.enable_deletion_protection
}

module "ecs" {
  source = "../../modules/ecs"

  project_name          = var.project_name
  environment           = var.environment
  aws_region            = var.aws_region
  image                 = "${module.ecr.repository_url}:bootstrap"
  desired_count         = var.ecs_desired_count
  private_subnet_ids    = module.vpc.private_app_subnet_ids
  security_group_ids    = [module.security_groups.ecs_tasks_security_group_id]
  target_group_arn      = module.alb.target_group_arn
  app_port              = var.app_port
  container_environment = var.container_environment
}

module "observability" {
  source = "../../modules/observability"

  project_name                      = var.project_name
  environment                       = var.environment
  aws_region                        = var.aws_region
  vpc_id                            = module.vpc.vpc_id
  private_subnet_ids                = module.vpc.private_app_subnet_ids
  ecs_cluster_name                  = module.ecs.cluster_name
  app_security_group_id             = module.security_groups.ecs_tasks_security_group_id
  app_port                          = var.app_port
  prometheus_retention_time         = var.observability_prometheus_retention_time
  prometheus_retention_size_percent = var.observability_prometheus_retention_size_percent
  tsdb_size_gb                      = var.observability_tsdb_size_gb
  enable_retention_flags            = var.observability_enable_retention_flags
}

module "status_page" {
  source = "../../modules/status-page"

  project_name               = var.project_name
  environment                = var.environment
  aws_region                 = var.aws_region
  vpc_id                     = module.vpc.vpc_id
  public_subnet_ids          = module.vpc.public_subnet_ids
  private_subnet_ids         = module.vpc.private_app_subnet_ids
  ecs_cluster_name           = module.ecs.cluster_name
  image                      = var.status_page_image
  certificate_arn            = var.status_page_certificate_arn
  waf_acl_arn                = module.waf.web_acl_arn
  access_logs_bucket         = var.access_logs_bucket
  enable_deletion_protection = var.enable_deletion_protection
}

module "evidence_retention" {
  source = "../../modules/evidence-retention"

  project_name                   = var.project_name
  environment                    = var.environment
  class_b_bucket_name            = var.evidence_class_b_bucket_name
  class_c_bucket_name            = var.evidence_class_c_bucket_name
  object_lock_mode               = var.evidence_object_lock_mode
  class_c_retention_days         = var.evidence_class_c_retention_days
  class_b_archive_retention_days = var.evidence_class_b_archive_retention_days
}

module "incident_response_alerting" {
  source = "../../modules/incident-response-alerting"

  project_name    = var.project_name
  environment     = var.environment
  topic_name      = var.incident_response_topic_name
  oncall_protocol = var.incident_response_oncall_protocol
  oncall_endpoint = var.incident_response_oncall_endpoint
}

module "cloudwatch_alarms" {
  source = "../../modules/cloudwatch-alarms"

  project_name                     = var.project_name
  environment                      = var.environment
  alarm_actions                    = module.incident_response_alerting.alarm_actions
  alb_load_balancer                = module.alb.load_balancer_name
  alb_target_group                 = module.alb.target_group_name
  rds_instance_id                  = module.rds.instance_id
  rds_free_storage_threshold_bytes = var.rds_free_storage_threshold_bytes
  rds_max_connections              = var.rds_max_connections
}

module "iam_oidc" {
  source = "../../modules/iam-oidc"

  project_name                = var.project_name
  environment_name            = var.environment
  github_owner                = var.github_owner
  github_repo                 = var.github_repo
  allowed_refs                = ["refs/heads/main"]
  ecr_repository_arn          = module.ecr.repository_arn
  ecs_cluster_arn             = module.ecs.cluster_arn
  ecs_service_arn             = module.ecs.service_arn
  task_role_arns              = [module.ecs.task_role_arn, module.ecs.execution_role_arn]
  state_bucket                = var.state_bucket
  lock_table                  = var.lock_table
  terraform_apply_policy_arns = var.terraform_apply_policy_arns
}
