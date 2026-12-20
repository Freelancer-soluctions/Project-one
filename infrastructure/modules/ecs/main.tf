resource "aws_ecs_cluster" "this" {
  name = "${var.project_name}-${var.environment}"

  setting {
    name  = "containerInsights"
    value = "enabled"
  }

  tags = { Name = "${var.project_name}-${var.environment}" }
}

resource "aws_ecs_cluster_capacity_providers" "this" {
  cluster_name = aws_ecs_cluster.this.name

  capacity_providers = ["FARGATE"]

  default_capacity_provider_strategy {
    capacity_provider = "FARGATE"
    weight            = 1
    base              = 0
  }
}

resource "aws_cloudwatch_log_group" "app" {
  name              = "/ecs/${var.project_name}-${var.environment}"
  retention_in_days = var.log_retention_days

  tags = { Name = "/ecs/${var.project_name}-${var.environment}" }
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
  name               = "${var.project_name}-${var.environment}-task-execution"
  assume_role_policy = data.aws_iam_policy_document.ecs_tasks_assume.json

  tags = { Name = "${var.project_name}-${var.environment}-task-execution" }
}

resource "aws_iam_role_policy_attachment" "execution_managed" {
  role       = aws_iam_role.execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

# Las credenciales viven en Secrets Manager: el execution role solo necesita
# leer los ARNs inyectados en la task definition. Nunca hay password en tfvars.
data "aws_iam_policy_document" "execution_secrets" {
  count = length(var.container_secrets) == 0 ? 0 : 1

  statement {
    actions   = ["secretsmanager:GetSecretValue"]
    resources = values(var.container_secrets)
  }
}

resource "aws_iam_role_policy" "execution_secrets" {
  count = length(var.container_secrets) == 0 ? 0 : 1

  name   = "${var.project_name}-${var.environment}-task-execution-secrets"
  role   = aws_iam_role.execution.id
  policy = data.aws_iam_policy_document.execution_secrets[0].json
}

resource "aws_iam_role" "task" {
  name               = "${var.project_name}-${var.environment}-task"
  assume_role_policy = data.aws_iam_policy_document.ecs_tasks_assume.json

  tags = { Name = "${var.project_name}-${var.environment}-task" }
}

# Secretos que la APP lee en runtime (p. ej. `loadSecrets()`); separado del
# execution role para no dar lectura al agente de ECS de más.
data "aws_iam_policy_document" "task_secrets" {
  count = length(var.app_secret_arns) == 0 ? 0 : 1

  statement {
    actions   = ["secretsmanager:GetSecretValue"]
    resources = var.app_secret_arns
  }
}

resource "aws_iam_role_policy" "task_secrets" {
  count = length(var.app_secret_arns) == 0 ? 0 : 1

  name   = "${var.project_name}-${var.environment}-task-secrets"
  role   = aws_iam_role.task.id
  policy = data.aws_iam_policy_document.task_secrets[0].json
}

resource "aws_ecs_task_definition" "api" {
  family                   = "${var.project_name}-${var.environment}-api"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.cpu
  memory                   = var.memory
  execution_role_arn       = aws_iam_role.execution.arn
  task_role_arn            = aws_iam_role.task.arn

  container_definitions = jsonencode([
    {
      name      = "api"
      image     = var.image
      essential = true

      portMappings = [
        {
          containerPort = var.app_port
          hostPort      = var.app_port
          protocol      = "tcp"
        },
      ]

      environment = [
        for key, value in var.container_environment : { name = key, value = value }
      ]

      secrets = [
        for key, value_from in var.container_secrets : { name = key, valueFrom = value_from }
      ]

      healthCheck = {
        command     = ["CMD-SHELL", "wget -q -O /dev/null http://127.0.0.1:${var.app_port}/health || exit 1"]
        interval    = 30
        timeout     = 5
        retries     = 3
        startPeriod = 60
      }

      logConfiguration = {
        logDriver = "awslogs"
        options = {
          "awslogs-group"         = aws_cloudwatch_log_group.app.name
          "awslogs-region"        = var.aws_region
          "awslogs-stream-prefix" = "api"
        }
      }
    },
  ])

  tags = { Name = "${var.project_name}-${var.environment}-api" }
}

resource "aws_ecs_service" "api" {
  name            = "api"
  cluster         = aws_ecs_cluster.this.id
  task_definition = aws_ecs_task_definition.api.arn
  desired_count   = var.desired_count
  launch_type     = "FARGATE"

  # Paridad con deploy.yml (change cd-stage11-auto-remediation-ecs): con
  # desiredCount >= 2, min 100% / max 200% reemplaza tasks sin perder capacidad.
  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200

  # Debe coincidir con el workflow de deploy (`deploy.yml`): el circuit breaker
  # rollback automático si la revisión nueva no llega a estable.
  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  network_configuration {
    subnets          = var.private_subnet_ids
    security_groups  = var.security_group_ids
    assign_public_ip = false
  }

  load_balancer {
    target_group_arn = var.target_group_arn
    container_name   = "api"
    container_port   = var.app_port
  }

  health_check_grace_period_seconds = 60

  enable_execute_command = var.enable_execute_command

  # El pipeline de deploy es el dueño de la revisión y del conteo; si Terraform
  # los gestionara, cada plan posterior al deploy mostraría drift y revertiría
  # el release.
  lifecycle {
    ignore_changes = [task_definition, desired_count]
  }

  tags = { Name = "${var.project_name}-${var.environment}-api" }
}
