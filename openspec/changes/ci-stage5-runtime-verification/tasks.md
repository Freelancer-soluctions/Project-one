# Tasks: ci-stage5-runtime-verification

## 1. ci-stage5-publish-gate (PACKAGING + SECURITY)

- [ ] 1.1 Verificar que el gate `publish` corre en PRs a main (task 2.3 original)
- [ ] 1.2 Positive case: gate pasa → publish → digest verificado → agregadores verdes (task 7.3 original)

## 2. ci-stage5-versioning (PACKAGING)

- [ ] 2.1 Reemplazar `@changesets/cli` por `semantic-release` + plugins en `package.json` (task 2.1 original)
  > **Parcial a propósito**: semantic-release ya añadido como devDep. Retirar changesets requiere change de limpieza propio.
- [ ] 2.2 Eliminar configuración de changesets (`.changeset/` directory, `changeset` scripts) (task 2.4 original)
  > **No hecho a propósito**: contradice specs vigentes. Follow-up de limpieza.
- [ ] 2.3 Dry-run: verificar que semantic-release detecta commits convencionales y calcula versión (task 4.1 original)
- [ ] 2.4 Positive: gate pasa → version → tag de git + alias en registry (task 4.3 original)

## 3. ci-stage5-candidate-registry (PACKAGING)

- [ ] 3.1 Verificar que el candidate tag se crea con el digest correcto (task 1.2 original)

## 4. ci-stage5-immutable-releases (GOVERNANCE)

- [ ] 4.1 Publicar release de prueba y verificar que el tag se bloquea (task 1.3 original)
- [ ] 4.2 Publicar release de prueba (tag v0.0.0-immutable-test) → verificar tag bloqueado (git push --force falla) (task 4.1 original)
- [ ] 4.3 Verificar que la attestation Sigstore se auto-genera (task 4.2 original)
- [ ] 4.4 Verificar resurrection protection: tag no reutilizable tras borrar release (task 4.3 original)

## 5. Archivo de changes originales

- [ ] 5.1 Archivar ci-stage5-publish-gate (tras completar 1.1, 1.2)
- [ ] 5.2 Archivar ci-stage5-versioning (tras completar 2.3, 2.4)
- [ ] 5.3 Archivar ci-stage5-candidate-registry (tras completar 3.1)
- [ ] 5.4 Archivar ci-stage5-immutable-releases (tras completar 4.1-4.4)
- [ ] 5.5 Archivar ci-stage5-tag-immutability (ya verificado: ruleset aplicado + verificado)
- [ ] 5.6 Archivar ci-ruleset-config-drift-guard (ya verificado: runtime check passed)
