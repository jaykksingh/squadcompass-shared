import { afterEach, describe, expect, it } from 'vitest';
import {
  EMPTY_MONEY,
  addDaysToDayKey,
  currencySymbol,
  formatCents,
  formatDateOnlyUs,
  formatDistanceMeters,
  formatHours,
  formatMoney,
  formatMoneyCompact,
  formatNaiveLocal,
  formatRate,
  formatShortDistanceMeters,
  formatTimeInZone,
  formatStoredDate,
  formatStoredTime,
  isNaiveTimestamp,
  crossesMidnight,
  naiveLocalFromUtc,
  naiveLocalToOffsetIso,
  naiveLocalToUtc,
  parseDateOnlyLocal,
  parseNaiveLocal,
  setCurrencySymbolOverrides,
  storedTimeToInstantMs,
  toDateOnly,
  todayBoundsInTimezone,
  venueDayKey,
  venueLocalDateToUtcIso,
  venueWallClockToLocalDate,
  distanceUnitFor,
  distanceUnitForCountry,
} from '../src';

// A venue zone that differs from UTC and from IST, so a device-time read fails
// whichever of the three test runs (local, Asia/Kolkata, UTC) it lands in.
const NY = 'America/New_York';

describe('money', () => {
  afterEach(() => setCurrencySymbolOverrides({}));

  it('shows cents only when there are any, grouped, with the currency symbol', () => {
    expect(formatMoney(4860, 'USD')).toBe('$4,860');
    expect(formatMoney(12.5, 'USD')).toBe('$12.50');
    expect(formatMoney(17788.44, 'INR')).toBe('₹17,788.44');
    expect(formatMoney(25, 'CAD')).toBe('$25');
    expect(formatMoney(-3, 'USD')).toBe('-$3');
  });

  it('keeps the decimals when asked', () => {
    expect(formatMoney(25, 'USD', { cents: 'always' })).toBe('$25.00');
    expect(formatMoney(1000, 'JPY', { cents: 'always' })).toBe('¥1,000');
  });

  it('renders a missing amount as a dash and a missing currency as USD', () => {
    expect(formatMoney(null, 'USD')).toBe(EMPTY_MONEY);
    expect(formatMoney(Number.NaN, 'USD')).toBe(EMPTY_MONEY);
    expect(formatMoney(5, null)).toBe('$5');
    expect(formatMoney(5, ' usd ')).toBe('$5');
  });

  it('renders an unknown currency code readably instead of throwing', () => {
    expect(formatMoney(12.5, 'XX1')).toBe('12.5 XX1');
  });

  it('formats cents, rates, symbols and compact values', () => {
    expect(formatCents(123450, 'USD')).toBe('$1,234.50');
    expect(formatCents(500, 'USD')).toBe('$5');
    expect(formatRate(25, 'USD')).toBe('$25/hr');
    expect(formatRate(22.5, 'USD', { unit: 'day' })).toBe('$22.50/day');
    expect(formatRate(undefined, 'USD')).toBe(EMPTY_MONEY);
    expect(currencySymbol('INR')).toBe('₹');
    expect(currencySymbol('USD')).toBe('$');
    expect(formatMoneyCompact(1_000_000, 'USD')).toBe('$1M');
    expect(formatMoneyCompact(1_250_000, 'USD')).toBe('$1.3M');
    expect(formatMoneyCompact(950, 'USD')).toBe('$950');
  });

  it('applies an operator symbol override', () => {
    setCurrencySymbolOverrides({ cad: 'C$', USD: '' });
    expect(formatMoney(1234.5, 'CAD')).toBe('C$1,234.50');
    expect(currencySymbol('CAD')).toBe('C$');
    expect(formatMoney(5, 'USD')).toBe('$5');
  });
});

describe('dates', () => {
  it('re-orders a date-only string as text, MM-DD-YYYY', () => {
    expect(formatDateOnlyUs('1971-04-18')).toBe('04-18-1971');
    expect(formatDateOnlyUs('1971-04-18T00:00:00Z')).toBe('04-18-1971');
    expect(formatDateOnlyUs(new Date(1971, 3, 18))).toBe('04-18-1971');
    expect(formatDateOnlyUs('not a date')).toBe('not a date');
    expect(formatDateOnlyUs(null)).toBe('');
  });

  it('parses a date-only string onto the local calendar', () => {
    const d = parseDateOnlyLocal('1971-04-18');
    expect(d?.getDate()).toBe(18);
    expect(d?.getMonth()).toBe(3);
    expect(parseDateOnlyLocal('')).toBeNull();
    expect(toDateOnly(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});

describe('venue time', () => {
  // 9:40 AM at a New York venue on 2026-09-26 (EDT, UTC-4) = 13:40 UTC.
  const naive = '2026-09-26T09:40:00';
  const instant = Date.UTC(2026, 8, 26, 13, 40, 0);

  it('reads a naive timestamp in the venue zone, whatever the device zone', () => {
    expect(isNaiveTimestamp(naive)).toBe(true);
    expect(isNaiveTimestamp('2026-09-26T13:40:00Z')).toBe(false);
    expect(naiveLocalToUtc(naive, NY)?.getTime()).toBe(instant);
    expect(storedTimeToInstantMs(naive, NY)).toBe(instant);
    expect(storedTimeToInstantMs('2026-09-26T13:40:00Z', NY)).toBe(instant);
    expect(naiveLocalFromUtc(new Date(instant), NY)).toBe(naive);
    expect(naiveLocalToOffsetIso(naive, NY)).toBe('2026-09-26T09:40:00-04:00');
  });

  it('handles both sides of a DST change', () => {
    // EST (UTC-5) in January.
    expect(naiveLocalToUtc('2026-01-15T09:00:00', NY)?.toISOString()).toBe('2026-01-15T14:00:00.000Z');
    // The morning after the spring-forward (2026-03-08) is EDT.
    expect(naiveLocalToUtc('2026-03-08T09:00:00', NY)?.toISOString()).toBe('2026-03-08T13:00:00.000Z');
  });

  it('displays a stored time in the venue zone', () => {
    expect(formatStoredTime(naive, NY)).toBe('9:40 AM');
    expect(formatStoredTime('2026-09-26T13:40:00Z', NY)).toBe('9:40 AM');
    expect(formatStoredDate(naive, NY)).toBe('Sat, Sep 26, 2026');
    expect(formatTimeInZone(new Date(instant), NY)).toBe('9:40 AM EDT');
    expect(formatTimeInZone(new Date(instant), NY, { hideTimeZoneName: true })).toBe('9:40 AM');
  });

  it('answers "which day" on the venue calendar', () => {
    // 02:30 UTC on the 27th is still the evening of the 26th in New York.
    const late = new Date(Date.UTC(2026, 8, 27, 2, 30));
    expect(venueDayKey(late, NY)).toBe('2026-09-26');
    expect(venueDayKey(late, 'Asia/Kolkata')).toBe('2026-09-27');
    expect(addDaysToDayKey('2026-03-07', 1)).toBe('2026-03-08');
    expect(addDaysToDayKey('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('gives the bounds of the venue day', () => {
    const { startUtc, endUtc } = todayBoundsInTimezone(NY, new Date(instant));
    expect(startUtc.toISOString()).toBe('2026-09-26T04:00:00.000Z');
    expect(endUtc.toISOString()).toBe('2026-09-27T04:00:00.000Z');
  });

  it('detects a range that crosses midnight in the venue zone', () => {
    expect(crossesMidnight('2026-09-26T23:00:00Z', '2026-09-27T08:00:00Z', NY)).toBe(true); // 7 PM - 4 AM
    expect(crossesMidnight('2026-09-26T13:00:00Z', '2026-09-26T21:00:00Z', NY)).toBe(false); // 9 AM - 5 PM
  });

  it('round-trips a picker value through the venue wall clock', () => {
    const local = venueWallClockToLocalDate('2026-09-26T13:40:00Z', NY);
    expect(local?.getHours()).toBe(9);
    expect(local?.getMinutes()).toBe(40);
    expect(venueLocalDateToUtcIso(local!, NY)).toBe('2026-09-26T13:40:00.000Z');
  });

  it('keeps naive carrier digits intact', () => {
    const carrier = parseNaiveLocal(naive);
    expect(carrier?.getHours()).toBe(9);
    expect(formatNaiveLocal(carrier!)).toBe('2026-09-26T09:40:00');
  });
});

describe('distance and duration', () => {
  it('picks the unit from the country, then the currency', () => {
    expect(distanceUnitFor({ currency: 'USD' })).toBe('miles');
    expect(distanceUnitFor({ currency: 'INR' })).toBe('km');
    expect(distanceUnitFor({ country: 'United States' })).toBe('miles');
    expect(distanceUnitFor({ country: 'IN', currency: 'USD' })).toBe('km');
    expect(distanceUnitFor(null, 'km')).toBe('km');
    expect(distanceUnitForCountry('usa')).toBe('miles');
    expect(distanceUnitForCountry('')).toBeNull();
    expect(formatDistanceMeters(7886, 'miles')).toBe('4.9 mi');
    expect(formatDistanceMeters(20, 'miles')).toBe('66 ft');
    expect(formatDistanceMeters(11_830_000, 'miles')).toBe('7,351 mi');
    expect(formatDistanceMeters(450, 'km')).toBe('450 m');
    expect(formatDistanceMeters(7900, 'km')).toBe('7.9 km');
    expect(formatDistanceMeters(-1, 'km')).toBe('');
    expect(formatShortDistanceMeters(200, 'ft')).toBe('660 ft');
  });

  it('formats decimal hours', () => {
    expect(formatHours(0.86)).toBe('52 min');
    expect(formatHours(1)).toBe('1 hr');
    expect(formatHours(1.5)).toBe('1 hr 30 min');
    expect(formatHours(-2)).toBe('0 min');
  });
});
