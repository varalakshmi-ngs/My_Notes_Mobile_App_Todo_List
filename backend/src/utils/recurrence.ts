import { DateTime, IANAZone } from 'luxon';

export const REPEAT_RULE_TYPES = ['NONE', 'DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'] as const;
export type RepeatRuleType = (typeof REPEAT_RULE_TYPES)[number];

export const WEEKDAY_CODES = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'] as const;
export type WeekdayCode = (typeof WEEKDAY_CODES)[number];

const WEEKDAY_CODE_TO_LUXON: Record<WeekdayCode, number> = {
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
  SU: 7,
};

const LUXON_TO_WEEKDAY_CODE: Record<number, WeekdayCode> = {
  1: 'MO',
  2: 'TU',
  3: 'WE',
  4: 'TH',
  5: 'FR',
  6: 'SA',
  7: 'SU',
};

export interface AnchorWallClock {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  localDateTime: string;
}

export interface ParsedRepeatRule {
  canonical: string;
  type: RepeatRuleType;
  weekdays?: WeekdayCode[];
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

export function parseAndNormalizeRepeatRule(raw: string): ParsedRepeatRule | null {
  const trimmed = raw.trim().toUpperCase();
  if (
    trimmed === 'NONE' ||
    trimmed === 'DAILY' ||
    trimmed === 'WEEKLY' ||
    trimmed === 'MONTHLY' ||
    trimmed === 'YEARLY'
  ) {
    return { canonical: trimmed, type: trimmed };
  }

  if (trimmed.startsWith('WEEKLY:')) {
    const daysPart = trimmed.slice('WEEKLY:'.length);
    if (daysPart.length === 0) {
      return null;
    }
    const tokens = daysPart.split(',').map((t) => t.trim());
    if (tokens.some((t) => !WEEKDAY_CODES.includes(t as WeekdayCode))) {
      return null;
    }
    const uniqueSet = new Set(tokens as WeekdayCode[]);
    const sorted = WEEKDAY_CODES.filter((code) => uniqueSet.has(code));
    if (sorted.length === 0) {
      return null;
    }
    return {
      canonical: `WEEKLY:${sorted.join(',')}`,
      type: 'WEEKLY',
      weekdays: sorted,
    };
  }

  return null;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function formatAnchorLocalDateTime(parts: {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}): string {
  return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}T${pad2(parts.hour)}:${pad2(parts.minute)}`;
}

export function parseAnchorLocalDateTime(anchorLocalDateTime: string): AnchorWallClock {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(anchorLocalDateTime);
  if (match === null) {
    throw new Error(`Invalid anchorLocalDateTime: ${anchorLocalDateTime}`);
  }
  const year = Number.parseInt(match[1] ?? '', 10);
  const month = Number.parseInt(match[2] ?? '', 10);
  const day = Number.parseInt(match[3] ?? '', 10);
  const hour = Number.parseInt(match[4] ?? '', 10);
  const minute = Number.parseInt(match[5] ?? '', 10);
  return {
    year,
    month,
    day,
    hour,
    minute,
    localDateTime: anchorLocalDateTime,
  };
}

export function extractAnchorWallClock(scheduledAtUtc: Date, timezone: string): AnchorWallClock {
  const zoned = DateTime.fromJSDate(scheduledAtUtc, { zone: timezone });
  if (!zoned.isValid) {
    throw new Error(`Invalid scheduledAt or timezone: ${timezone}`);
  }
  return {
    year: zoned.year,
    month: zoned.month,
    day: zoned.day,
    hour: zoned.hour,
    minute: zoned.minute,
    localDateTime: formatAnchorLocalDateTime({
      year: zoned.year,
      month: zoned.month,
      day: zoned.day,
      hour: zoned.hour,
      minute: zoned.minute,
    }),
  };
}

export function daysInMonth(year: number, month: number): number {
  const dt = DateTime.utc(year, month, 1);
  return dt.daysInMonth ?? 30;
}

/**
 * Resolves a local wall-clock date/time in an IANA timezone to a UTC Date deterministically:
 * - Spring-forward DST gap (e.g., 02:30 skipped on 2027-03-14 in America/New_York):
 *   clamps to the exact gap-end instant (03:00 EDT).
 * - Fall-back DST overlap (e.g., 01:30 occurs twice on 2026-11-01 in America/New_York):
 *   picks the first (earlier/DST) occurrence so the reminder fires once, not twice.
 */
export function resolveWallClockToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timezone: string,
): Date {
  const clampedDay = Math.min(day, daysInMonth(year, month));
  const candidate = DateTime.fromObject(
    { year, month, day: clampedDay, hour, minute, second: 0, millisecond: 0 },
    { zone: timezone },
  );

  if (!candidate.isValid) {
    throw new Error(`Unable to resolve wall-clock time in timezone ${timezone}`);
  }

  // Spring-forward gap: requested wall-clock hour/minute does not exist on this day
  if (candidate.hour !== hour || candidate.minute !== minute || candidate.day !== clampedDay) {
    const startOfDay = DateTime.fromObject(
      { year, month, day: clampedDay, hour: 0, minute: 0, second: 0, millisecond: 0 },
      { zone: timezone },
    );
    const requestedMinuteOfDay = hour * 60 + minute;
    // Locate the first valid instant after the skipped wall-clock time (the gap-end)
    let probe = startOfDay;
    for (let step = 0; step <= 24 * 60; step += 1) {
      const probeMinuteOfDay = probe.hour * 60 + probe.minute;
      if (probe.day !== clampedDay || probeMinuteOfDay >= requestedMinuteOfDay) {
        return probe.toUTC().toJSDate();
      }
      probe = probe.plus({ minutes: 1 });
    }
    return candidate.toUTC().toJSDate();
  }

  // Fall-back ambiguity: check whether subtracting the offset shift yields the same wall-clock
  const earlierCandidate = candidate.minus({ minutes: 60 });
  if (
    earlierCandidate.isValid &&
    earlierCandidate.year === year &&
    earlierCandidate.month === month &&
    earlierCandidate.day === clampedDay &&
    earlierCandidate.hour === hour &&
    earlierCandidate.minute === minute &&
    earlierCandidate.toMillis() < candidate.toMillis()
  ) {
    return earlierCandidate.toUTC().toJSDate();
  }

  return candidate.toUTC().toJSDate();
}

export function computeNextOccurrenceUtc(input: {
  afterUtc: Date;
  anchorLocalDateTime: string;
  timezone: string;
  repeatRule: string;
}): Date | null {
  const parsedRule = parseAndNormalizeRepeatRule(input.repeatRule);
  if (parsedRule === null) {
    throw new Error(`Unsupported repeatRule: ${input.repeatRule}`);
  }
  if (parsedRule.type === 'NONE') {
    return null;
  }

  const anchor = parseAnchorLocalDateTime(input.anchorLocalDateTime);
  const currentLocal = DateTime.fromJSDate(input.afterUtc, { zone: input.timezone });
  if (!currentLocal.isValid) {
    throw new Error(`Invalid timezone or afterUtc for ${input.timezone}`);
  }

  const afterMs = input.afterUtc.getTime();

  if (parsedRule.type === 'DAILY') {
    let cursorDate = currentLocal.startOf('day');
    for (let i = 0; i < 400; i += 1) {
      const candidateUtc = resolveWallClockToUtc(
        cursorDate.year,
        cursorDate.month,
        cursorDate.day,
        anchor.hour,
        anchor.minute,
        input.timezone,
      );
      if (candidateUtc.getTime() > afterMs) {
        return candidateUtc;
      }
      cursorDate = cursorDate.plus({ days: 1 });
    }
  }

  if (parsedRule.type === 'WEEKLY') {
    const anchorWeekday =
      LUXON_TO_WEEKDAY_CODE[
        DateTime.fromObject(
          { year: anchor.year, month: anchor.month, day: anchor.day },
          { zone: input.timezone },
        ).weekday
      ] ?? 'MO';
    const allowedWeekdays = new Set(
      (parsedRule.weekdays ?? [anchorWeekday]).map((code) => WEEKDAY_CODE_TO_LUXON[code]),
    );

    let cursorDate = currentLocal.startOf('day');
    for (let i = 0; i < 400; i += 1) {
      if (allowedWeekdays.has(cursorDate.weekday)) {
        const candidateUtc = resolveWallClockToUtc(
          cursorDate.year,
          cursorDate.month,
          cursorDate.day,
          anchor.hour,
          anchor.minute,
          input.timezone,
        );
        if (candidateUtc.getTime() > afterMs) {
          return candidateUtc;
        }
      }
      cursorDate = cursorDate.plus({ days: 1 });
    }
  }

  if (parsedRule.type === 'MONTHLY') {
    let year = anchor.year;
    let month = anchor.month;
    const monthsDiff = (currentLocal.year - anchor.year) * 12 + (currentLocal.month - anchor.month);
    if (monthsDiff > 0) {
      const totalMonths = anchor.year * 12 + (anchor.month - 1) + monthsDiff;
      year = Math.floor(totalMonths / 12);
      month = (totalMonths % 12) + 1;
    }

    for (let i = 0; i < 48; i += 1) {
      const candidateUtc = resolveWallClockToUtc(
        year,
        month,
        anchor.day,
        anchor.hour,
        anchor.minute,
        input.timezone,
      );
      if (candidateUtc.getTime() > afterMs) {
        return candidateUtc;
      }
      month += 1;
      if (month > 12) {
        month = 1;
        year += 1;
      }
    }
  }

  if (parsedRule.type === 'YEARLY') {
    let year = Math.max(anchor.year, currentLocal.year);
    for (let i = 0; i < 16; i += 1) {
      const candidateUtc = resolveWallClockToUtc(
        year,
        anchor.month,
        anchor.day,
        anchor.hour,
        anchor.minute,
        input.timezone,
      );
      if (candidateUtc.getTime() > afterMs) {
        return candidateUtc;
      }
      year += 1;
    }
  }

  throw new Error('Could not compute next reminder occurrence within bounded horizon');
}

/**
 * Advances a recurring schedule past missed occurrences according to approved policy:
 * - Returns the single latest missed occurrence within `catchUpWindowMs` if one exists
 *   and has not yet been triggered, OR the first strictly future occurrence (`> now`).
 * - Never emits a backlog storm of multiple missed occurrences.
 */
export function computeNextScheduleWithCatchUp(input: {
  afterUtc: Date;
  now: Date;
  anchorLocalDateTime: string;
  timezone: string;
  repeatRule: string;
  catchUpWindowMs: number;
}): Date | null {
  let next = computeNextOccurrenceUtc({
    afterUtc: input.afterUtc,
    anchorLocalDateTime: input.anchorLocalDateTime,
    timezone: input.timezone,
    repeatRule: input.repeatRule,
  });
  if (next === null) {
    return null;
  }

  const nowMs = input.now.getTime();
  if (next.getTime() > nowMs) {
    return next;
  }

  let latestMissed: Date | null = null;
  for (let guard = 0; guard < 10_000; guard += 1) {
    if (next.getTime() > nowMs) {
      // If a missed occurrence exists within catchUpWindowMs, fire only the latest one once
      if (latestMissed !== null && nowMs - latestMissed.getTime() <= input.catchUpWindowMs) {
        return latestMissed;
      }
      return next;
    }
    latestMissed = next;
    const following = computeNextOccurrenceUtc({
      afterUtc: next,
      anchorLocalDateTime: input.anchorLocalDateTime,
      timezone: input.timezone,
      repeatRule: input.repeatRule,
    });
    if (following === null) {
      return null;
    }
    next = following;
  }

  return next;
}
