/**
 * Subtree custom matcher `toMatchTableSnapshot` (change
 * `ci-snapshot-test-optimization`, D6).
 *
 * Captura solo el subárbol `<table>` recibido (o un selector dentro de esa
 * tabla) en lugar del container completo. Reduce el tamaño de snapshots
 * oversized y deja fuera wrappers, títulos y controles ajenos a la tabla.
 */
export function resolveTableTarget(received, selector) {
  if (!received || received.nodeType !== 1) return null;
  const table = received.matches('table')
    ? received
    : received.querySelector('table');
  if (!table) return null;
  if (!selector) return table;
  if (table.matches(selector)) return table;
  return table.querySelector(selector);
}

/**
 * Registra el matcher en la instancia de `expect` recibida.
 * Uso:
 *   expect(container).toMatchTableSnapshot('hint')            → tabla completa
 *   expect(container).toMatchTableSnapshot(selector, 'hint')  → subtree dentro de la tabla
 */
export function registerTableSnapshotMatcher(expectInstance) {
  expectInstance.extend({
    toMatchTableSnapshot(received, selectorOrHint, maybeHint) {
      const hasSelector = maybeHint !== undefined;
      const selector = hasSelector ? selectorOrHint : null;
      const hint = hasSelector
        ? maybeHint
        : (selectorOrHint ?? 'table subtree');
      const target = resolveTableTarget(received, selector);
      if (!target) {
        return {
          pass: false,
          message: () =>
            selector
              ? `toMatchTableSnapshot: no se encontró "${selector}" dentro de <table>`
              : 'toMatchTableSnapshot: no se encontró <table> en el elemento recibido',
        };
      }
      expectInstance(target).toMatchSnapshot(hint);
      return {
        pass: true,
        message: () => `toMatchTableSnapshot: snapshot "${hint}"`,
      };
    },
  });
}
