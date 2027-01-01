import { describe, it, expect } from 'vitest';

import { createEventsDialogSchema } from './schema';

const baseBody = {
  title: 'Evento',
  description: 'Descripción',
  startTime: '09:00',
  endTime: '10:00',
  eventDate: new Date('2026-01-15T12:00:00'),
  type: 'C01',
  modality: 'ONLINE',
  meetingUrl: 'https://example.com/meeting',
};

describe('events schema – speaker optional (Unit)', () => {
  it('accepts an event without speaker', () => {
    const result = createEventsDialogSchema(false).safeParse(baseBody);
    expect(result.success).toBe(true);
  });

  it('accepts an empty speaker string', () => {
    const result = createEventsDialogSchema(false).safeParse({
      ...baseBody,
      speaker: '',
    });
    expect(result.success).toBe(true);
  });

  it('accepts a provided speaker', () => {
    const result = createEventsDialogSchema(false).safeParse({
      ...baseBody,
      speaker: 'Ana Pérez',
    });
    expect(result.success).toBe(true);
  });

  it('rejects a speaker longer than 50 characters', () => {
    const result = createEventsDialogSchema(false).safeParse({
      ...baseBody,
      speaker: 'A'.repeat(51),
    });
    expect(result.success).toBe(false);
  });

  it('accepts a speaker of exactly 50 characters', () => {
    const result = createEventsDialogSchema(false).safeParse({
      ...baseBody,
      speaker: 'A'.repeat(50),
    });
    expect(result.success).toBe(true);
  });

  it('rejects a title longer than 100 characters', () => {
    const result = createEventsDialogSchema(false).safeParse({
      ...baseBody,
      title: 'A'.repeat(101),
    });
    expect(result.success).toBe(false);
  });

  it('accepts a title of exactly 100 characters', () => {
    const result = createEventsDialogSchema(false).safeParse({
      ...baseBody,
      title: 'A'.repeat(100),
    });
    expect(result.success).toBe(true);
  });
});

describe('events schema – modality conditional fields (Unit)', () => {
  it('requires meetingUrl for ONLINE events on create', () => {
    const result = createEventsDialogSchema(false).safeParse({
      ...baseBody,
      meetingUrl: '',
    });
    expect(result.success).toBe(false);
  });

  it('requires location for IN_PERSON events on create', () => {
    const result = createEventsDialogSchema(false).safeParse({
      ...baseBody,
      modality: 'IN_PERSON',
      meetingUrl: undefined,
      location: '',
    });
    expect(result.success).toBe(false);
  });

  it('accepts IN_PERSON events with location on create', () => {
    const result = createEventsDialogSchema(false).safeParse({
      ...baseBody,
      modality: 'IN_PERSON',
      meetingUrl: undefined,
      location: 'Sala 1',
    });
    expect(result.success).toBe(true);
  });

  it('requires both meetingUrl and location for HYBRID events on create', () => {
    const missingLocation = createEventsDialogSchema(false).safeParse({
      ...baseBody,
      modality: 'HYBRID',
      meetingUrl: 'https://example.com/meeting',
      location: '',
    });
    const missingUrl = createEventsDialogSchema(false).safeParse({
      ...baseBody,
      modality: 'HYBRID',
      meetingUrl: undefined,
      location: 'Sala 1',
    });
    const both = createEventsDialogSchema(false).safeParse({
      ...baseBody,
      modality: 'HYBRID',
      meetingUrl: 'https://example.com/meeting',
      location: 'Sala 1',
    });
    expect(missingLocation.success).toBe(false);
    expect(missingUrl.success).toBe(false);
    expect(both.success).toBe(true);
  });

  it('requires location for IN_PERSON events in edit mode (aligned with backend)', () => {
    const result = createEventsDialogSchema(true).safeParse({
      ...baseBody,
      modality: 'IN_PERSON',
      meetingUrl: undefined,
      location: '',
    });
    expect(result.success).toBe(false);
  });

  it('requires both meetingUrl and location for HYBRID events in edit mode (aligned with backend)', () => {
    const withoutUrl = createEventsDialogSchema(true).safeParse({
      ...baseBody,
      modality: 'HYBRID',
      meetingUrl: undefined,
      location: 'Sala 1',
    });
    const withUrlOnly = createEventsDialogSchema(true).safeParse({
      ...baseBody,
      modality: 'HYBRID',
      meetingUrl: 'https://example.com/meeting',
      location: '',
    });
    const withBoth = createEventsDialogSchema(true).safeParse({
      ...baseBody,
      modality: 'HYBRID',
      meetingUrl: 'https://example.com/meeting',
      location: 'Sala 1',
    });
    expect(withoutUrl.success).toBe(false);
    expect(withUrlOnly.success).toBe(false);
    expect(withBoth.success).toBe(true);
  });
});
