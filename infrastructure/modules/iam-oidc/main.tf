resource "aws_iam_openid_connect_provider" "github" {
  url = "https://token.actions.githubusercontent.com"

  client_id_list = ["sts.amazonaws.com"]

  # Thumbprints raíz de GitHub Actions (documentados por GitHub). El trust real
  # lo impone la condición `sub`/`aud` de cada rol, no el thumbprint.
  thumbprint_list = [
    "6938fd4d98bab03faadb97b34396831e3780aea1",
    "1c58a3a8518e8759bf075b76b750d4f2df264fcd",
  ]

  tags = { Name = "${var.project_name}-github-oidc" }
}

locals {
  # Solo refs y (si aplica) el environment concreto pueden asumir los roles.
  # Sin wildcards de organización ni de rama.
  github_subjects = concat(
    [for ref in var.allowed_refs : "repo:${var.github_owner}/${var.github_repo}:ref:${ref}"],
    var.environment_name == null ? [] : ["repo:${var.github_owner}/${var.github_repo}:environment:${var.environment_name}"]
  )
}

data "aws_iam_policy_document" "github_assume" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }

    condition {
      test     = "StringLike"
      variable = "token.actions.githubusercontent.com:sub"
      values   = local.github_subjects
    }
  }
}

# ── Rol 1: push a ECR (solo el repo del server) ─────────────────────────────
resource "aws_iam_role" "ecr_push" {
  name               = "${var.project_name}-gha-ecr-push"
  assume_role_policy = data.aws_iam_policy_document.github_assume.json

  tags = { Name = "${var.project_name}-gha-ecr-push" }
}

data "aws_iam_policy_document" "ecr_push" {
  statement {
    sid       = "EcrAuthToken"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"]
  }

  statement {
    sid = "PushToProjectRepoOnly"
    actions = [
      "ecr:BatchCheckLayerAvailability",
      "ecr:BatchGetImage",
      "ecr:CompleteLayerUpload",
      "ecr:InitiateLayerUpload",
      "ecr:PutImage",
      "ecr:UploadLayerPart",
    ]
    resources = [var.ecr_repository_arn]
  }
}

resource "aws_iam_role_policy" "ecr_push" {
  name   = "${var.project_name}-ecr-push"
  role   = aws_iam_role.ecr_push.id
  policy = data.aws_iam_policy_document.ecr_push.json
}

# ── Rol 2: deploy ECS (describir/actualizar solo el cluster y el service) ───
resource "aws_iam_role" "deploy" {
  name               = "${var.project_name}-gha-deploy"
  assume_role_policy = data.aws_iam_policy_document.github_assume.json

  tags = { Name = "${var.project_name}-gha-deploy" }
}

data "aws_iam_policy_document" "deploy" {
  statement {
    sid = "RegisterAndInspectTaskDefinitions"
    actions = [
      "ecs:DescribeTaskDefinition",
      "ecs:ListTaskDefinitions",
      "ecs:RegisterTaskDefinition",
    ]
    resources = ["*"]
  }

  statement {
    sid = "OperateProjectServiceOnly"
    actions = [
      "ecs:DescribeServices",
      "ecs:DescribeTasks",
      "ecs:ListTasks",
      "ecs:RunTask",
      "ecs:StopTask",
      "ecs:UpdateService",
      "ecs:TagResource",
      "ecs:UntagResource",
    ]
    resources = [var.ecs_cluster_arn, var.ecs_service_arn]
  }

  statement {
    sid       = "PassOnlyProjectTaskRoles"
    actions   = ["iam:PassRole"]
    resources = var.task_role_arns

    condition {
      test     = "StringEquals"
      variable = "iam:PassedToService"
      values   = ["ecs-tasks.amazonaws.com"]
    }
  }
}

resource "aws_iam_role_policy" "deploy" {
  name   = "${var.project_name}-deploy"
  role   = aws_iam_role.deploy.id
  policy = data.aws_iam_policy_document.deploy.json
}

# ── Rol 3: terraform apply (state backend + políticas extra acotadas) ───────
resource "aws_iam_role" "terraform_apply" {
  name               = "${var.project_name}-gha-terraform-apply"
  assume_role_policy = data.aws_iam_policy_document.github_assume.json

  tags = { Name = "${var.project_name}-gha-terraform-apply" }
}

data "aws_iam_policy_document" "terraform_state" {
  statement {
    sid = "ReadWriteStateBucket"
    actions = [
      "s3:GetBucketLocation",
      "s3:GetObject",
      "s3:ListBucket",
      "s3:PutObject",
      "s3:DeleteObject",
    ]
    resources = [
      "arn:aws:s3:::${var.state_bucket}",
      "arn:aws:s3:::${var.state_bucket}/*",
    ]
  }

  statement {
    sid = "DynamoDbLock"
    actions = [
      "dynamodb:GetItem",
      "dynamodb:PutItem",
      "dynamodb:DeleteItem",
      "dynamodb:DescribeTable",
    ]
    resources = ["arn:aws:dynamodb:*:*:table/${var.lock_table}"]
  }
}

resource "aws_iam_role_policy" "terraform_state" {
  name   = "${var.project_name}-terraform-state"
  role   = aws_iam_role.terraform_apply.id
  policy = data.aws_iam_policy_document.terraform_state.json
}

# Permisos de recursos (VPC, ECS, RDS, WAF, ACM...) por política gestionada
# acotada. Se pasan explícitamente: el módulo no inventa `*` sobre servicios.
resource "aws_iam_role_policy_attachment" "terraform_apply" {
  count = length(var.terraform_apply_policy_arns)

  role       = aws_iam_role.terraform_apply.name
  policy_arn = var.terraform_apply_policy_arns[count.index]
}
