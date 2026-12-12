output "repository_name" {
  value = aws_ecr_repository.server.name
}

output "repository_arn" {
  value = aws_ecr_repository.server.arn
}

output "repository_url" {
  value = aws_ecr_repository.server.repository_url
}
