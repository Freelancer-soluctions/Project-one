import jwt from 'jsonwebtoken';
import { requireEnv } from '../config/dotenv.js';
import { getSseConfig } from './config.js';

export interface SseTicketPayload {
  userId: number;
  purpose: 'sse';
}

/**
 * Issues a short-lived signed ticket for the SSE subscribe endpoint.
 *
 * EventSource cannot send Authorization headers, so the authenticated client
 * exchanges its access JWT for this ticket via `GET /api/v1/sse/ticket` and
 * passes it as a query parameter on `GET /api/v1/sse/subscribe`.
 */
export const issueSseTicket = (userId: number): string => {
  const { ticketTtlSeconds } = getSseConfig();
  return jwt.sign({ userId, purpose: 'sse' }, requireEnv('SECRETKEY'), {
    algorithm: 'HS256',
    issuer: 'mi-api',
    audience: 'mi-sse',
    expiresIn: ticketTtlSeconds,
  });
};

/**
 * Verifies an SSE ticket and returns the authenticated userId, or null when
 * the ticket is missing, expired, malformed or has the wrong purpose.
 */
export const verifySseTicket = (ticket: unknown): number | null => {
  if (typeof ticket !== 'string' || ticket.trim() === '') return null;
  try {
    const decoded = jwt.verify(ticket, requireEnv('SECRETKEY'), {
      algorithms: ['HS256'],
      issuer: 'mi-api',
      audience: 'mi-sse',
    });
    if (typeof decoded === 'string' || decoded === null) return null;
    const payload = decoded as Partial<SseTicketPayload>;
    if (payload.purpose !== 'sse') return null;
    const userId = Number(payload.userId);
    return Number.isInteger(userId) && userId > 0 ? userId : null;
  } catch {
    return null;
  }
};

/** Ticket TTL in seconds (exposed to clients for scheduling refresh). */
export const getSseTicketTtlSeconds = (): number =>
  getSseConfig().ticketTtlSeconds;
