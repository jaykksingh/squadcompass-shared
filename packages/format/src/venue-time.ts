/**
 * Venue time.
 *
 * Every time a worker or business sees or acts on is computed in the venue's IANA
 * timezone, never the device's and never the server's.
 *
 * A timestamp with no `Z` / offset (`2026-06-01T09:40:00`) is NAIVE: it is the venue's
 * wall clock. Never `new Date()` it; that reads the digits in the device zone. Use
 * {@link naiveLocalToUtc} / {@link storedTimeToInstantMs} for the instant, and
 * {@link formatStoredTime} to display it. A value that carries an offset is already
 * an instant, and every helper here treats it as one.
 */

import { formatDate, formatTime, type DateFormatOptions } from './dates';

const OFFSET_RE = /(?:Z|[+-]\d{2}:?\d{2})$/i;

/** True when `value` has a time part and no `Z` / offset: a venue wall clock. */
export function isNaiveTimestamp(value: string | null | undefined): value is string {
  return typeof value === 'string' && value.includes('T') && !OFFSET_RE.test(value);
}

/** True when `tz` is an IANA zone this runtime recognizes. */
export function isValidTimezone(tz: string | null | undefined): tz is string {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

interface Parts {
  y: number;
  m: number;
  d: number;
  h: number;
  min: number;
  s: number;
}

function partsInZone(at: Date, tz: string): Parts {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(at);
  const get = (type: Intl.DateTimeFormatPartTypes): number =>
    Number.parseInt(parts.find((p) => p.type === type)?.value ?? '0', 10);
  // Some engines render midnight as "24" with hour12: false.
  return { y: get('year'), m: get('month'), d: get('day'), h: get('hour') % 24, min: get('minute'), s: get('second') };
}

const partsMs = (p: Parts): number => Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s);

function parseNaiveParts(value: string | Date): Parts | null {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return {
      y: value.getUTCFullYear(),
      m: value.getUTCMonth() + 1,
      d: value.getUTCDate(),
      h: value.getUTCHours(),
      min: value.getUTCMinutes(),
      s: value.getUTCSeconds(),
    };
  }
  const normalized = value.replace(/Z$/, '').replace(' ', 'T');
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(normalized);
  if (!m) return null;
  return { y: +m[1]!, m: +m[2]!, d: +m[3]!, h: +m[4]!, min: +m[5]!, s: m[6] ? +m[6] : 0 };
}

/** Wall-clock parts in `tz` -> the UTC instant. Two passes so a DST edge still converges. */
function zonedPartsToUtc(parts: Parts, tz: string | null | undefined): Date {
  const zone = isValidTimezone(tz) ? tz : 'UTC';
  const candidate = partsMs(parts);
  if (zone === 'UTC') return new Date(candidate);
  const offsetAt = (probe: number): number => partsMs(partsInZone(new Date(probe), zone)) - probe;
  let utc = candidate - offsetAt(candidate);
  utc = candidate - offsetAt(utc);
  return new Date(utc);
}

const pad2 = (n: number): string => String(n).padStart(2, '0');
const pad4 = (n: number): string => String(n).padStart(4, '0');

/**
 * A naive venue wall clock (`2026-06-01T09:40:00`, or a `Date` whose UTC fields hold
 * those digits) -> the true instant. An invalid or missing `tz` reads the digits as UTC.
 */
export function naiveLocalToUtc(value: string | Date | null | undefined, tz: string | null | undefined): Date | null {
  if (value == null) return null;
  const parts = parseNaiveParts(value);
  return parts ? zonedPartsToUtc(parts, tz) : null;
}

/** An instant -> the venue wall clock as a naive `YYYY-MM-DDTHH:mm:ss`. */
export function naiveLocalFromUtc(at: Date | null | undefined, tz: string | null | undefined): string | null {
  if (!at || Number.isNaN(at.getTime())) return null;
  const p = partsInZone(at, isValidTimezone(tz) ? tz : 'UTC');
  return `${pad4(p.y)}-${pad2(p.m)}-${pad2(p.d)}T${pad2(p.h)}:${pad2(p.min)}:${pad2(p.s)}`;
}

/** A naive venue wall clock -> the same wall clock with the venue's offset (`...T09:40:00-04:00`). */
export function naiveLocalToOffsetIso(value: string | Date | null | undefined, tz: string | null | undefined): string | null {
  const parts = value == null ? null : parseNaiveParts(value);
  if (!parts) return null;
  const utc = zonedPartsToUtc(parts, tz);
  const offset = Math.round((partsMs(parts) - utc.getTime()) / 60000);
  const sign = offset > 0 ? '+' : '-';
  const abs = Math.abs(offset);
  const suffix = offset === 0 ? 'Z' : `${sign}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`;
  return `${pad4(parts.y)}-${pad2(parts.m)}-${pad2(parts.d)}T${pad2(parts.h)}:${pad2(parts.min)}:${pad2(parts.s)}${suffix}`;
}

/**
 * The instant (epoch ms) a stored timestamp represents, for timers, countdowns and
 * sorting. A naive value is read in `tz`; a value with an offset is parsed as is.
 * With no valid `tz`, a naive value falls back to a device-local parse.
 */
export function storedTimeToInstantMs(value: string | null | undefined, tz?: string | null): number | null {
  if (!value) return null;
  if (isNaiveTimestamp(value) && isValidTimezone(tz)) {
    return naiveLocalToUtc(value, tz)?.getTime() ?? null;
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

/** The venue calendar day (`YYYY-MM-DD`) of an instant. Compare keys for "same day". */
export function venueDayKey(value: Date, tz?: string | null): string {
  if (isValidTimezone(tz)) {
    const p = partsInZone(value, tz);
    return `${pad4(p.y)}-${pad2(p.m)}-${pad2(p.d)}`;
  }
  return `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())}`;
}

/** `days` calendar days after a day key. Calendar arithmetic, so DST never moves it. */
export function addDaysToDayKey(key: string, days: number): string {
  const [y = 0, m = 1, d = 1] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * The UTC bounds of "today" in `tz` (UTC when `tz` is missing or invalid): local
 * midnight, using the zone's offset at noon, plus 24 hours. Same as the API's helper.
 */
export function todayBoundsInTimezone(tz: string | null | undefined, now: Date = new Date()): { startUtc: Date; endUtc: Date } {
  const zone = isValidTimezone(tz) ? tz : 'UTC';
  const today = partsInZone(now, zone);
  const probeUtc = new Date(Date.UTC(today.y, today.m - 1, today.d, 12, 0, 0));
  const offsetMs = partsMs(partsInZone(probeUtc, zone)) - probeUtc.getTime();
  const startUtc = new Date(Date.UTC(today.y, today.m - 1, today.d) - offsetMs);
  return { startUtc, endUtc: new Date(startUtc.getTime() + 24 * 60 * 60 * 1000) };
}

/**
 * Display a stored timestamp's time in the venue zone. A naive value is shown as its
 * own digits; a value with an offset is converted into `tz`.
 */
export function formatStoredTime(value: string | null | undefined, tz?: string | null, options: DateFormatOptions = {}): string {
  if (!value) return '';
  if (!value.includes('T')) return formatTime(value, options);
  if (!isNaiveTimestamp(value)) return formatTime(value, { ...options, ...(tz ? { timeZone: tz } : {}) });
  return formatTime(`${value}Z`, { ...options, timeZone: 'UTC' });
}

/** The date twin of {@link formatStoredTime}. */
export function formatStoredDate(value: string | null | undefined, tz?: string | null, options: DateFormatOptions = {}): string {
  if (!value) return '';
  if (value.includes('T') && !isNaiveTimestamp(value)) {
    return formatDate(value, { ...options, ...(tz ? { timeZone: tz } : {}) });
  }
  return formatDate(value.includes('T') ? `${value}Z` : value, { ...options, timeZone: 'UTC' });
}

/**
 * An instant's time in the venue zone, with a short zone suffix (`9:40 AM EDT`).
 * `hideTimeZoneName` drops the suffix. With no `tz` it uses the runtime's zone.
 */
export function formatShiftTime(
  value: Date | string | number,
  tz?: string | null,
  options: DateFormatOptions & { hideTimeZoneName?: boolean } = {},
): string {
  const { hideTimeZoneName, ...rest } = options;
  if (!tz) return formatTime(value, rest);
  return formatTime(value, { ...rest, timeZone: tz, ...(hideTimeZoneName ? {} : { timeZoneName: 'short' }) });
}

/** An instant's date in the venue zone. */
export function formatShiftDate(value: Date | string | number, tz?: string | null, options: DateFormatOptions = {}): string {
  if (!tz) return formatDate(value, options);
  return formatDate(value, { ...options, timeZone: tz });
}

/**
 * True when the end's time of day is on or before the start's, in the venue zone:
 * the shift crosses midnight. Equal times are a 24-hour shift, also overnight.
 */
export function isOvernightShift(start: Date | string | number, end: Date | string | number, tz?: string | null): boolean {
  const minutesOfDay = (value: Date | string | number): number => {
    const parts = new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      ...(tz ? { timeZone: tz } : {}),
    }).formatToParts(value instanceof Date ? value : new Date(value));
    const h = Number(parts.find((p) => p.type === 'hour')?.value) % 24;
    const m = Number(parts.find((p) => p.type === 'minute')?.value);
    return Number.isNaN(h) || Number.isNaN(m) ? Number.NaN : h * 60 + m;
  };
  const s = minutesOfDay(start);
  const e = minutesOfDay(end);
  return !Number.isNaN(s) && !Number.isNaN(e) && e <= s;
}

/**
 * A picker `Date` whose LOCAL fields are the wall clock the user meant at the venue
 * -> the true instant as ISO `Z`. With no valid `tz` it falls back to `toISOString()`
 * (the device reading).
 */
export function wallClockToUtcIso(date: Date, tz?: string | null): string {
  if (!isValidTimezone(tz)) return date.toISOString();
  const parts: Parts = {
    y: date.getFullYear(),
    m: date.getMonth() + 1,
    d: date.getDate(),
    h: date.getHours(),
    min: date.getMinutes(),
    s: date.getSeconds(),
  };
  return zonedPartsToUtc(parts, tz).toISOString();
}

/**
 * The venue wall clock of a stored value as "plain digits" epoch ms, for comparing
 * with a picker's wall clock. `null` for an empty or unparseable value.
 */
export function venueWallClockMs(value: string | Date | null | undefined, tz?: string | null): number | null {
  if (value == null || value === '') return null;
  if (typeof value === 'string' && isNaiveTimestamp(value)) {
    const parts = parseNaiveParts(value);
    return parts ? partsMs(parts) : null;
  }
  const at = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(at.getTime())) return null;
  if (isValidTimezone(tz)) return partsMs(partsInZone(at, tz));
  return partsMs({
    y: at.getUTCFullYear(),
    m: at.getUTCMonth() + 1,
    d: at.getUTCDate(),
    h: at.getUTCHours(),
    min: at.getUTCMinutes(),
    s: at.getUTCSeconds(),
  });
}

/** A device-local `Date` whose fields show the venue wall clock, to seed a time picker. */
export function venueWallClockToLocalDate(value: string | Date | null | undefined, tz?: string | null): Date | null {
  const ms = venueWallClockMs(value, tz);
  if (ms == null) return null;
  const u = new Date(ms);
  return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), u.getUTCHours(), u.getUTCMinutes(), u.getUTCSeconds());
}

/** The inverse of {@link venueWallClockToLocalDate}. A missing `tz` reads the digits as UTC. */
export function venueLocalDateToUtcIso(date: Date, tz?: string | null): string {
  return wallClockToUtcIso(date, isValidTimezone(tz) ? tz : 'UTC');
}

/**
 * "Now" as a naive carrier `Date` in the venue zone: its LOCAL fields are the venue's
 * wall clock. Without a `tz` it is the device wall clock.
 */
export function nowAsNaiveCarrier(tz?: string | null, now: Date = new Date()): Date {
  if (!isValidTimezone(tz)) return new Date(now.getTime());
  const p = partsInZone(now, tz);
  return new Date(p.y, p.m - 1, p.d, p.h, p.min, p.s);
}

/** A naive string -> a carrier `Date` whose LOCAL fields hold its digits. */
export function parseNaiveLocal(value: string | null | undefined): Date | null {
  if (!value) return null;
  const p = parseNaiveParts(value);
  if (!p) return null;
  const d = new Date(p.y, p.m - 1, p.d, p.h, p.min, p.s);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** A carrier `Date` -> its naive string, `YYYY-MM-DDTHH:mm:00`. */
export function formatNaiveLocal(d: Date): string {
  return `${pad4(d.getFullYear())}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:00`;
}
