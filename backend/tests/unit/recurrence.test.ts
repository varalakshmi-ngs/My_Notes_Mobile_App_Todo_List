import { describe, expect, it } from 'vitest';
import {
  computeNextOccurrenceUtc,
  computeNextScheduleWithCatchUp,
  extractAnchorWallClock,
  isValidIanaTimezone,
  parseAndNormalizeRepeatRule,
  resolveWallClockToUtc,
} from '../../src/utils/recurrence.js';

describe('recurrence and timezone engine', () => {
  it('validates IANA timezones and normalizes repeat rules', () => {
    expect(isValidIanaTimezone('Asia/Kolkata')).toBe(true);
    expect(isValidIanaTimezone('America/New_York')).toBe(true);
    expect(isValidIanaTimezone('UTC')).toBe(true);
    expect(isValidIanaTimezone('Mars/Phobos')).toBe(false);
    expect(isValidIanaTimezone('UTC+05:30')).toBe(false);
    expect(isValidIanaTimezone('')).toBe(false);

    expect(parseAndNormalizeRepeatRule('none')).toEqual({ canonical: 'NONE', type: 'NONE' });
    expect(parseAndNormalizeRepeatRule('weekly:fr,mo,fr,we')).toEqual({
      canonical: 'WEEKLY:MO,WE,FR',
      type: 'WEEKLY',
      weekdays: ['MO', 'WE', 'FR'],
    });
    expect(parseAndNormalizeRepeatRule('WEEKLY:')).toBeNull();
    expect(parseAndNormalizeRepeatRule('HOURLY')).toBeNull();
  });

  it('converts local IANA input to UTC and preserves local wall-clock across DST shifts', () => {
    // 2027-03-13 09:00 EST (-05:00) -> 14:00Z; next day 2027-03-14 is EDT (-04:00) -> 13:00Z (still 09:00 local!)
    const startUtc = new Date('2027-03-13T14:00:00.000Z');
    const anchor = extractAnchorWallClock(startUtc, 'America/New_York');
    expect(anchor.localDateTime).toBe('2027-03-13T09:00');

    const nextUtc = computeNextOccurrenceUtc({
      afterUtc: startUtc,
      anchorLocalDateTime: anchor.localDateTime,
      timezone: 'America/New_York',
      repeatRule: 'DAILY',
    });
    expect(nextUtc?.toISOString()).toBe('2027-03-14T13:00:00.000Z');
  });

  it('clamps DST spring-forward gap times to gap-end (03:00 EDT)', () => {
    // 2027-03-14 02:00 jumps to 03:00 EDT in America/New_York; 02:30 does not exist -> 03:00 EDT = 07:00Z
    const resolved = resolveWallClockToUtc(2027, 3, 14, 2, 30, 'America/New_York');
    expect(resolved.toISOString()).toBe('2027-03-14T07:00:00.000Z');
  });

  it('fires DST fall-back repeated wall-clock time once on the first (earlier/DST) occurrence', () => {
    // 2026-11-01 01:30 occurs twice in America/New_York: 05:30Z (EDT -04:00) and 06:30Z (EST -05:00)
    const resolved = resolveWallClockToUtc(2026, 11, 1, 1, 30, 'America/New_York');
    expect(resolved.toISOString()).toBe('2026-11-01T05:30:00.000Z');

    // Next daily occurrence after 05:30Z is 2026-11-02 01:30 EST = 06:30Z (never 06:30Z on Nov 1)
    const nextUtc = computeNextOccurrenceUtc({
      afterUtc: resolved,
      anchorLocalDateTime: '2026-10-31T01:30',
      timezone: 'America/New_York',
      repeatRule: 'DAILY',
    });
    expect(nextUtc?.toISOString()).toBe('2026-11-02T06:30:00.000Z');
  });

  it('preserves month-end anchor day across short months and leap years', () => {
    const anchorLocalDateTime = '2027-01-31T09:00';
    const jan31Utc = resolveWallClockToUtc(2027, 1, 31, 9, 0, 'UTC');

    const feb28 = computeNextOccurrenceUtc({
      afterUtc: jan31Utc,
      anchorLocalDateTime,
      timezone: 'UTC',
      repeatRule: 'MONTHLY',
    });
    expect(feb28?.toISOString()).toBe('2027-02-28T09:00:00.000Z');

    const mar31 = computeNextOccurrenceUtc({
      afterUtc: feb28!,
      anchorLocalDateTime,
      timezone: 'UTC',
      repeatRule: 'MONTHLY',
    });
    expect(mar31?.toISOString()).toBe('2027-03-31T09:00:00.000Z');

    // Leap year 2028: Jan 31 -> Feb 29 -> Mar 31
    const jan31Leap = resolveWallClockToUtc(2028, 1, 31, 9, 0, 'UTC');
    const feb29Leap = computeNextOccurrenceUtc({
      afterUtc: jan31Leap,
      anchorLocalDateTime: '2028-01-31T09:00',
      timezone: 'UTC',
      repeatRule: 'MONTHLY',
    });
    expect(feb29Leap?.toISOString()).toBe('2028-02-29T09:00:00.000Z');

    // Yearly Feb 29 -> Feb 28 in non-leap 2029 -> Feb 29 in 2032
    const yearly2029 = computeNextOccurrenceUtc({
      afterUtc: feb29Leap!,
      anchorLocalDateTime: '2028-02-29T09:00',
      timezone: 'UTC',
      repeatRule: 'YEARLY',
    });
    expect(yearly2029?.toISOString()).toBe('2029-02-28T09:00:00.000Z');

    const yearly2032 = computeNextOccurrenceUtc({
      afterUtc: new Date('2031-03-01T00:00:00.000Z'),
      anchorLocalDateTime: '2028-02-29T09:00',
      timezone: 'UTC',
      repeatRule: 'YEARLY',
    });
    expect(yearly2032?.toISOString()).toBe('2032-02-29T09:00:00.000Z');
  });

  it('supports WEEKLY weekday masks and catches up at most once within 24h window', () => {
    const mon = new Date('2026-12-07T09:00:00.000Z'); // Monday
    const wed = computeNextOccurrenceUtc({
      afterUtc: mon,
      anchorLocalDateTime: '2026-12-07T09:00',
      timezone: 'UTC',
      repeatRule: 'WEEKLY:MO,WE,FR',
    });
    expect(wed?.toISOString()).toBe('2026-12-09T09:00:00.000Z');

    // Worker offline for 4 days (missed Dec 8, 9, 10, 11 09:00Z; now is Dec 11 12:00Z -> latest missed Dec 11 09:00Z is <=24h)
    const catchUp = computeNextScheduleWithCatchUp({
      afterUtc: new Date('2026-12-07T09:00:00.000Z'),
      now: new Date('2026-12-11T12:00:00.000Z'),
      anchorLocalDateTime: '2026-12-07T09:00',
      timezone: 'UTC',
      repeatRule: 'DAILY',
      catchUpWindowMs: 24 * 60 * 60 * 1000,
    });
    expect(catchUp?.toISOString()).toBe('2026-12-11T09:00:00.000Z');

    // If now is Dec 11 12:00Z and weekly reminder missed Dec 9 (48h ago > 24h), skip to Dec 16
    const skipStale = computeNextScheduleWithCatchUp({
      afterUtc: new Date('2026-12-02T09:00:00.000Z'),
      now: new Date('2026-12-11T12:00:00.000Z'),
      anchorLocalDateTime: '2026-12-02T09:00',
      timezone: 'UTC',
      repeatRule: 'WEEKLY',
      catchUpWindowMs: 24 * 60 * 60 * 1000,
    });
    expect(skipStale?.toISOString()).toBe('2026-12-16T09:00:00.000Z');
  });
});
