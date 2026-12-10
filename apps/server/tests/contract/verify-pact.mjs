import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import jwt from 'jsonwebtoken';
import pact from '@pact-foundation/pact';

const { Verifier } = pact;

/**
 * Verificación del proveedor (change `ci-contract-pact`, tasks 2.1/2.2).
 *
 * Corre contra la imagen del Stage 3 (`transfer-package` → `docker load`, sin
 * rebuild) ya arrancada en `PACT_PROVIDER_URL`. Los pacts son artefactos
 * versionados (`contracts/pacts/`), no hay Pact Broker en este change (D1).
 *
 * Estados:
 *   - `an authenticated admin exists`: firma un JWT para `admin@gmail.com`
 *     (sembrado por `prisma/seed.ts`) e inyecta `Authorization` vía
 *     `requestFilter`.
 *   - `no authenticated session`: no inyecta nada; el servidor debe responder
 *     401.
 *
 * Genera JUnit (`PACT_JUNIT_PATH`) para la convención de evidencia: el
 * verificador de Pact no emite JUnit por sí mismo. Un fallo de verificación
 * escribe el JUnit en rojo y sale con exit 1 (blocking).
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../../../..');
const PACT_DIR = path.join(ROOT, 'contracts', 'pacts');
const REPORTS_DIR = path.join(__dirname, '..', '..', 'reports');
const JUNIT_PATH = process.env.PACT_JUNIT_PATH
  ? path.resolve(ROOT, process.env.PACT_JUNIT_PATH)
  : path.join(REPORTS_DIR, 'junit-contract-pact.xml');

const escapeXml = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');

function writeJUnit({ failure, durationMs }) {
  fs.mkdirSync(path.dirname(JUNIT_PATH), { recursive: true });
  const time = (durationMs / 1000).toFixed(3);
  const failureBody = failure
    ? `<failure message="Pact provider verification failed">${escapeXml(
        failure
      )}</failure>`
    : '';
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<testsuites name="contract-pact" tests="1" failures="${failure ? 1 : 0}">
  <testsuite name="pact-provider" tests="1" failures="${
    failure ? 1 : 0
  }" time="${time}">
    <testcase classname="contract.pact" name="verify provider against contracts/pacts" time="${time}">
      ${failureBody}
    </testcase>
  </testsuite>
</testsuites>
`;
  fs.writeFileSync(JUNIT_PATH, xml, 'utf8');
}

async function main() {
  const { PrismaClient } = await import('@prisma/client');
  const prisma = new PrismaClient();
  const started = Date.now();
  let failure = '';

  try {
    const admin = await prisma.users.findUnique({
      where: { email: 'admin@gmail.com' },
    });
    if (!admin) {
      throw new Error(
        'BD sin sembrar: falta admin@gmail.com (prisma db seed) para el estado autenticado'
      );
    }

    const secret = process.env.SECRETKEY;
    if (!secret) {
      throw new Error('SECRETKEY no está definido');
    }

    const token = jwt.sign({ id: admin.id }, secret, {
      algorithm: 'HS256',
      expiresIn: '15m',
      issuer: 'mi-api',
      audience: 'mi-front',
    });

    const pactFiles = fs
      .readdirSync(PACT_DIR)
      .filter((name) => name.endsWith('.json'))
      .map((name) => path.join(PACT_DIR, name));
    if (pactFiles.length === 0) {
      throw new Error(`No hay pacts en ${PACT_DIR}`);
    }

    const verifier = new Verifier({
      provider: 'project-one-server',
      providerBaseUrl: process.env.PACT_PROVIDER_URL || 'http://localhost:3000',
      pactUrls: pactFiles,
      logLevel: 'warn',
      // `requestFilter` es un handler Express (sin contexto de estado): el
      // pact autenticado envía `Authorization`, el anónimo no. Se sustituye el
      // placeholder por un JWT real solo cuando el consumidor declaró sesión.
      stateHandlers: {
        'an authenticated admin exists': () => Promise.resolve(),
        'no authenticated session': () => Promise.resolve(),
      },
      requestFilter: (req, _res, next) => {
        // Node normaliza los headers a minúsculas: asignar `Authorization`
        // dejaría el placeholder original y el servidor recibiría "Bearer token".
        if (req.headers.authorization) {
          req.headers.authorization = `Bearer ${token}`;
        }
        next();
      },
    });

    await verifier.verifyProvider();
  } catch (error) {
    failure = error?.stack || String(error);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
    writeJUnit({ failure, durationMs: Date.now() - started });
  }
}

await main();
