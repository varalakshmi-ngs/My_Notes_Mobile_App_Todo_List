import {
  formatReminderInputFromIso,
  formatReminderScheduleDisplay,
  formatRepeatRuleLabel,
  getDeviceTimezone,
  isValidIanaTimezone,
  parseReminderScheduleInput,
} from './dateTime';

describe('Phase 4 mobile reminder date, timezone, and repeat utilities', () => {
  it('validates IANA timezones and resolves device timezone safely', () => {
    expect(isValidIanaTimezone('Asia/Kolkata')).toBe(true);
    expect(isValidIanaTimezone('America/New_York')).toBe(true);
    expect(isValidIanaTimezone('UTC')).toBe(true);
    expect(isValidIanaTimezone('Invalid/Zone')).toBe(false);
    expect(isValidIanaTimezone('UTC+5')).toBe(false);
    expect(getDeviceTimezone().length).toBeGreaterThan(0);
  });

  it('parses local schedule input in explicit IANA timezone into offset ISO and UTC ISO across DST', () => {
    // 2027-03-14 09:00 in America/New_York is EDT (-04:00) -> 13:00Z
    const parsed = parseReminderScheduleInput(
      '2027-03-14 09:00',
      'America/New_York',
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.utcIso).toBe('2027-03-14T13:00:00.000Z');
      expect(parsed.iso).toContain('-04:00');
    }

    // Invalid calendar date rejected
    const invalidDate = parseReminderScheduleInput(
      '2027-02-30 09:00',
      'America/New_York',
    );
    expect(invalidDate.ok).toBe(false);

    // Invalid timezone rejected
    const invalidTz = parseReminderScheduleInput(
      '2027-03-14 09:00',
      'Mars/Phobos',
    );
    expect(invalidTz.ok).toBe(false);
  });

  it('formats schedule input, explicit timezone display, and repeat rule labels', () => {
    expect(
      formatReminderInputFromIso('2026-12-10T05:00:00.000Z', 'Asia/Kolkata'),
    ).toBe('2026-12-10 10:30');
    expect(
      formatReminderScheduleDisplay('2026-12-10T05:00:00.000Z', 'Asia/Kolkata'),
    ).toContain('Asia/Kolkata');

    expect(formatRepeatRuleLabel('NONE')).toBe('One-time');
    expect(formatRepeatRuleLabel('DAILY')).toBe('Daily');
    expect(formatRepeatRuleLabel('WEEKLY:MO,WE,FR')).toBe(
      'Weekly (Mon, Wed, Fri)',
    );
    expect(formatRepeatRuleLabel('MONTHLY')).toBe('Monthly');
  });
});
