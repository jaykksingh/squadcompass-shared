/**
 * Dates a person reads.
 *
 * There is one numeric date format: `MM-DD-YYYY`. Month-name dates (`Tue, Jan 13,
 * 2026`) are a separate, deliberate style. Never render an API `YYYY-MM-DD` as is,
 * and never `new Date('YYYY-MM-DD')`: that is UTC midnight, so every zone behind UTC
 * shows the day before.
 */

export interface DateFormatOptions extends Intl.DateTimeFormatOptions {
  /** Defaults to `en-US`. */
  locale?: string;
}

const DATE_SHAPE_KEYS: ReadonlyArray<keyof Intl.DateTimeFormatOptions> = [
  'weekday',
  'era',
  'year',
  'month',
  'day',
  'dateStyle',
];
const TIME_SHAPE_KEYS: ReadonlyArray<keyof Intl.DateTimeFormatOptions> = ['hour', 'minute', 'second', 'timeStyle'];

const hasAnyKey = (o: Intl.DateTimeFormatOptions, keys: ReadonlyArray<keyof Intl.DateTimeFormatOptions>): boolean =>
  keys.some((k) => o[k] !== undefined);

const safeLocale = (locale?: string): string => {
  const tag = locale ?? 'en-US';
  try {
    new Intl.DateTimeFormat(tag);
    return tag;
  } catch {
    return 'en-US';
  }
};

const toDate = (value: Date | string | number): Date => (value instanceof Date ? value : new Date(value));

/**
 * A month-name date, `Tue, Jan 13, 2026` by default. Shape options (`weekday`,
 * `month`, `day`, `year`, `dateStyle`) replace the default; `timeZone` and the other
 * non-shape options are merged into it.
 */
export function formatDate(value: Date | string | number, options: DateFormatOptions = {}): string {
  const { locale, ...rest } = options;
  const opts = hasAnyKey(rest, DATE_SHAPE_KEYS)
    ? rest
    : { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', ...rest } as Intl.DateTimeFormatOptions;
  return new Intl.DateTimeFormat(safeLocale(locale), opts).format(toDate(value));
}

/** A short time, `8:30 AM` by default. Same option rules as {@link formatDate}. */
export function formatTime(value: Date | string | number, options: DateFormatOptions = {}): string {
  const { locale, ...rest } = options;
  const opts = hasAnyKey(rest, TIME_SHAPE_KEYS)
    ? rest
    : { hour: 'numeric', minute: '2-digit', ...rest } as Intl.DateTimeFormatOptions;
  return new Intl.DateTimeFormat(safeLocale(locale), opts).format(toDate(value));
}

/**
 * THE numeric date format: `MM-DD-YYYY`.
 *
 * - A string (`1971-04-18`, from a `DATE` column) is re-ordered as text, never parsed.
 * - A `Date` (from a picker) is read through its local calendar fields.
 * - A string that is not date-shaped is returned untouched, so it still reaches the reader.
 */
export function formatDateOnlyUs(value?: Date | string | null): string {
  if (!value) return '';
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '';
    const mm = String(value.getMonth() + 1).padStart(2, '0');
    const dd = String(value.getDate()).padStart(2, '0');
    return `${mm}-${dd}-${value.getFullYear()}`;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/.exec(value.trim());
  return match ? `${match[2]}-${match[3]}-${match[1]}` : value;
}

/**
 * A `YYYY-MM-DD` string as a `Date` on the local calendar (for a picker's value or an
 * age calculation). `null` for a missing or unparseable value.
 */
export function parseDateOnlyLocal(value?: string | null): Date | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (match) return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const fallback = new Date(value);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

/**
 * A `Date` as `YYYY-MM-DD` from its local fields, for an API payload. Not
 * `toISOString().slice(0, 10)`, which flips the day west of UTC near midnight.
 */
export function toDateOnly(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}
