-- AlterTable: cuenta de acceso opcional 1:1 con users (employee-user-linkage).
ALTER TABLE "employees" ADD COLUMN "userId" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "employees_userId_key" ON "employees"("userId");

-- AddForeignKey: borrar la cuenta deja al empleado sin acceso (nunca se
-- elimina al empleado por borrar un usuario).
ALTER TABLE "employees"
  ADD CONSTRAINT "employees_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill (RN-EU-004): match case-insensitive por email. Ambas columnas son
-- texto plano en la BD (el middleware de cifrado solo cubre el modelo
-- `employees`, no `users`), así que el LOWER compara direcciones reales.
UPDATE "employees" e
SET "userId" = u."id"
FROM "users" u
WHERE e."userId" IS NULL
  AND LOWER(e."email") = LOWER(u."email");
