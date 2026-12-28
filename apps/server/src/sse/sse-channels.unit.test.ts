import { describe, it, expect } from 'vitest';
import {
  validateChannelName,
  isChannelAuthorized,
  parseChannels,
} from './channels.js';

describe('SSE channels – validation and authorization (Unit)', () => {
  it('recognizes user, event and global channel names', () => {
    expect(validateChannelName('user:7')).toBe(true);
    expect(validateChannelName('event:12')).toBe(true);
    expect(validateChannelName('global')).toBe(true);
    expect(validateChannelName('user:abc')).toBe(false);
    expect(validateChannelName('unknown')).toBe(false);
  });

  it('only authorizes a user channel for the same user', () => {
    expect(isChannelAuthorized('user:7', 7)).toBe(true);
    expect(isChannelAuthorized('user:8', 7)).toBe(false);
    expect(isChannelAuthorized('event:3', 7)).toBe(true);
    expect(isChannelAuthorized('global', 7)).toBe(true);
  });

  it('defaults to the personal channel plus global when none requested', () => {
    expect(parseChannels(undefined, 7)).toEqual({
      channels: ['user:7', 'global'],
    });
    expect(parseChannels('', 7)).toEqual({
      channels: ['user:7', 'global'],
    });
  });

  it('parses comma separated and array channels', () => {
    expect(parseChannels('user:7,event:2', 7)).toEqual({
      channels: ['user:7', 'event:2'],
    });
    expect(parseChannels(['user:7', 'global'], 7)).toEqual({
      channels: ['user:7', 'global'],
    });
  });

  it('rejects malformed channels', () => {
    const parsed = parseChannels('user:7,bad-channel', 7);
    expect(parsed.error).toContain('Invalid channel');
    expect(parsed.channels).toEqual([]);
  });

  it('rejects subscribing another user channel', () => {
    const parsed = parseChannels('user:8', 7);
    expect(parsed.error).toContain('Forbidden channel');
    expect(parsed.channels).toEqual([]);
  });
});
