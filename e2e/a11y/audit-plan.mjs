import { fingerprint } from '../../scripts/ci/a11y-baseline.mjs';

/**
 * Plan de la auditoría de accesibilidad de Stage 7 (change
 * `ci-stage7-a11y-audit`).
 *
 * Piso bloqueante: WCAG 2.1 AA (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`).
 * Informe advisory: WCAG 2.2 AA (`wcag22aa`) y checklist manual 2.2 AA. Las
 * violaciones conocidas se toleran con el baseline-ratchet de Stage 4
 * (`e2e/a11y-baseline.json`), sin duplicar baseline.
 */

export const BLOCKING_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
export const ADVISORY_TAGS = ['wcag22aa'];

export const PUBLIC_PAGES = [
  { slug: 'signIn', path: '/signIn' },
  { slug: 'signUp', path: '/signUp' },
];

export const AUTHENTICATED_PAGES = [
  { slug: 'home', path: '/home' },
  { slug: 'users', path: '/home/users' },
  { slug: 'sales', path: '/home/sales' },
  { slug: 'products', path: '/home/products' },
  { slug: 'clients', path: '/home/clients' },
];

export const MANUAL_CHECKLIST_2_2 = [
  {
    id: '2.4.11',
    title: 'Focus Not Obscured (Minimum)',
    level: 'AA',
    status: 'manual-review-required',
  },
  {
    id: '2.5.7',
    title: 'Dragging Movements',
    level: 'AA',
    status: 'manual-review-required',
  },
  {
    id: '3.2.6',
    title: 'Consistent Help',
    level: 'A',
    status: 'manual-review-required',
  },
  {
    id: '3.3.7',
    title: 'Redundant Entry',
    level: 'A',
    status: 'manual-review-required',
  },
  {
    id: '3.3.8',
    title: 'Accessible Authentication (Minimum)',
    level: 'AA',
    status: 'manual-review-required',
  },
];

function firstNonEmpty(...values) {
  return values.find((value) => typeof value === 'string' && value.length > 0);
}

/** Cuentas por rol para staging. Reutiliza secretos existentes cuando aplica. */
export function roleAccounts(env = process.env) {
  return [
    {
      role: 'admin',
      email: firstNonEmpty(env.A11Y_ADMIN_EMAIL, env.E2E_ADMIN_EMAIL),
      password: firstNonEmpty(env.A11Y_ADMIN_PASSWORD, env.E2E_ADMIN_PASSWORD),
    },
    {
      role: 'user',
      email: firstNonEmpty(env.A11Y_USER_EMAIL, env.E2E_SECURITY_USER_B_EMAIL),
      password: firstNonEmpty(
        env.A11Y_USER_PASSWORD,
        env.E2E_SECURITY_USER_B_PASSWORD
      ),
    },
    {
      role: 'manager',
      email: firstNonEmpty(env.A11Y_MANAGER_EMAIL, env.E2E_MANAGER_EMAIL),
      password: firstNonEmpty(
        env.A11Y_MANAGER_PASSWORD,
        env.E2E_MANAGER_PASSWORD
      ),
    },
  ];
}

/** Fail-closed: sin credenciales para todos los roles no hay auditoría. */
export function requireRoleAccounts(env = process.env) {
  const accounts = roleAccounts(env);
  const missing = [];
  for (const account of accounts) {
    if (!account.email) missing.push(`${account.role}: email`);
    if (!account.password) missing.push(`${account.role}: password`);
  }
  if (missing.length > 0) {
    throw new Error(
      `Credenciales de staging faltantes para la auditoría a11y: ${missing.join(', ')}`
    );
  }
  return accounts;
}

/** Plan completo: páginas públicas anónimas + páginas clave por rol. */
export function buildAuditPlan(env = process.env) {
  const accounts = requireRoleAccounts(env);
  const targets = [
    ...PUBLIC_PAGES.map((page) => ({
      id: `anonymous-${page.slug}`,
      role: 'anonymous',
      auth: false,
      slug: page.slug,
      path: page.path,
    })),
    ...accounts.flatMap((account) =>
      AUTHENTICATED_PAGES.map((page) => ({
        id: `${account.role}-${page.slug}`,
        role: account.role,
        auth: true,
        slug: page.slug,
        path: page.path,
      }))
    ),
  ];
  return { accounts, targets };
}

/** Huellas estables (`url::regla::selector`) equivalentes al baseline Stage 4. */
export function buildViolationFingerprints(url, violations = []) {
  const fingerprints = [];
  for (const violation of violations) {
    const nodes =
      Array.isArray(violation.nodes) && violation.nodes.length
        ? violation.nodes
        : [{}];
    for (const node of nodes) {
      fingerprints.push(fingerprint(url, violation, node));
    }
  }
  return [...new Set(fingerprints)].sort();
}

/** Checklist manual WCAG 2.2 AA: se reporta, nunca bloquea. */
export function buildManualChecklistReport() {
  return {
    version: 1,
    standard: 'WCAG 2.2 AA',
    blocking: false,
    note: 'Informe advisory hasta que un cliente o norma exija WCAG 2.2; axe-core solo automatiza ~57% de los criterios.',
    items: MANUAL_CHECKLIST_2_2,
  };
}
