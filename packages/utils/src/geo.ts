/** Great-circle distance in meters. */
export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371e3;
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const dPhi = ((lat2 - lat1) * Math.PI) / 180;
  const dLambda = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(dPhi / 2) ** 2 + Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export interface CoordsLike {
  latitude?: number | string | null;
  longitude?: number | string | null;
}

const toFinite = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
};

/**
 * True when both coordinates are present, in range, and not `(0, 0)`: the value a
 * form submits when the user typed an address but never picked a suggestion.
 */
export function hasValidCoords(input: CoordsLike): boolean {
  const lat = toFinite(input.latitude);
  const lng = toFinite(input.longitude);
  if (lat === null || lng === null) return false;
  if (lat === 0 && lng === 0) return false;
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

export type LatLng = [lat: number, lng: number];

const CHUNK_BITS = 5;
const CHUNK_MASK = 0x1f;
const CONTINUATION = 0x20;
const ASCII_OFFSET = 63;

/** Decode an encoded polyline (precision 5 for Google, 6 for polyline6). Throws on a truncated string. */
export function decodePolyline(encoded: string, precision = 5): LatLng[] {
  const factor = 10 ** precision;
  const points: LatLng[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  const readValue = (): number => {
    let result = 0;
    let shift = 0;
    let byte: number;
    do {
      if (index >= encoded.length) throw new Error('Truncated polyline');
      byte = (encoded.codePointAt(index++) ?? 0) - ASCII_OFFSET;
      result |= (byte & CHUNK_MASK) << shift;
      shift += CHUNK_BITS;
    } while (byte >= CONTINUATION);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (index < encoded.length) {
    lat += readValue();
    lng += readValue();
    points.push([lat / factor, lng / factor]);
  }
  return points;
}

function encodeValue(value: number): string {
  let v = value < 0 ? ~(value << 1) : value << 1;
  let out = '';
  while (v >= CONTINUATION) {
    out += String.fromCodePoint((CONTINUATION | (v & CHUNK_MASK)) + ASCII_OFFSET);
    v >>= CHUNK_BITS;
  }
  return out + String.fromCodePoint(v + ASCII_OFFSET);
}

/** Encode points as a polyline at `precision`. */
export function encodePolyline(points: ReadonlyArray<LatLng>, precision = 5): string {
  const factor = 10 ** precision;
  let prevLat = 0;
  let prevLng = 0;
  let out = '';
  for (const [lat, lng] of points) {
    const iLat = Math.round(lat * factor);
    const iLng = Math.round(lng * factor);
    out += encodeValue(iLat - prevLat) + encodeValue(iLng - prevLng);
    prevLat = iLat;
    prevLng = iLng;
  }
  return out;
}

/** Re-encode a polyline from one precision to another. */
export function convertPolylinePrecision(encoded: string, from: number, to: number): string {
  return from === to ? encoded : encodePolyline(decodePolyline(encoded, from), to);
}
