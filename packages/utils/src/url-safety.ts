/**
 * Guards for URLs and ids that come from an untrusted source (an API response, a push
 * payload, a deep link). Platform-neutral: they only answer yes or no, and the caller
 * opens the link with its own platform API.
 */

const ALLOWED_EXTERNAL_SCHEMES: ReadonlySet<string> = new Set(['https:', 'mailto:', 'tel:', 'sms:']);

/** The lowercased scheme with its colon (`https:`), or `null`. */
export function urlScheme(url: string | null | undefined): string | null {
  if (typeof url !== 'string' || !url) return null;
  const match = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(url.trim());
  return match ? `${match[1]!.toLowerCase()}:` : null;
}

/**
 * True for a link that is safe to hand to the OS: `https:`, `mailto:`, `tel:`, `sms:`.
 * `javascript:`, `data:`, `file:`, `intent:`, `http:` and custom schemes are refused.
 */
export function isAllowedExternalScheme(url: string | null | undefined): boolean {
  const scheme = urlScheme(url);
  return scheme !== null && ALLOWED_EXTERNAL_SCHEMES.has(scheme);
}

/** HTTPS only: the check for anything loaded into a web view or iframe. */
export function isHttpsUrl(url: string | null | undefined): boolean {
  return urlScheme(url) === 'https:';
}

/**
 * A local `file:///` URI with no traversal (`..`, also when percent-encoded), no NUL,
 * no query and no fragment. `file://host/...` (a remote share) is refused.
 */
export function isSafeLocalFileUri(uri: string | null | undefined): boolean {
  if (!uri) return false;
  const trimmed = uri.trim();
  if (urlScheme(trimmed) !== 'file:' || !trimmed.startsWith('file:///')) return false;
  let decoded: string;
  try {
    decoded = decodeURIComponent(trimmed.slice('file://'.length));
  } catch {
    return false;
  }
  if (decoded.includes('..') || decoded.includes('\0')) return false;
  return !decoded.includes('?') && !decoded.includes('#');
}

/** True for latitude and longitude that are finite and within range. */
export function isValidLatLng(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Strict: a canonical UUID v4 only. Use for deep-link path segments. */
export function isUuidV4(value: unknown): value is string {
  return typeof value === 'string' && UUID_V4_RE.test(value.trim());
}

/**
 * Lenient: a UUID (any version), 32 hex characters, or a 16-64 character id of
 * `[A-Za-z0-9_-]`. Refuses whitespace, slashes, query strings and quotes.
 */
export function isUuidLike(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length < 16 || trimmed.length > 64) return false;
  if (UUID_RE.test(trimmed) || /^[0-9a-f]{32}$/i.test(trimmed)) return true;
  return /^[a-zA-Z0-9_-]+$/.test(trimmed);
}

/** A JSON array string (or a real array) of ids, keeping only the {@link isUuidLike} entries. */
export function parseUuidArray(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.filter((s): s is string => isUuidLike(s));
  if (typeof raw !== 'string' || raw.length === 0) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((s): s is string => isUuidLike(s)) : [];
  } catch {
    return [];
  }
}
