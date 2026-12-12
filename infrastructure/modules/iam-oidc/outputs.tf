output "oidc_provider_arn" {
  value = aws_iam_openid_connect_provider.github.arn
}

output "ecr_push_role_arn" {
  value = aws_iam_role.ecr_push.arn
}

output "deploy_role_arn" {
  value = aws_iam_role.deploy.arn
}

output "terraform_apply_role_arn" {
  value = aws_iam_role.terraform_apply.arn
}
