# Spec Delta: ci-unit-test-browser-mode

## Purpose

Implementar Vitest Browser Mode para componentes DOM-heavy que jsdom sub-testea (focus, overlays, eventos reales), usando @vitest/browser-playwright.

## ADDED Requirements

### Requirement: Browser Mode configuration

El proyecto SHALL configurar Vitest Browser Mode con @vitest/browser-playwright para componentes seleccionados.

#### Scenario: Browser Mode configured

- **WHEN** se ejecutan tests en Browser Mode
- **THEN** Vitest SHALL usar Chromium real via Playwright
- **Test:** Integration

### Requirement: Selective Browser Mode

Browser Mode SHALL aplicarse solo a componentes DOM-heavy, no a toda la suite.

#### Scenario: Selective application

- **WHEN** se ejecuta la suite completa
- **THEN** solo los tests marcados con browser mode SHALL usar Browser Mode; el resto usará jsdom
- **Test:** Integration

### Requirement: Browser Mode as advisory

Browser Mode tests SHALL ser advisory (non-blocking) inicialmente.

#### Scenario: Advisory mode

- **WHEN** Browser Mode tests fallan
- **THEN** el pipeline SHALL no bloquearse (continue-on-error: true) hasta calibración
- **Test:** Integration

#### Scenario: Unmarked components use jsdom

- **WHEN** un componente NO está marcado para Browser Mode
- **THEN** el test SHALL usar jsdom (no Browser Mode)
- **Test:** Integration
