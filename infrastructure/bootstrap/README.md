# Bootstrap del backend de estado

> Huevo y gallina: el stack de `envs/staging` usa backend S3, pero el bucket y la
> tabla de locks tienen que existir antes del primer `init`. Este directorio
> usa **estado local** (nunca se sube) y se aplica **una sola vez**.

## Recursos

- `aws_s3_bucket` `project-one-terraform-state`: versioning, SSE, ownership
  controls, public access block y política que exige TLS.
- `aws_dynamodb_table` `project-one-terraform-locks`: locking por `LockID`,
  on-demand.

## Uso

```bash
cd infrastructure/bootstrap
mise exec -- terraform init
mise exec -- terraform plan -out=bootstrap.tfplan
mise exec -- terraform apply bootstrap.tfplan
```

El state local (`terraform.tfstate*`) está en `.gitignore`: guárdalo en un
almacén seguro o migra el bootstrap a un backend propio **solo** con revisión
explícita. Re-aplicar el bootstrap es idempotente; borrar el bucket de estado
nunca forma parte de un `destroy` normal.

Después del bootstrap, los comandos de `envs/staging` (`terraform init`) usan
`backend.tf` tal cual.
