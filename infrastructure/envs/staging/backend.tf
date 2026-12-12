terraform {
  required_version = ">= 1.6"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }

  # Creado por `infrastructure/bootstrap` (one-off). Nombres fijos a propósito:
  # un backend no admite variables. Ver docs/ci-cd/aws-deploy-architecture.md.
  backend "s3" {
    bucket         = "project-one-terraform-state"
    key            = "staging/terraform.tfstate"
    region         = "us-east-1"
    encrypt        = true
    dynamodb_table = "project-one-terraform-locks"
  }
}
