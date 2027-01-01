import path from 'path';
import { fileURLToPath } from 'url';

import axios from 'axios';
import { PactV3, MatchersV3 } from '@pact-foundation/pact';
import { describe, it, expect } from 'vitest';

/**
 * Consumer tests (change `ci-contract-pact`, tasks 1.1/1.2).
 *
 * El cliente define el contrato de `GET /api/v1/events`, que consume para el
 * listado de eventos. Los pacts se escriben en `contracts/pacts/` (raíz del
 * monorepo) y se versionan: son el artefacto que verifica el proveedor en
 * Stage 4, sin Pact Broker (intra-workspace, design D1).
 *
 * Solo se contrata estado + `Content-Type`, no el shape completo del body: eso
 * lo cubre Schemathesis/`api-contract-linting` (ver docs/ci-cd/contract-pact.md).
 * El objetivo consumer-driven es que un cambio de status/content-type o un
 * endpoint roto rompa el contrato antes de llegar al cliente.
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACT_DIR = path.resolve(__dirname, '../../../contracts/pacts');

const provider = new PactV3({
  consumer: 'project-one-client',
  provider: 'project-one-server',
  dir: PACT_DIR,
  logLevel: 'warn',
});

const JSON_HEADER = MatchersV3.regex(
  'application/json.*',
  'application/json; charset=utf-8'
);

describe('contract: GET /api/v1/events', () => {
  it('devuelve 200 con un admin autenticado', async () => {
    provider
      .given('an authenticated admin exists')
      .uponReceiving('a request for events with a valid token')
      .withRequest({
        method: 'GET',
        path: '/api/v1/events',
        headers: {
          Authorization: MatchersV3.like('Bearer token'),
        },
      })
      .willRespondWith({
        status: 200,
        headers: { 'Content-Type': JSON_HEADER },
      });

    await provider.executeTest(async (mockServer) => {
      const response = await axios.get(`${mockServer.url}/api/v1/events`, {
        headers: { Authorization: 'Bearer token' },
        validateStatus: () => true,
      });

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toMatch(/^application\/json/);
    });
  });

  it('devuelve 401 sin sesión (el cliente debe refrescar o redirigir)', async () => {
    provider
      .given('no authenticated session')
      .uponReceiving('a request for events without a token')
      .withRequest({
        method: 'GET',
        path: '/api/v1/events',
      })
      .willRespondWith({
        status: 401,
        headers: { 'Content-Type': JSON_HEADER },
      });

    await provider.executeTest(async (mockServer) => {
      const response = await axios.get(`${mockServer.url}/api/v1/events`, {
        validateStatus: () => true,
      });

      expect(response.status).toBe(401);
      expect(response.headers['content-type']).toMatch(/^application\/json/);
    });
  });
});
