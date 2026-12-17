import {
  combineLocalDateAndTime,
  combineZoneDateAndTime,
  formatDisplayDateTime,
  formatDueDateForInput,
  formatPickerDateLabel,
  formatPickerTimeLabel,
  isTaskOverdue,
  parseDueDateInput,
  splitIsoToLocalDateAndTime,
  splitIsoToZoneDateAndTime,
} from './dateTime';

describe('dateTime utilities', () => {
  it('parses local date-time and offset-aware ISO strings cleanly and round-trips', () => {
    const isoParsed = parseDueDateInput('2026-12-10T10:30:00+05:30');
    expect(isoParsed.ok).toBe(true);
    if (isoParsed.ok) {
      expect(isoParsed.iso).toBe('2026-12-10T05:00:00.000Z');
    }

    const localParsed = parseDueDateInput('2026-12-10 14:15');
    expect(localParsed.ok).toBe(true);
    if (localParsed.ok) {
      expect(formatDueDateForInput(localParsed.iso)).toBe('2026-12-10 14:15');
      const split = splitIsoToLocalDateAndTime(localParsed.iso);
      expect(split).toEqual({ date: '2026-12-10', time: '14:15' });
    }
  });

  it('combines and splits picker date and time parts with timezone preservation', () => {
    const localCombined = combineLocalDateAndTime('2026-12-20', '17:30');
    expect(localCombined.ok).toBe(true);
    if (localCombined.ok) {
      expect(splitIsoToLocalDateAndTime(localCombined.iso)).toEqual({
        date: '2026-12-20',
        time: '17:30',
      });
    }

    expect(combineLocalDateAndTime('', '17:30')).toEqual({
      ok: false,
      field: 'date',
      message: 'Due date is required',
    });
    expect(combineLocalDateAndTime('2026-12-20', '')).toEqual({
      ok: false,
      field: 'time',
      message: 'Due time is required',
    });

    const zoned = combineZoneDateAndTime('2026-12-10', '09:30', 'Asia/Kolkata');
    expect(zoned.ok).toBe(true);
    if (zoned.ok) {
      expect(zoned.utcIso).toBe('2026-12-10T04:00:00.000Z');
      expect(splitIsoToZoneDateAndTime(zoned.utcIso, 'Asia/Kolkata')).toEqual({
        date: '2026-12-10',
        time: '09:30',
      });
    }

    expect(formatPickerDateLabel('2026-12-10')).toBe('Thu, 10 Dec 2026');
    expect(formatPickerTimeLabel('09:05')).toBe('9:05 AM');
    expect(formatPickerTimeLabel('17:30')).toBe('5:30 PM');
    expect(formatPickerTimeLabel('00:00')).toBe('12:00 AM');
  });

  it('rejects invalid calendar dates and empty strings', () => {
    expect(parseDueDateInput('').ok).toBe(false);
    expect(parseDueDateInput('2026-02-30 10:00').ok).toBe(false);
    expect(parseDueDateInput('not-a-date').ok).toBe(false);
  });

  it('evaluates overdue boundary accurately across status and timestamps', () => {
    const nowMs = Date.parse('2026-12-10T12:00:00.000Z');
    expect(
      isTaskOverdue(
        { status: 'pending', dueDate: '2026-12-10T11:59:59.999Z' },
        nowMs,
      ),
    ).toBe(true);
    expect(
      isTaskOverdue(
        { status: 'in_progress', dueDate: '2026-12-10T12:00:00.000Z' },
        nowMs,
      ),
    ).toBe(false);
    expect(
      isTaskOverdue(
        { status: 'completed', dueDate: '2026-12-01T00:00:00.000Z' },
        nowMs,
      ),
    ).toBe(false);
    expect(isTaskOverdue({ status: 'pending', dueDate: null }, nowMs)).toBe(
      false,
    );
    expect(formatDisplayDateTime(null)).toBe('No due date');
  });
});
