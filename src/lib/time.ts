import { MEMBER_TIME_ZONES, type MemberId, type MemberProfile } from '../../shared/types';

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export interface Segment {
  start: number;
  end: number;
}

export interface OverlapWindow {
  startMin: number;
  endMin: number;
  durationMin: number;
  dublinRange: string;
  hkRange: string;
}

export interface DayOverlap {
  dayKey: string;
  dublinSegments: Segment[];
  hkSegments: Segment[];
  overlapSegments: Segment[];
  windows: OverlapWindow[];
  totalOverlapMin: number;
  nowMinute: number;
  hoursApart: number;
}

const partsFormatters = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = partsFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    partsFormatters.set(timeZone, formatter);
  }
  return formatter;
}

export function zonedParts(date: Date, timeZone: string): ZonedParts {
  const parts = partsFormatter(timeZone).formatToParts(date);
  const read = (type: Intl.DateTimeFormatPartTypes): number => {
    const value = parts.find((part) => part.type === type)?.value;
    return value ? Number(value) : 0;
  };
  const hour = read('hour');
  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: hour === 24 ? 0 : hour,
    minute: read('minute'),
    second: read('second'),
  };
}

export function timeZoneOffsetMinutes(timeZone: string, date: Date): number {
  const parts = zonedParts(date, timeZone);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  const truncated = Math.floor(date.getTime() / 1000) * 1000;
  return Math.round((asUtc - truncated) / 60_000);
}

export function zonedDateTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute, 0);
  let offset = timeZoneOffsetMinutes(timeZone, new Date(guess));
  let utc = guess - offset * 60_000;
  const checkOffset = timeZoneOffsetMinutes(timeZone, new Date(utc));
  if (checkOffset !== offset) {
    utc = guess - checkOffset * 60_000;
  }
  return new Date(utc);
}

function utcForLocalMinute(
  year: number,
  month: number,
  day: number,
  minuteOfDay: number,
  timeZone: string,
): Date {
  const dayOffset = Math.floor(minuteOfDay / 1440);
  const wrapped = ((minuteOfDay % 1440) + 1440) % 1440;
  return zonedDateTimeToUtc(
    year,
    month,
    day + dayOffset,
    Math.floor(wrapped / 60),
    wrapped % 60,
    timeZone,
  );
}

const pad = (value: number): string => String(value).padStart(2, '0');

export function localDateKey(date: Date, timeZone: string): string {
  const parts = zonedParts(date, timeZone);
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
}

export function localMinutesOfDay(date: Date, timeZone: string): number {
  const parts = zonedParts(date, timeZone);
  return parts.hour * 60 + parts.minute;
}

export function formatClock(date: Date, timeZone: string): string {
  const parts = zonedParts(date, timeZone);
  return `${pad(parts.hour)}:${pad(parts.minute)}`;
}

export function formatMinuteOfDay(minuteOfDay: number): string {
  if (minuteOfDay >= 1440) {
    return '24:00';
  }
  return `${pad(Math.floor(minuteOfDay / 60))}:${pad(minuteOfDay % 60)}`;
}

function parseDateKey(dateKey: string): { year: number; month: number; day: number } {
  const [year, month, day] = dateKey.split('-').map(Number);
  return { year, month, day };
}

function dateKeyAsUtcDate(dateKey: string): Date {
  const { year, month, day } = parseDateKey(dateKey);
  return new Date(Date.UTC(year, month - 1, day, 12));
}

export function formatDateKeyLong(dateKey: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dateKeyAsUtcDate(dateKey));
}

export function formatDateKeyMedium(dateKey: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dateKeyAsUtcDate(dateKey));
}

export function formatDateKeyShort(dateKey: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(dateKeyAsUtcDate(dateKey));
}

export function formatDatePartsForBadge(dateKey: string): { day: string; month: string; year: string } {
  const date = dateKeyAsUtcDate(dateKey);
  return {
    day: new Intl.DateTimeFormat('en-GB', { day: '2-digit', timeZone: 'UTC' }).format(date),
    month: new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(date).toUpperCase(),
    year: new Intl.DateTimeFormat('en-GB', { year: 'numeric', timeZone: 'UTC' }).format(date),
  };
}

export function formatLongDateInZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone,
  }).format(date);
}

export function formatDayInZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone,
  }).format(date);
}

export function daysBetweenDateKeys(fromKey: string, toKey: string): number {
  const from = dateKeyAsUtcDate(fromKey);
  const to = dateKeyAsUtcDate(toKey);
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
}

export function greetingFor(date: Date, timeZone: string): string {
  const { hour } = zonedParts(date, timeZone);
  if (hour < 5) {
    return 'Still up';
  }
  if (hour < 12) {
    return 'Good morning';
  }
  if (hour < 17) {
    return 'Good afternoon';
  }
  if (hour < 22) {
    return 'Good evening';
  }
  return 'Winding down';
}

export function partOfDayLabel(date: Date, timeZone: string): string {
  const { hour } = zonedParts(date, timeZone);
  if (hour < 5) {
    return 'Late night';
  }
  if (hour < 12) {
    return 'Morning';
  }
  if (hour < 17) {
    return 'Afternoon';
  }
  if (hour < 21) {
    return 'Evening';
  }
  return 'Night';
}

export function minutesToTimeInput(minutes: number): string {
  const wrapped = Math.min(Math.max(minutes, 0), 1440);
  if (wrapped === 1440) {
    return '24:00';
  }
  return `${pad(Math.floor(wrapped / 60))}:${pad(wrapped % 60)}`;
}

export function timeInputToMinutes(value: string): number | null {
  if (value === '24:00') {
    return 1440;
  }
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) {
    return null;
  }
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return null;
  }
  return hours * 60 + minutes;
}

export function formatDurationMs(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.round(durationMs / 1000));
  return `${Math.floor(totalSeconds / 60)}:${pad(totalSeconds % 60)}`;
}

export function formatWindowDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours === 0) {
    return `${mins}m`;
  }
  if (mins === 0) {
    return `${hours}h`;
  }
  return `${hours}h ${mins}m`;
}

export function hoursApartLabel(hoursApart: number): string {
  const rounded = Math.abs(hoursApart);
  return `${rounded} ${rounded === 1 ? 'hour' : 'hours'} apart`;
}

function flagsToSegments(flags: boolean[], step: number): Segment[] {
  const segments: Segment[] = [];
  let start: number | null = null;
  flags.forEach((on, index) => {
    const minute = index * step;
    if (on && start === null) {
      start = minute;
    } else if (!on && start !== null) {
      segments.push({ start, end: minute });
      start = null;
    }
  });
  if (start !== null) {
    segments.push({ start, end: flags.length * step });
  }
  return segments;
}

const SAMPLE_STEP = 5;

export function computeDayOverlap(
  now: Date,
  dublin: Pick<MemberProfile, 'timeZone' | 'awakeStart' | 'awakeEnd'>,
  hongKong: Pick<MemberProfile, 'timeZone' | 'awakeStart' | 'awakeEnd'>,
): DayOverlap {
  const dayKey = localDateKey(now, dublin.timeZone);
  const { year, month, day } = parseDateKey(dayKey);
  const samples = 1440 / SAMPLE_STEP;
  const dublinFlags: boolean[] = [];
  const hkFlags: boolean[] = [];
  const overlapFlags: boolean[] = [];

  for (let index = 0; index < samples; index += 1) {
    const minute = index * SAMPLE_STEP;
    const dublinAwake = minute >= dublin.awakeStart && minute < dublin.awakeEnd;
    const instant = utcForLocalMinute(year, month, day, minute, dublin.timeZone);
    const hkMinute = localMinutesOfDay(instant, hongKong.timeZone);
    const hkAwake = hkMinute >= hongKong.awakeStart && hkMinute < hongKong.awakeEnd;
    dublinFlags.push(dublinAwake);
    hkFlags.push(hkAwake);
    overlapFlags.push(dublinAwake && hkAwake);
  }

  const dublinSegments = flagsToSegments(dublinFlags, SAMPLE_STEP);
  const hkSegments = flagsToSegments(hkFlags, SAMPLE_STEP);
  const overlapSegments = flagsToSegments(overlapFlags, SAMPLE_STEP);

  const windows: OverlapWindow[] = overlapSegments.map((segment) => {
    const startUtc = utcForLocalMinute(year, month, day, segment.start, dublin.timeZone);
    const endUtc = utcForLocalMinute(year, month, day, segment.end, dublin.timeZone);
    const hkStart = formatClock(startUtc, hongKong.timeZone);
    const hkEnd = formatClock(endUtc, hongKong.timeZone);
    return {
      startMin: segment.start,
      endMin: segment.end,
      durationMin: segment.end - segment.start,
      dublinRange: `${formatMinuteOfDay(segment.start)}–${formatMinuteOfDay(segment.end)}`,
      hkRange: `${hkStart}–${hkEnd}`,
    };
  });

  const totalOverlapMin = overlapSegments.reduce((total, segment) => total + segment.end - segment.start, 0);
  const hoursApart = Math.round(
    (timeZoneOffsetMinutes(hongKong.timeZone, now) - timeZoneOffsetMinutes(dublin.timeZone, now)) / 60,
  );

  return {
    dayKey,
    dublinSegments,
    hkSegments,
    overlapSegments,
    windows,
    totalOverlapMin,
    nowMinute: localMinutesOfDay(now, dublin.timeZone),
    hoursApart,
  };
}

export function memberTimezone(member: MemberId): string {
  return MEMBER_TIME_ZONES[member];
}
