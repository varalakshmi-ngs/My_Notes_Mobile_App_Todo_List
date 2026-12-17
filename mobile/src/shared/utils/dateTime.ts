import { DateTime, IANAZone } from 'luxon';

const LOCAL_DATETIME_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/;
const OFFSET_ISO_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function formatOffsetIso(date: Date): string {
  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absOffset = Math.abs(offsetMinutes);
  const offsetHours = Math.floor(absOffset / 60);
  const offsetMins = absOffset % 60;

  return (
    `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(
      date.getDate(),
    )}` +
    `T${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(
      date.getSeconds(),
    )}` +
    `${sign}${pad2(offsetHours)}:${pad2(offsetMins)}`
  );
}

export function parseDueDateInput(
  raw: string,
): { ok: true; iso: string } | { ok: false; message: string } {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: false, message: 'Due date cannot be blank' };
  }

  if (OFFSET_ISO_PATTERN.test(trimmed)) {
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      return { ok: false, message: 'Enter a valid date and time' };
    }
    return { ok: true, iso: parsed.toISOString() };
  }

  const localMatch = LOCAL_DATETIME_PATTERN.exec(trimmed);
  if (localMatch === null) {
    return {
      ok: false,
      message: 'Use YYYY-MM-DD HH:mm (local) or ISO-8601 with timezone offset',
    };
  }

  const year = Number.parseInt(localMatch[1] ?? '', 10);
  const month = Number.parseInt(localMatch[2] ?? '', 10);
  const day = Number.parseInt(localMatch[3] ?? '', 10);
  const hasTime = localMatch[4] !== undefined;
  const hour = hasTime ? Number.parseInt(localMatch[4] ?? '0', 10) : 23;
  const minute = hasTime ? Number.parseInt(localMatch[5] ?? '0', 10) : 59;
  const second =
    localMatch[6] !== undefined ? Number.parseInt(localMatch[6], 10) : 0;

  const candidate = new Date(year, month - 1, day, hour, minute, second, 0);
  if (
    Number.isNaN(candidate.getTime()) ||
    candidate.getFullYear() !== year ||
    candidate.getMonth() !== month - 1 ||
    candidate.getDate() !== day ||
    candidate.getHours() !== hour ||
    candidate.getMinutes() !== minute
  ) {
    return { ok: false, message: 'Enter a valid calendar date and time' };
  }

  return { ok: true, iso: formatOffsetIso(candidate) };
}

export function formatDueDateForInput(isoString: string | null): string {
  if (isoString === null) {
    return '';
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(
    date.getDate(),
  )} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

const DATE_PART_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_PART_PATTERN = /^(\d{2}):(\d{2})$/;

export function splitIsoToLocalDateAndTime(isoString: string | null): {
  date: string;
  time: string;
} {
  if (isoString === null) {
    return { date: '', time: '' };
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return { date: '', time: '' };
  }
  return {
    date: `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(
      date.getDate(),
    )}`,
    time: `${pad2(date.getHours())}:${pad2(date.getMinutes())}`,
  };
}

export function combineLocalDateAndTime(
  datePart: string,
  timePart: string,
):
  | { ok: true; iso: string }
  | { ok: false; field: 'date' | 'time'; message: string } {
  const dateTrimmed = datePart.trim();
  const timeTrimmed = timePart.trim();

  if (dateTrimmed.length === 0) {
    return { ok: false, field: 'date', message: 'Due date is required' };
  }
  if (timeTrimmed.length === 0) {
    return { ok: false, field: 'time', message: 'Due time is required' };
  }

  const dateMatch = DATE_PART_PATTERN.exec(dateTrimmed);
  if (dateMatch === null) {
    return {
      ok: false,
      field: 'date',
      message: 'Select a valid calendar date',
    };
  }
  const timeMatch = TIME_PART_PATTERN.exec(timeTrimmed);
  if (timeMatch === null) {
    return { ok: false, field: 'time', message: 'Select a valid time' };
  }

  const year = Number.parseInt(dateMatch[1] ?? '', 10);
  const month = Number.parseInt(dateMatch[2] ?? '', 10);
  const day = Number.parseInt(dateMatch[3] ?? '', 10);
  const hour = Number.parseInt(timeMatch[1] ?? '', 10);
  const minute = Number.parseInt(timeMatch[2] ?? '', 10);

  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return { ok: false, field: 'time', message: 'Select a valid time' };
  }

  const candidate = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (
    Number.isNaN(candidate.getTime()) ||
    candidate.getFullYear() !== year ||
    candidate.getMonth() !== month - 1 ||
    candidate.getDate() !== day ||
    candidate.getHours() !== hour ||
    candidate.getMinutes() !== minute
  ) {
    return {
      ok: false,
      field: 'date',
      message: 'Select a valid calendar date',
    };
  }

  return { ok: true, iso: formatOffsetIso(candidate) };
}

export function splitIsoToZoneDateAndTime(
  isoString: string | null,
  timezone: string,
): { date: string; time: string } {
  if (isoString === null) {
    return { date: '', time: '' };
  }
  const dt = DateTime.fromISO(isoString, { zone: 'utc' }).setZone(
    isValidIanaTimezone(timezone) ? timezone : 'UTC',
  );
  if (!dt.isValid) {
    return { date: '', time: '' };
  }
  return {
    date: dt.toFormat('yyyy-MM-dd'),
    time: dt.toFormat('HH:mm'),
  };
}

export function combineZoneDateAndTime(
  datePart: string,
  timePart: string,
  timezone: string,
):
  | { ok: true; iso: string; utcIso: string }
  | { ok: false; field: 'date' | 'time' | 'timezone'; message: string } {
  if (!isValidIanaTimezone(timezone)) {
    return {
      ok: false,
      field: 'timezone',
      message: 'Enter a valid IANA timezone (e.g. Asia/Kolkata)',
    };
  }

  const dateTrimmed = datePart.trim();
  const timeTrimmed = timePart.trim();

  if (dateTrimmed.length === 0) {
    return { ok: false, field: 'date', message: 'Reminder date is required' };
  }
  if (timeTrimmed.length === 0) {
    return { ok: false, field: 'time', message: 'Reminder time is required' };
  }

  const dateMatch = DATE_PART_PATTERN.exec(dateTrimmed);
  if (dateMatch === null) {
    return {
      ok: false,
      field: 'date',
      message: 'Select a valid calendar date',
    };
  }
  const timeMatch = TIME_PART_PATTERN.exec(timeTrimmed);
  if (timeMatch === null) {
    return { ok: false, field: 'time', message: 'Select a valid time' };
  }

  const year = Number.parseInt(dateMatch[1] ?? '', 10);
  const month = Number.parseInt(dateMatch[2] ?? '', 10);
  const day = Number.parseInt(dateMatch[3] ?? '', 10);
  const hour = Number.parseInt(timeMatch[1] ?? '', 10);
  const minute = Number.parseInt(timeMatch[2] ?? '', 10);

  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return { ok: false, field: 'time', message: 'Select a valid time' };
  }

  const dt = DateTime.fromObject(
    { year, month, day, hour, minute, second: 0, millisecond: 0 },
    { zone: timezone.trim() },
  );
  if (!dt.isValid) {
    return {
      ok: false,
      field: 'date',
      message: 'Select a valid date and time in the selected timezone',
    };
  }

  const iso = dt.toISO();
  const utcIso = dt.toUTC().toISO();
  if (iso === null || utcIso === null) {
    return {
      ok: false,
      field: 'date',
      message: 'Unable to resolve schedule timestamp',
    };
  }
  return { ok: true, iso, utcIso };
}

export function formatPickerDateLabel(datePart: string): string {
  const match = DATE_PART_PATTERN.exec(datePart.trim());
  if (match === null) {
    return '';
  }
  const year = Number.parseInt(match[1] ?? '', 10);
  const month = Number.parseInt(match[2] ?? '', 10);
  const day = Number.parseInt(match[3] ?? '', 10);
  const dt = DateTime.fromObject({ year, month, day });
  if (!dt.isValid) {
    return datePart;
  }
  return dt.toFormat('ccc, d LLL yyyy');
}

export function formatPickerTimeLabel(timePart: string): string {
  const match = TIME_PART_PATTERN.exec(timePart.trim());
  if (match === null) {
    return '';
  }
  const hour = Number.parseInt(match[1] ?? '', 10);
  const minute = Number.parseInt(match[2] ?? '', 10);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return timePart;
  }
  const period = hour >= 12 ? 'PM' : 'AM';
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${hour12}:${pad2(minute)} ${period}`;
}

export function formatDisplayDateTime(isoString: string | null): string {
  if (isoString === null) {
    return 'No due date';
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function isTaskOverdue(
  task: { status: string; dueDate: string | null },
  nowMs: number = Date.now(),
): boolean {
  if (task.status === 'completed' || task.dueDate === null) {
    return false;
  }
  const dueMs = Date.parse(task.dueDate);
  return !Number.isNaN(dueMs) && dueMs < nowMs;
}

export function getDeviceTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (typeof tz === 'string' && tz.length > 0 && isValidIanaTimezone(tz)) {
      return tz;
    }
  } catch {
    // Fallback to UTC
  }
  return 'UTC';
}

export function isValidIanaTimezone(timezone: string): boolean {
  const trimmed = timezone.trim();
  if (trimmed.length === 0 || trimmed.length > 64) {
    return false;
  }
  if (trimmed !== 'UTC' && !trimmed.includes('/')) {
    return false;
  }
  if (/[+\s]/.test(trimmed)) {
    return false;
  }
  return IANAZone.isValidZone(trimmed);
}

export function parseReminderScheduleInput(
  rawInput: string,
  timezone: string,
): { ok: true; iso: string; utcIso: string } | { ok: false; message: string } {
  if (!isValidIanaTimezone(timezone)) {
    return {
      ok: false,
      message: 'Enter a valid IANA timezone (e.g. Asia/Kolkata)',
    };
  }

  const trimmed = rawInput.trim();
  if (trimmed.length === 0) {
    return { ok: false, message: 'Schedule date and time is required' };
  }

  if (OFFSET_ISO_PATTERN.test(trimmed)) {
    const dt = DateTime.fromISO(trimmed, { setZone: true });
    if (!dt.isValid) {
      return { ok: false, message: 'Enter a valid date and time' };
    }
    const utcIso = dt.toUTC().toISO();
    const offsetIso = dt.setZone(timezone).toISO();
    if (utcIso === null || offsetIso === null) {
      return { ok: false, message: 'Unable to convert schedule timestamp' };
    }
    return { ok: true, iso: offsetIso, utcIso };
  }

  const normalized = trimmed.replace(' ', 'T');
  const format =
    normalized.length === 16 ? "yyyy-MM-dd'T'HH:mm" : "yyyy-MM-dd'T'HH:mm:ss";
  const dt = DateTime.fromFormat(normalized, format, { zone: timezone });
  if (!dt.isValid) {
    return {
      ok: false,
      message:
        'Use YYYY-MM-DD HH:mm (in selected timezone) or ISO-8601 with offset',
    };
  }

  const iso = dt.toISO();
  const utcIso = dt.toUTC().toISO();
  if (iso === null || utcIso === null) {
    return { ok: false, message: 'Unable to resolve schedule timestamp' };
  }
  return { ok: true, iso, utcIso };
}

export function formatReminderInputFromIso(
  isoString: string | null,
  timezone: string,
): string {
  if (isoString === null) {
    return '';
  }
  const dt = DateTime.fromISO(isoString, { zone: 'utc' }).setZone(
    isValidIanaTimezone(timezone) ? timezone : 'UTC',
  );
  if (!dt.isValid) {
    return '';
  }
  return dt.toFormat('yyyy-MM-dd HH:mm');
}

export function formatReminderScheduleDisplay(
  isoString: string,
  timezone: string,
): string {
  const zone = isValidIanaTimezone(timezone) ? timezone : getDeviceTimezone();
  const dt = DateTime.fromISO(isoString, { zone: 'utc' }).setZone(zone);
  if (!dt.isValid) {
    return isoString;
  }
  return `${dt.toLocaleString(DateTime.DATETIME_MED)} (${zone})`;
}

export function formatFriendlyReminderTime(
  isoString: string,
  timezone: string,
  repeatRule?: string,
): string {
  const zone = isValidIanaTimezone(timezone) ? timezone : getDeviceTimezone();
  const deviceZone = getDeviceTimezone();
  const dt = DateTime.fromISO(isoString, { zone: 'utc' }).setZone(zone);
  if (!dt.isValid) {
    return isoString;
  }
  const timeStr = dt.toFormat('h:mm a');
  const localNow = DateTime.local();
  const sameOffset = dt.offset === localNow.offset;
  const zoneSuffix =
    !sameOffset && zone !== deviceZone ? ` (${zone})` : '';
  const upperRule = repeatRule?.trim().toUpperCase();

  if (upperRule === 'DAILY') {
    return `Daily at ${timeStr}${zoneSuffix}`;
  }

  const nowInZone = DateTime.now().setZone(zone);
  if (dt.hasSame(nowInZone, 'day')) {
    return `Today, ${timeStr}${zoneSuffix}`;
  }
  if (dt.hasSame(nowInZone.plus({ days: 1 }), 'day')) {
    return `Tomorrow, ${timeStr}${zoneSuffix}`;
  }
  if (dt.hasSame(nowInZone.minus({ days: 1 }), 'day')) {
    return `Yesterday, ${timeStr}${zoneSuffix}`;
  }
  return `${dt.toFormat('ccc, LLL d · h:mm a')}${zoneSuffix}`;
}

const WEEKDAY_LABELS: Record<string, string> = {
  MO: 'Mon',
  TU: 'Tue',
  WE: 'Wed',
  TH: 'Thu',
  FR: 'Fri',
  SA: 'Sat',
  SU: 'Sun',
};

export function formatRepeatRuleLabel(repeatRule: string): string {
  const upper = repeatRule.trim().toUpperCase();
  if (upper === 'NONE') {
    return 'One-time';
  }
  if (upper === 'DAILY') {
    return 'Daily';
  }
  if (upper === 'WEEKLY') {
    return 'Weekly';
  }
  if (upper.startsWith('WEEKLY:')) {
    const days = upper
      .slice('WEEKLY:'.length)
      .split(',')
      .map(code => WEEKDAY_LABELS[code] ?? code);
    return `Weekly (${days.join(', ')})`;
  }
  if (upper === 'MONTHLY') {
    return 'Monthly';
  }
  if (upper === 'YEARLY') {
    return 'Yearly';
  }
  return repeatRule;
}
