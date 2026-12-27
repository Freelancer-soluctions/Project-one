import { afterAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import {
  CreateSecretCommand,
  DeleteSecretCommand,
  GetSecretValueCommand,
  SecretsManagerClient,
} from '@aws-sdk/client-secrets-manager';

const endpoint = process.env.AWS_ENDPOINT_URL ?? 'http://localhost:4566';
const region = process.env.AWS_REGION ?? 'us-east-1';
const credentials = {
  accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? 'test',
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? 'test',
};

// Smoke test vía SDK directo: `loadSecrets()` (src/config/aws/secrets.ts) es
// código muerto hoy (ningún archivo de la app la importa). Cuando exista un
// consumidor real, ampliar este test al path completo de la app — el cliente
// de Secrets Manager ya respeta `AWS_ENDPOINT_URL` sin cambios de código.
const secretsManager = new SecretsManagerClient({
  endpoint,
  region,
  credentials,
});

const secretName = `projectone/test/floci-${randomUUID()}`;
const secretString = JSON.stringify({
  FLOCI_CONN: 'dummy-test-connection',
  FLOCI_AUTH: 'dummy-test-key',
});
let secretCreated = false;

describe('Secrets Manager smoke contra Floci', () => {
  afterAll(async () => {
    if (secretCreated) {
      try {
        await secretsManager.send(
          new DeleteSecretCommand({
            SecretId: secretName,
            ForceDeleteWithoutRecovery: true,
          })
        );
      } catch {
        // Cleanup best-effort: el contenedor es efímero y se derriba al final.
      }
    }
    secretsManager.destroy();
  });

  it('crea y lee un secret', async () => {
    await secretsManager.send(
      new CreateSecretCommand({
        Name: secretName,
        SecretString: secretString,
      })
    );
    secretCreated = true;

    const response = await secretsManager.send(
      new GetSecretValueCommand({ SecretId: secretName })
    );
    expect(response.SecretString).toBe(secretString);
  });
});
