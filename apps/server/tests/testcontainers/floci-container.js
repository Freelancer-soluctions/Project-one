/**
 * Contenedor Floci efímero para la suite de integración AWS (change `ci-testcontainers`).
 *
 * Un único archivo exporta `setup` y `teardown`: Vitest carga este módulo como
 * `globalSetup` y ejecuta `teardown` al terminar la corrida (éxito o fallo), por
 * lo que ambos comparten el handle del contenedor sin archivos separados.
 *
 * La configuración `vitest.integration.config.js` registra este archivo SOLO
 * para corridas de integración; la config compartida no fuerza Docker en unit,
 * coverage, changed, regression ni prepush.
 */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { FlociContainer } from '@floci/testcontainers';

const require = createRequire(import.meta.url);
const {
  DOCKER_SOCKET,
  FlociGenericContainer,
  ControlPlane,
  shouldSetBaseUrl,
  tlsEnabled,
} = require('@floci/testcontainers/dist/core/index.js');

/** Imagen pineada, alineada con `ci-floci-dev-emulation` (compose dev-local/preview). */
export const FLOCI_IMAGE = 'floci/floci:1.5.31';
export const FLOCI_PORT = 4566;
export const HOST_PORT = 4566;
export const AWS_ENDPOINT_URL = 'http://localhost:4566';
const AWS_REGION = 'us-east-1';
const AWS_ACCESS_KEY_ID = 'test';
const AWS_SECRET_ACCESS_KEY = 'test';

let startedContainer = null;

/**
 * Extiende `FlociContainer` para fijar el mapeo estático `4566:4566`.
 *
 * `FlociBaseContainer.startContainer()` solo acepta puertos numéricos en
 * `withExposedPorts(...)`, que Testcontainers traduce a un puerto de host
 * dinámico. Testcontainers sí admite `PortWithBinding` (`{ container, host }`),
 * así que replicamos el armado del contenedor usando `FlociGenericContainer`
 * (la misma clase interna que usa Floci) con el binding fijo.
 */
class FixedPortFlociContainer extends FlociContainer {
  async startContainer() {
    const bindMounts = [];
    const socket = this.getDockerSocketMount();
    if (socket) {
      bindMounts.push({ source: socket, target: DOCKER_SOCKET, mode: 'rw' });
    }
    bindMounts.push(...this.extraBindMounts());

    const env = await this.environmentAtStart();
    const controlPlane = new ControlPlane(this.descriptor);
    const baseUrlInjection = shouldSetBaseUrl(this.descriptor, env)
      ? { env }
      : undefined;

    const container = new FlociGenericContainer(
      this.image,
      this.descriptor,
      baseUrlInjection
    )
      .withExposedPorts({ container: FLOCI_PORT, host: HOST_PORT })
      .withEnvironment(env)
      .withBindMounts(bindMounts)
      .withWaitStrategy(
        this.readinessWait(env, controlPlane, baseUrlInjection)
      );

    return {
      container: await container.start(),
      network: undefined,
      controlPlane,
      tlsEnabled: tlsEnabled(this.descriptor, env),
    };
  }
}

function assertDockerAvailable() {
  const result = spawnSync('docker', ['info'], {
    encoding: 'utf8',
    timeout: 15000,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  if (result.error || result.status !== 0) {
    const raw =
      result.error?.message ??
      result.stderr ??
      result.stdout ??
      'Docker no responde';
    const detail = String(raw).trim().slice(0, 500);
    throw new Error(
      '[aws-testcontainers] Docker es requerido para los tests AWS — arranca Docker Desktop/Engine. ' +
        `Los tests NO se omiten para evitar un verde falso. Detalle: ${detail}`
    );
  }
}

function assertPortAvailable(port) {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.once('error', (error) => {
      if (error.code === 'EADDRINUSE') {
        reject(
          new Error(
            `[aws-testcontainers] El puerto ${port} ya está ocupado (probablemente por el servicio floci del compose dev-local). ` +
              'Ejecuta `docker compose stop floci` antes de correr los tests AWS. ' +
              `Detalle: ${error.message}`
          )
        );
        return;
      }
      reject(
        new Error(
          `[aws-testcontainers] No se pudo verificar el puerto ${port}: ${error.message}`
        )
      );
    });
    server.once('listening', () => {
      server.close(() => resolve());
    });
    server.listen(port, '127.0.0.1');
  });
}

function assertPinnedImage(containerId) {
  if (!containerId) return;
  const inspect = spawnSync(
    'docker',
    ['inspect', '--format', '{{.Config.Image}}', containerId],
    { encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'pipe'] }
  );
  if (inspect.status !== 0) {
    throw new Error(
      `[aws-testcontainers] No se pudo inspeccionar el contenedor Floci para verificar la imagen pineada: ${
        String(inspect.stderr || inspect.error?.message || '').trim() ||
        'docker inspect falló'
      }`
    );
  }
  const image = String(inspect.stdout || '').trim();
  if (image !== FLOCI_IMAGE) {
    throw new Error(
      `[aws-testcontainers] Imagen Floci inesperada: se esperaba ${FLOCI_IMAGE} y se obtuvo ${image}`
    );
  }
}

/** Arranca el contenedor Floci una vez por corrida (globalSetup). */
export async function setup() {
  // El conflicto de puerto se detecta primero para dar una acción concreta
  // (`docker compose stop floci`) incluso si además Docker está caído.
  await assertPortAvailable(HOST_PORT);
  assertDockerAvailable();

  const floci = new FixedPortFlociContainer(FLOCI_IMAGE)
    .withEnv('FLOCI_STORAGE_MODE', 'memory')
    .withEnv('FLOCI_DEFAULT_REGION', AWS_REGION)
    .withoutDockerSocket();

  try {
    startedContainer = await floci.start();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (
      /port is already allocated|address already in use|bind/i.test(message)
    ) {
      throw new Error(
        `[aws-testcontainers] El puerto ${HOST_PORT} ya está ocupado. ` +
          'Ejecuta `docker compose stop floci` antes de correr los tests AWS. ' +
          `Detalle: ${message}`
      );
    }
    throw new Error(
      '[aws-testcontainers] Docker es requerido para los tests AWS — arranca Docker Desktop/Engine. ' +
        `No se pudo arrancar el contenedor Floci (${FLOCI_IMAGE}). Detalle: ${message}`
    );
  }

  assertPinnedImage(startedContainer.container?.getId?.());

  if (startedContainer.getEndpoint() !== AWS_ENDPOINT_URL) {
    const endpoint = startedContainer.getEndpoint();
    await teardown();
    throw new Error(
      `[aws-testcontainers] El contenedor Floci no quedó en ${AWS_ENDPOINT_URL} (endpoint obtenido: ${endpoint})`
    );
  }

  process.env.AWS_ENDPOINT_URL = AWS_ENDPOINT_URL;
  process.env.AWS_ACCESS_KEY_ID = AWS_ACCESS_KEY_ID;
  process.env.AWS_SECRET_ACCESS_KEY = AWS_SECRET_ACCESS_KEY;
  process.env.AWS_REGION = AWS_REGION;
}

/** Derriba el contenedor Floci al final de la corrida (mismo módulo que `setup`). */
export async function teardown() {
  const container = startedContainer;
  startedContainer = null;
  if (container) {
    await container.stop();
  }
}

/** Handle arrancado; expuesto para diagnóstico/pruebas del ciclo de vida. */
export function getStartedContainer() {
  return startedContainer;
}
