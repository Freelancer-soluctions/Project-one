# Modulo de observabilidad (change `cd-stage11-observability-stack`).
# ADR-004: Prometheus + Grafana + OTel collector en ECS Fargate con EFS para
# la TSDB; EC2 si se requiere mayor IOPS.
# ADR-001: retention.time >= 30d (ventana SLO) + retention.size al 80-85% del
# disco como safety net. `enable_retention_flags=false` revierte los flags.

locals {
  tags = {
    Project     = var.project_name
    Environment = var.environment
    ManagedBy   = "terraform"
    Purpose     = "observability"
  }

  # retention.size = porcentaje del disco asignado (en bytes).
  prometheus_retention_size_bytes = floor(
    var.tsdb_size_gb * 1024 * 1024 * 1024 * var.prometheus_retention_size_percent / 100
  )

  retention_flags = var.enable_retention_flags ? [
    "--storage.tsdb.retention.time=${var.prometheus_retention_time}",
    "--storage.tsdb.retention.size=${local.prometheus_retention_size_bytes}",
  ] : []

  prometheus_command = concat(
    [
      "--config.file=/etc/prometheus/prometheus.yml",
      "--storage.tsdb.path=/prometheus",
      "--web.enable-lifecycle",
    ],
    local.retention_flags,
  )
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
  name               = "${var.project_name}-${var.environment}-observability-execution"
  assume_role_policy = data.aws_iam_policy_document.ecs_tasks_assume.json

  tags = merge(local.tags, { Name = "${var.project_name}-${var.environment}-observability-execution" })
}

resource "aws_iam_role_policy_attachment" "execution_managed" {
  role       = aws_iam_role.execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

resource "aws_security_group" "observability" {
  name        = "${var.project_name}-${var.environment}-observability"
  description = "Observabilidad: Prometheus/Grafana/OTel collector"
  vpc_id      = var.vpc_id

  tags = merge(local.tags, { Name = "${var.project_name}-${var.environment}-observability" })
}

resource "aws_vpc_security_group_ingress_rule" "otlp_from_app" {
  security_group_id            = aws_security_group.observability.id
  description                  = "OTLP desde la app"
  referenced_security_group_id = var.app_security_group_id
  from_port                    = 4317
  to_port                      = 4318
  ip_protocol                  = "tcp"
}

resource "aws_vpc_security_group_ingress_rule" "grafana_from_app" {
  security_group_id            = aws_security_group.observability.id
  description                  = "Grafana desde la app/VPC"
  referenced_security_group_id = var.app_security_group_id
  from_port                    = 3000
  to_port                      = 3000
  ip_protocol                  = "tcp"
}

resource "aws_vpc_security_group_ingress_rule" "prometheus_from_app" {
  security_group_id            = aws_security_group.observability.id
  description                  = "Prometheus desde la app/VPC"
  referenced_security_group_id = var.app_security_group_id
  from_port                    = 9090
  to_port                      = 9090
  ip_protocol                  = "tcp"
}

resource "aws_vpc_security_group_egress_rule" "observability_https" {
  security_group_id = aws_security_group.observability.id
  description       = "ECR / CloudWatch por NAT"
  cidr_ipv4         = "0.0.0.0/0"
  from_port         = 443
  to_port           = 443
  ip_protocol       = "tcp"
}

resource "aws_vpc_security_group_egress_rule" "observability_to_app" {
  security_group_id            = aws_security_group.observability.id
  description                  = "Scrape de /metrics de la app"
  referenced_security_group_id = var.app_security_group_id
  from_port                    = var.app_port
  to_port                      = var.app_port
  ip_protocol                  = "tcp"
}

# La app debe poder enviar OTLP al collector y Prometheus scrapear /metrics.
resource "aws_vpc_security_group_ingress_rule" "app_metrics_from_observability" {
  security_group_id            = var.app_security_group_id
  description                  = "Scrape de Prometheus"
  referenced_security_group_id = aws_security_group.observability.id
  from_port                    = var.app_port
  to_port                      = var.app_port
  ip_protocol                  = "tcp"
}

resource "aws_vpc_security_group_egress_rule" "app_otlp_to_observability" {
  security_group_id            = var.app_security_group_id
  description                  = "OTLP hacia el collector"
  referenced_security_group_id = aws_security_group.observability.id
  from_port                    = 4317
  to_port                      = 4318
  ip_protocol                  = "tcp"
}

# checkov:skip=CKV_AWS_184: AWS-managed key (encrypted=true) is sufficient for TSDB; CMK rotation handled by KMS default
resource "aws_efs_file_system" "tsdb" {
  creation_token = "${var.project_name}-${var.environment}-prometheus-tsdb"
  encrypted      = true

  lifecycle_policy {
    transition_to_ia = "AFTER_30_DAYS"
  }

  tags = merge(local.tags, { Name = "${var.project_name}-${var.environment}-prometheus-tsdb" })
}

resource "aws_efs_mount_target" "tsdb" {
  count = length(var.private_subnet_ids)

  file_system_id  = aws_efs_file_system.tsdb.id
  subnet_id       = var.private_subnet_ids[count.index]
  security_groups = [aws_security_group.observability.id]
}

resource "aws_efs_access_point" "prometheus" {
  file_system_id = aws_efs_file_system.tsdb.id

  posix_user {
    gid = 65534
    uid = 65534
  }

  root_directory {
    path = "/prometheus"
    creation_info {
      owner_gid   = 65534
      owner_uid   = 65534
      permissions = "755"
    }
  }

  tags = merge(local.tags, { Name = "${var.project_name}-${var.environment}-prometheus-tsdb-ap" })
}

resource "aws_cloudwatch_log_group" "prometheus" {
  name              = "/ecs/${var.project_name}-${var.environment}/observability-prometheus"
  retention_in_days = var.log_retention_days
  tags              = merge(local.tags, { Name = "${var.project_name}-${var.environment}-observability-prometheus" })
}

resource "aws_cloudwatch_log_group" "grafana" {
  name              = "/ecs/${var.project_name}-${var.environment}/observability-grafana"
  retention_in_days = var.log_retention_days
  tags              = merge(local.tags, { Name = "${var.project_name}-${var.environment}-observability-grafana" })
}

resource "aws_cloudwatch_log_group" "otel_collector" {
  name              = "/ecs/${var.project_name}-${var.environment}/observability-otel-collector"
  retention_in_days = var.log_retention_days
  tags              = merge(local.tags, { Name = "${var.project_name}-${var.environment}-observability-otel-collector" })
}

resource "aws_ecs_task_definition" "prometheus" {
  family                   = "${var.project_name}-${var.environment}-observability-prometheus"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 512
  memory                   = 1024
  execution_role_arn       = aws_iam_role.execution.arn

  volume {
    name = "prometheus-tsdb"

    efs_volume_configuration {
      file_system_id     = aws_efs_file_system.tsdb.id
      transit_encryption = "ENABLED"

      authorization_config {
        access_point_id = aws_efs_access_point.prometheus.id
        iam             = "DISABLED"
      }
    }
  }

  container_definitions = jsonencode([
    {
      name      = "prometheus"
      image     = var.prometheus_image
      essential = true
      command   = local.prometheus_command

      portMappings = [
        {
          containerPort = 9090
          hostPort      = 9090
          protocol      = "tcp"
        },
      ]

      mountPoints = [
        {
          sourceVolume  = "prometheus-tsdb"
          containerPath = "/prometheus"
          readOnly      = false
        },
      ]

      logConfiguration = {
        logDriver = "awslogs"
        options = {
          awslogs-group         = aws_cloudwatch_log_group.prometheus.name
          awslogs-region        = var.aws_region
          awslogs-stream-prefix = "prometheus"
        }
      }
    }
  ])

  tags = merge(local.tags, { Name = "${var.project_name}-${var.environment}-observability-prometheus" })
}

resource "aws_ecs_service" "prometheus" {
  name            = "${var.project_name}-${var.environment}-prometheus"
  cluster         = var.ecs_cluster_name
  task_definition = aws_ecs_task_definition.prometheus.arn
  desired_count   = 1
  launch_type     = "FARGATE"

  deployment_minimum_healthy_percent = 0
  deployment_maximum_percent         = 100

  network_configuration {
    subnets          = var.private_subnet_ids
    security_groups  = [aws_security_group.observability.id]
    assign_public_ip = false
  }

  tags = merge(local.tags, { Name = "${var.project_name}-${var.environment}-prometheus" })
}

resource "aws_ecs_task_definition" "grafana" {
  family                   = "${var.project_name}-${var.environment}-observability-grafana"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 256
  memory                   = 512
  execution_role_arn       = aws_iam_role.execution.arn

  container_definitions = jsonencode([
    {
      name      = "grafana"
      image     = var.grafana_image
      essential = true

      environment = [
        { name = "GF_USERS_ALLOW_SIGN_UP", value = "false" },
        { name = "GF_PATHS_PROVISIONING", value = "/etc/grafana/provisioning" },
        { name = "GF_DASHBOARDS_DEFAULT_HOME_DASHBOARD_PATH", value = "/var/lib/grafana/dashboards/stage11-observability.json" },
      ]

      portMappings = [
        {
          containerPort = 3000
          hostPort      = 3000
          protocol      = "tcp"
        },
      ]

      logConfiguration = {
        logDriver = "awslogs"
        options = {
          awslogs-group         = aws_cloudwatch_log_group.grafana.name
          awslogs-region        = var.aws_region
          awslogs-stream-prefix = "grafana"
        }
      }
    }
  ])

  tags = merge(local.tags, { Name = "${var.project_name}-${var.environment}-observability-grafana" })
}

resource "aws_ecs_service" "grafana" {
  name            = "${var.project_name}-${var.environment}-grafana"
  cluster         = var.ecs_cluster_name
  task_definition = aws_ecs_task_definition.grafana.arn
  desired_count   = 1
  launch_type     = "FARGATE"

  network_configuration {
    subnets          = var.private_subnet_ids
    security_groups  = [aws_security_group.observability.id]
    assign_public_ip = false
  }

  tags = merge(local.tags, { Name = "${var.project_name}-${var.environment}-grafana" })
}

resource "aws_ecs_task_definition" "otel_collector" {
  family                   = "${var.project_name}-${var.environment}-observability-otel-collector"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 256
  memory                   = 512
  execution_role_arn       = aws_iam_role.execution.arn

  container_definitions = jsonencode([
    {
      name      = "otel-collector"
      image     = var.otel_collector_image
      essential = true
      command   = ["--config=/etc/otelcol/config.yaml"]

      portMappings = [
        {
          containerPort = 4317
          hostPort      = 4317
          protocol      = "tcp"
        },
        {
          containerPort = 4318
          hostPort      = 4318
          protocol      = "tcp"
        },
        {
          containerPort = 8889
          hostPort      = 8889
          protocol      = "tcp"
        },
      ]

      logConfiguration = {
        logDriver = "awslogs"
        options = {
          awslogs-group         = aws_cloudwatch_log_group.otel_collector.name
          awslogs-region        = var.aws_region
          awslogs-stream-prefix = "otel-collector"
        }
      }
    }
  ])

  tags = merge(local.tags, { Name = "${var.project_name}-${var.environment}-observability-otel-collector" })
}

resource "aws_ecs_service" "otel_collector" {
  name            = "${var.project_name}-${var.environment}-otel-collector"
  cluster         = var.ecs_cluster_name
  task_definition = aws_ecs_task_definition.otel_collector.arn
  desired_count   = 1
  launch_type     = "FARGATE"

  network_configuration {
    subnets          = var.private_subnet_ids
    security_groups  = [aws_security_group.observability.id]
    assign_public_ip = false
  }

  tags = merge(local.tags, { Name = "${var.project_name}-${var.environment}-otel-collector" })
}
