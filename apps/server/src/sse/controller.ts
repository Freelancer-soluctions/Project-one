import type { Request, Response } from 'express';
import handleCatchErrorAsync from '../utils/responses&Errors/handleCatchErrorAsync.js';
import globalResponse from '../utils/responses&Errors/globalResponse.js';
import { parseChannels } from './channels.js';
import {
  getSseTicketTtlSeconds,
  issueSseTicket,
  verifySseTicket,
} from './auth.js';
import { getSseManager } from './index.js';
import { sseDeliveryErrorsTotal } from '../metrics.js';

/**
 * Exchanges an authenticated access token (verifyToken middleware) for a
 * short-lived SSE ticket. GET avoids CSRF-protected state-changing methods.
 */
export const getSseTicket = handleCatchErrorAsync(
  async (req: Request, res: Response) => {
    const userId = req.userId as number | undefined;
    if (!userId) {
      sseDeliveryErrorsTotal.inc({ error_type: 'auth' });
      res.status(401).json({ message: 'Unauthorized' });
      return;
    }
    const ticket = issueSseTicket(Number(userId));
    globalResponse(res, 200, {
      ticket,
      expiresInSeconds: getSseTicketTtlSeconds(),
    });
  }
);

/**
 * Establishes the SSE stream. Auth uses the short-lived `ticket` query param
 * (EventSource cannot send Authorization headers).
 */
export const subscribe = handleCatchErrorAsync(
  async (req: Request, res: Response) => {
    const userId = verifySseTicket(req.query['ticket']);
    if (!userId) {
      sseDeliveryErrorsTotal.inc({ error_type: 'auth' });
      res.status(401).json({ message: 'Unauthorized' });
      return;
    }

    const parsed = parseChannels(req.query['channels'], userId);
    if (parsed.error) {
      sseDeliveryErrorsTotal.inc({ error_type: 'validation' });
      res.status(parsed.forbidden ? 403 : 400).json({ message: parsed.error });
      return;
    }

    const manager = getSseManager();
    if (!manager.canConnect(userId)) {
      sseDeliveryErrorsTotal.inc({ error_type: 'limit' });
      res.status(503).json({ message: 'Too many SSE connections' });
      return;
    }

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const lastEventIdRaw =
      req.headers['last-event-id'] ?? req.query['lastEventId'];
    const lastEventId = Number(lastEventIdRaw) || 0;

    manager.subscribe({
      res,
      userId,
      channels: parsed.channels,
      lastEventId,
    });
    manager.startKeepAlive();
  }
);
