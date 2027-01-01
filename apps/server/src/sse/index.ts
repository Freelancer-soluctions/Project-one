import { SseManager } from './SseManager.js';
import { createBusBridge, type BusBridge } from './busBridge.js';
import { SseRedisBridge } from './redisBridge.js';
import { getSseConfig } from './config.js';

let manager: SseManager | null = null;
let bridge: BusBridge | null = null;
let redisBridge: SseRedisBridge | null = null;

/** Lazily creates the process-wide SSE manager. */
export const getSseManager = (): SseManager => {
  if (!manager) manager = new SseManager();
  return manager;
};

/**
 * Wires notificationBus → SSE (and optional Redis Pub/Sub for multi-instance).
 * Idempotent; safe to call from tests and bootstrap.
 */
export const initializeSseBridges = async (): Promise<void> => {
  if (bridge) return;
  const sseManager = getSseManager();
  const { redisUrl } = getSseConfig();
  if (redisUrl) {
    redisBridge = new SseRedisBridge(sseManager, redisUrl);
    await redisBridge.start();
  }
  bridge = createBusBridge({ manager: sseManager, redisBridge });
  sseManager.startKeepAlive();
};

/** Disposes bridges and closes all open SSE streams (graceful shutdown). */
export const shutdownSse = async (): Promise<void> => {
  bridge?.dispose();
  bridge = null;
  await redisBridge?.stop();
  redisBridge = null;
  await manager?.shutdown();
  manager = null;
};

export { SseManager } from './SseManager.js';
export { issueSseTicket, verifySseTicket } from './auth.js';
export { parseChannels } from './channels.js';
