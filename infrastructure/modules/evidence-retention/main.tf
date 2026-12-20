# Modulo de retencion de evidencia (change `cd-stage11-evidence-retention`).
# - Bucket clase B: archivo de evidencia de release (365 d, lifecycle expire).
# - Bucket clase C: evidencia de compliance/auditoria en S3 Object Lock
#   (versionado + default retention GOVERNANCE/COMPLIANCE, 2555 d por defecto).

locals {
  tags = {
    Project     = var.project_name
    Environment = var.environment
    ManagedBy   = "terraform"
    Purpose     = "evidence-retention"
  }
}

resource "aws_s3_bucket" "class_b" {
  bucket = var.class_b_bucket_name
  tags = merge(local.tags, {
    EvidenceClass = "B"
    Name          = var.class_b_bucket_name
  })
}

resource "aws_s3_bucket_versioning" "class_b" {
  bucket = aws_s3_bucket.class_b.id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_public_access_block" "class_b" {
  bucket = aws_s3_bucket.class_b.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "class_b" {
  bucket = aws_s3_bucket.class_b.id

  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "class_b" {
  bucket = aws_s3_bucket.class_b.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
    bucket_key_enabled = true
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "class_b" {
  bucket = aws_s3_bucket.class_b.id

  rule {
    id     = "expire-class-b-archive"
    status = "Enabled"

    filter {}

    expiration {
      days = var.class_b_archive_retention_days
    }

    noncurrent_version_expiration {
      noncurrent_days = 30
    }

    abort_incomplete_multipart_upload {
      days_after_initiation = 7
    }
  }

  depends_on = [aws_s3_bucket_versioning.class_b]
}

resource "aws_s3_bucket" "class_c" {
  bucket              = var.class_c_bucket_name
  object_lock_enabled = true
  force_destroy       = false

  tags = merge(local.tags, {
    EvidenceClass = "C"
    Name          = var.class_c_bucket_name
  })
}

resource "aws_s3_bucket_versioning" "class_c" {
  bucket = aws_s3_bucket.class_c.id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_public_access_block" "class_c" {
  bucket = aws_s3_bucket.class_c.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "class_c" {
  bucket = aws_s3_bucket.class_c.id

  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "class_c" {
  bucket = aws_s3_bucket.class_c.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
    bucket_key_enabled = true
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "class_c" {
  bucket = aws_s3_bucket.class_c.id

  rule {
    id     = "transition-class-c-archive"
    status = "Enabled"

    filter {}

    noncurrent_version_expiration {
      noncurrent_days = 365
    }

    abort_incomplete_multipart_upload {
      days_after_initiation = 7
    }
  }

  depends_on = [aws_s3_bucket_versioning.class_c]
}

resource "aws_s3_bucket_object_lock_configuration" "class_c" {
  bucket = aws_s3_bucket.class_c.id

  rule {
    default_retention {
      mode = var.object_lock_mode
      days = var.class_c_retention_days
    }
  }

  depends_on = [aws_s3_bucket_versioning.class_c]
}
