/**
 * Distances, in the unit of the shift's market: miles for the US, km everywhere else.
 * The unit comes from the row being shown, never from the device locale or UI language.
 */

export type DistanceUnit = 'miles' | 'km';
export type ShortDistanceUnit = 'ft' | 'm';

const METERS_PER_MILE = 1609.344;
const FEET_PER_METER = 3.28084;
const METERS_PER_FOOT = 0.3048;

const US_COUNTRY_NAMES: ReadonlySet<string> = new Set(['US', 'USA', 'UNITED STATES', 'UNITED STATES OF AMERICA']);

/** `'miles'` for the US market, `'km'` for any other, `null` when unknown. */
export function distanceUnitForMarket(marketId?: string | null): DistanceUnit | null {
  if (typeof marketId !== 'string' || marketId.trim().length === 0) return null;
  return marketId.trim().toUpperCase() === 'US' ? 'miles' : 'km';
}

/** What a shift, booking or job row can tell us about its market. */
export interface DistanceMarketSource {
  market_id?: string | null;
  currency?: string | null;
  country?: string | null;
}

/** The unit for a row: its market id, else its currency (`USD` = US), else its country, else `fallback`. */
export function distanceUnitForShift(
  source: DistanceMarketSource | null | undefined,
  fallback: DistanceUnit = 'miles',
): DistanceUnit {
  if (!source || typeof source !== 'object') return fallback;
  const byMarket = distanceUnitForMarket(source.market_id);
  if (byMarket) return byMarket;
  const currency = typeof source.currency === 'string' ? source.currency.trim().toUpperCase() : '';
  if (/^[A-Z]{3}$/.test(currency)) return currency === 'USD' ? 'miles' : 'km';
  const country = typeof source.country === 'string' ? source.country.trim().toUpperCase() : '';
  if (country.length > 0) return US_COUNTRY_NAMES.has(country) ? 'miles' : 'km';
  return fallback;
}

/** `4.9 mi`, `450 ft`, `7,351 mi`; `7.9 km`, `12 km`, `450 m`. Empty for a negative or non-finite input. */
export function formatDistanceMeters(meters: number, unit: DistanceUnit): string {
  if (typeof meters !== 'number' || !Number.isFinite(meters) || meters < 0) return '';
  if (unit === 'km') {
    if (meters < 1000) return `${Math.round(meters)} m`;
    const km = meters / 1000;
    return km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`;
  }
  const miles = meters / METERS_PER_MILE;
  if (miles < 0.1) return `${Math.round(meters * FEET_PER_METER)} ft`;
  // Grouped by hand so a non-US runtime locale cannot change the separator.
  if (miles >= 10) return `${String(Math.round(miles)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')} mi`;
  return `${miles.toFixed(1)} mi`;
}

/** Same, for an API `distance_miles` value. */
export function formatDistanceMiles(miles: number, unit: DistanceUnit): string {
  return typeof miles === 'number' && Number.isFinite(miles) ? formatDistanceMeters(miles * METERS_PER_MILE, unit) : '';
}

/** Meters to feet, rounded to the nearest `step` feet. */
export function metersToFeetRounded(meters: number, step = 10): number {
  return Math.round(meters / METERS_PER_FOOT / step) * step;
}

/** miles -> ft, km -> m. */
export function shortUnitForDistanceUnit(unit: DistanceUnit): ShortDistanceUnit {
  return unit === 'miles' ? 'ft' : 'm';
}

/** A short distance such as a clock-in radius: `660 ft` / `200 m`. Empty for a negative or non-finite input. */
export function formatShortDistanceMeters(meters: number, unit: ShortDistanceUnit): string {
  if (typeof meters !== 'number' || !Number.isFinite(meters) || meters < 0) return '';
  return unit === 'ft' ? `${metersToFeetRounded(meters)} ft` : `${Math.round(meters)} m`;
}
