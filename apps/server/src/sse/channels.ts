/**
 * SSE channel naming, validation and authorization.
 *
 * Known patterns:
 * - `user:<id>` — personal user channel; only the matching authenticated user.
 * - `event:<id>` — event channel; any authenticated user.
 * - `global` — broadcast channel; any authenticated user.
 */

const USER_CHANNEL_RE = /^user:(\d+)$/;
const EVENT_CHANNEL_RE = /^event:([a-zA-Z0-9_-]+)$/;

export const validateChannelName = (channel: string): boolean =>
  USER_CHANNEL_RE.test(channel) ||
  EVENT_CHANNEL_RE.test(channel) ||
  channel === 'global';

export const isChannelAuthorized = (
  channel: string,
  userId: number
): boolean => {
  const userMatch = USER_CHANNEL_RE.exec(channel);
  if (userMatch) {
    return Number(userMatch[1]) === Number(userId);
  }
  return EVENT_CHANNEL_RE.test(channel) || channel === 'global';
};

export interface ParsedChannels {
  channels: string[];
  error?: string;
  /** True when the channel is syntactically valid but not authorized for this user. */
  forbidden?: boolean;
}

/**
 * Parses and authorizes the requested channels.
 * Accepts a comma-separated string (or array from repeated query params).
 * Defaults to [`user:<userId>`, `global`] when no channels are requested.
 *
 * @param raw - `req.query.channels` value.
 * @param userId - Authenticated user id.
 * @returns Authorized channel list or an error message.
 */
export const parseChannels = (raw: unknown, userId: number): ParsedChannels => {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string' && raw.trim() !== ''
      ? raw.split(',')
      : [];
  const requested = list.map((c) => String(c).trim()).filter(Boolean);
  const candidates =
    requested.length > 0 ? requested : [`user:${userId}`, 'global'];

  const channels: string[] = [];
  for (const channel of candidates) {
    if (!validateChannelName(channel)) {
      return {
        channels: [],
        error: `Invalid channel: ${channel}`,
      };
    }
    if (!isChannelAuthorized(channel, userId)) {
      return {
        channels: [],
        error: `Forbidden channel: ${channel}`,
        forbidden: true,
      };
    }
    channels.push(channel);
  }
  return { channels };
};
