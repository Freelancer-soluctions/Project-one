// ============================================================================
// release.config.mjs — semantic-release (change `ci-stage5-versioning`)
// ============================================================================
// Ejecutado por el job `version` de `.github/workflows/stage5-packaging.yml`
// como ÚLTIMO paso de Stage 5, después de `stage5-security-complete` (digest
// gate + provenance + self-check verdes).
//
// - `tagFormat: v${version}`: convención de tags de git del repo.
// - `@semantic-release/npm` NO está: el monorepo es privado (`private: true`)
//   y no se publica a npm.
// - `@semantic-release/git` y `@semantic-release/changelog` NO están: el
//   commit de CHANGELOG en `main` sería un commit sin firma SSH ni signoff DCO
//   y chocaría con `Main Branch Protection` / el gate de firmas del repo
//   (`AGENTS.md`). El changelog vive en las release notes de GitHub
//   (`@semantic-release/release-notes-generator` + `@semantic-release/github`).
//   Si en el futuro se quiere el commit, exige: App en el bypass del ruleset,
//   firma y `Signed-off-by` (ver docs/CONTEXT-CICD.md §29.12).
// - El alias de versión en GHCR NO se hace aquí: lo crea
//   `scripts/ci/release-version-alias.mjs` desde el workflow, con el digest
//   publicado por `publish` (promoción por digest, verificada).
//
// semantic-release core crea y pushea el tag de git; no depende de ningún
// plugin para ello.
//
// `draftRelease: true` (change `cd-stage10-immutable-release`, D3): Stage 5
// crea el release como BORRADOR y NO lo publica. Stage 10
// (`cd-stage10-immutable-release`) adjunta los assets y publica el borrador
// solo tras el smoke PASS de produccion.
// ============================================================================

export default {
  branches: ['main'],
  tagFormat: 'v${version}',
  plugins: [
    '@semantic-release/commit-analyzer',
    '@semantic-release/release-notes-generator',
    ['@semantic-release/github', { draftRelease: true }],
  ],
};
