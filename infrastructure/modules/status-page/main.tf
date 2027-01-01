# Modulo status page self-host (change `cd-stage11-status-page`).
# ADR-001: Uptime Kuma (MIT, 90+ notifiers).
# ADR-002: ECS Fargate + EFS (/app/data) + ALB publico; HTTPS opcional con
# ACM y WAF opcional. ADVISORY (comunicacion externa, sin merge gate).

locals {
  tags = {
    Project     = var.project_name
    Environment = var.environment
    ManagedBy   = "terraform"
    Purpose     = "status-page"
  }

  service_name = "${var.project_name}-${var.environment}-status-page"
  container_name = "uptime-kuma"
  url_scheme   = var.certificate_arn == null ? "http" : "https"
}

data "aws_iam_policy_document" "ecs_tasks_assume" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["ecs-tasks.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "execution" {
  name               = "${local.service_name}-execution"
  assume_role_policy = data.aws_iam_policy_document.ecs_tasks_assume.json
  tags               = merge(local.tags, { Name = "${local.service_name}-execution" })
}

resource "aws_iam_role_policy_attachment" "execution_managed" {
  role       = aws_iam_role.execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

resource "aws_security_group" "alb" {
  name        = "${local.service_name}-alb"
  description = "ALB publico de la status page (HTTP/HTTPS)"
  vpc_id      = var.vpc_id
  tags        = merge(local.tags, { Name = "${local.service_name}-alb" })
}

resource "aws_security_group" "tasks" {
  name        = "${local.service_name}-tasks"
  description = "Tasks ECS de la status page (Uptime Kuma)"
  vpc_id      = var.vpc_id
  tags        = merge(local.tags, { Name = "${local.service_name}-tasks" })
}

resource "aws_vpc_security_group_ingress_rule" "alb_http" {
  security_group_id = aws_security_group.alb.id
  description       = "HTTP publico (status page)"
  cidr_ipv4         = "0.0.0.0/0"
  from_port         = 80
  to_port           = 80
  ip_protocol       = "tcp"
}

resource "aws_vpc_security_group_ingress_rule" "alb_https" {
  security_group_id = aws_security_group.alb.id
  description       = "HTTPS publico (status page)"
  cidr_ipv4         = "0.0.0.0/0"
  from_port         = 443
  to_port           = 443
  ip_protocol       = "tcp"
}

resource "aws_vpc_security_group_egress_rule" "alb_to_tasks" {
  security_group_id            = aws_security_group.alb.id
  description                  = "ALB hacia Uptime Kuma"
  referenced_security_group_id = aws_security_group.tasks.id
  from_port                    = var.port
  to_port                      = var.port
  ip_protocol                  = "tcp"
}

resource "aws_vpc_security_group_ingress_rule" "tasks_from_alb" {
  security_group_id            = aws_security_group.tasks.id
  description                  = "Uptime Kuma desde el ALB"
  referenced_security_group_id = aws_security_group.alb.id
  from_port                    = var.port
  to_port                      = var.port
  ip_protocol                  = "tcp"
}

resource "aws_vpc_security_group_egress_rule" "tasks_https" {
  security_group_id = aws_security_group.tasks.id
  description       = "ECR / CloudWatch / monitores HTTPS por NAT"
  cidr_ipv4         = "0.0.0.0/0"
  from_port         = 443
  to_port           = 443
  ip_protocol       = "tcp"
}

resource "aws_vpc_security_group_egress_rule" "tasks_smtp" {
  security_group_id = aws_security_group.tasks.id
  description       = "SMTP para notificaciones a suscriptores"
  cidr_ipv4         = "0.0.0.0/0"
  from_port         = 587
  to_port           = 587
  ip_protocol       = "tcp"
}

resource "aws_vpc_security_group_ingress_rule" "tasks_nfs_self" {
  security_group_id            = aws_security_group.tasks.id
  description                  = "NFS EFS mount (self)"
  referenced_security_group_id = aws_security_group.tasks.id
  from_port                    = 2049
  to_port                      = 2049
  ip_protocol                  = "tcp"
}

resource "aws_vpc_security_group_egress_rule" "tasks_nfs_self" {
  security_group_id            = aws_security_group.tasks.id
  description                  = "NFS EFS mount (self)"
  referenced_security_group_id = aws_security_group.tasks.id
  from_port                    = 2049
  to_port                      = 2049
  ip_protocol                  = "tcp"
}

# checkov:skip=CKV_AWS_184: AWS-managed key (encrypted=true) is sufficient for status page data (owner: devops-team, review: 2026-06-28)
resource "aws_efs_file_system" "data" {
  creation_token = "${local.service_name}-data"
  encrypted      = true

  lifecycle_policy {
    transition_to_ia = "AFTER_30_DAYS"
  }

  tags = merge(local.tags, { Name = "${local.service_name}-data" })
}

resource "aws_efs_mount_target" "data" {
  count = length(var.private_subnet_ids)

  file_system_id  = aws_efs_file_system.data.id
  subnet_id       = var.private_subnet_ids[count.index]
  security_groups = [aws_security_group.tasks.id]
}

resource "aws_efs_access_point" "uptime_kuma" {
  file_system_id = aws_efs_file_system.data.id

  posix_user {
    uid = 1000
    gid = 1000
  }

  root_directory {
    path = "/uptime-kuma"
    creation_info {
      owner_uid   = 1000
      owner_gid   = 1000
      permissions = "755"
    }
  }

  tags = merge(local.tags, { Name = "${local.service_name}-ap" })
}

resource "aws_cloudwatch_log_group" "status_page" {
  name              = "/ecs/${local.service_name}"
  retention_in_days = var.log_retention_days
  tags              = merge(local.tags, { Name = local.service_name })
}

resource "aws_ecs_task_definition" "status_page" {
  family                   = local.service_name
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 256
  memory                   = 512
  execution_role_arn       = aws_iam_role.execution.arn

  volume {
    name = "status-page-data"

    efs_volume_configuration {
      file_system_id     = aws_efs_file_system.data.id
      transit_encryption = "ENABLED"

      authorization_config {
        access_point_id = aws_efs_access_point.uptime_kuma.id
        iam             = "DISABLED"
      }
    }
  }

  container_definitions = jsonencode([
    {
      name      = local.container_name
      image     = var.image
      essential = true

      environment = [
        { name = "UPTIME_KUMA_PORT", value = tostring(var.port) },
      ]

      portMappings = [
        {
          containerPort = var.port
          hostPort      = var.port
          protocol      = "tcp"
        },
      ]

      mountPoints = [
        {
          sourceVolume  = "status-page-data"
          containerPath = "/app/data"
          readOnly      = false
        },
      ]

      logConfiguration = {
        logDriver = "awslogs"
        options = {
          awslogs-group         = aws_cloudwatch_log_group.status_page.name
          awslogs-region        = var.aws_region
          awslogs-stream-prefix = "uptime-kuma"
        }
      }
    }
  ])

  tags = merge(local.tags, { Name = local.service_name })
}

resource "aws_lb" "this" {
  name               = "${var.project_name}-${var.environment}-status-alb"
  internal           = false
  load_balancer_type = "application"
  security_groups    = [aws_security_group.alb.id]
  subnets            = var.public_subnet_ids

  drop_invalid_header_fields = true
  enable_deletion_protection = var.enable_deletion_protection

  dynamic "access_logs" {
    for_each = var.access_logs_bucket == null ? [] : [var.access_logs_bucket]

    content {
      bucket  = access_logs.value
      enabled = true
    }
  }

  tags = merge(local.tags, { Name = "${local.service_name}-alb" })
}

resource "aws_lb_target_group" "status_page" {
  name        = "${var.project_name}-${var.environment}-status-tg"
  port        = var.port
  protocol    = "HTTP"
  target_type = "ip"
  vpc_id      = var.vpc_id

  deregistration_delay = 30

  health_check {
    enabled             = true
    path                = var.health_check_path
    matcher             = "200"
    interval            = 30
    timeout             = 5
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }

  tags = merge(local.tags, { Name = "${local.service_name}-tg" })
}

# checkov:skip=CKV_AWS_2: HTTP listener redirects to HTTPS when certificate_arn is set; plain HTTP only used for no-cert staging
resource "aws_lb_listener" "http" {
  load_balancer_arn = aws_lb.this.arn
  port              = 80
  protocol          = "HTTP"

  dynamic "default_action" {
    for_each = var.certificate_arn == null ? [1] : []
    content {
      type             = "forward"
      target_group_arn = aws_lb_target_group.status_page.arn
    }
  }

  dynamic "default_action" {
    for_each = var.certificate_arn == null ? [] : [1]
    content {
      type = "redirect"
      redirect {
        port        = "443"
        protocol    = "HTTPS"
        status_code = "HTTP_301"
      }
    }
  }
}

resource "aws_lb_listener" "https" {
  count = var.certificate_arn == null ? 0 : 1

  load_balancer_arn = aws_lb.this.arn
  port              = 443
  protocol          = "HTTPS"
  ssl_policy        = "ELBSecurityPolicy-TLS13-1-2-2021-06"
  certificate_arn   = var.certificate_arn

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.status_page.arn
  }
}

resource "aws_wafv2_web_acl_association" "this" {
  count = var.waf_acl_arn == null ? 0 : 1

  resource_arn = aws_lb.this.arn
  web_acl_arn  = var.waf_acl_arn
}

resource "aws_ecs_service" "status_page" {
  name            = local.service_name
  cluster         = var.ecs_cluster_name
  task_definition = aws_ecs_task_definition.status_page.arn
  desired_count   = 1
  launch_type     = "FARGATE"

  health_check_grace_period_seconds = 60

  network_configuration {
    subnets          = var.private_subnet_ids
    security_groups  = [aws_security_group.tasks.id]
    assign_public_ip = false
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.status_page.arn
    container_name   = local.container_name
    container_port   = var.port
  }

  depends_on = [aws_lb_listener.http]

  tags = merge(local.tags, { Name = local.service_name })
}
